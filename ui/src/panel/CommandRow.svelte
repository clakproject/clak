<script module lang="ts">
  import { SvelteSet } from "svelte/reactivity";

  // Opening the same program later brings its expanded rows back.
  const opened = new SvelteSet<string>();
  const approvedBy: Record<string, string> = {
    question: "from a question", panel: "here", connect: "when it connected", restored: "from a backup", inherited: "from the previous version",
  };
</script>

<script lang="ts">
  import { choice } from "../lib/choice.ts";
  import Badge from "../lib/components/Badge.svelte";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import { ago } from "../lib/describe.ts";
  import { EFFECTS } from "../lib/effects.ts";
  import type { CommandState, HubRequest, KeptCommand } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { commandChoice, effective, states } from "./commands.ts";

  let { program, command, stale, send }: {
    program: string;
    command: KeptCommand;
    stale: boolean;
    send: (message: HubRequest) => void;
  } = $props();

  const id = $derived(`${program}/${command.name}`);
  const open = $derived(opened.has(id));
  const options = Object.keys(states) as CommandState[];

  function choose(state: CommandState) {
    // Choosing Ask again settles a changed command: now it asks by the user's choice.
    if (state === effective(command) && !(state === "ask" && command.status === "changed")) return;
    send({ type: "command_state", key: program, name: command.name, state, digest: command.digest });
  }
</script>

<div class={["command-row", { open }]} data-id={`command:${command.name}`} data-version={command.digest}>
  <div class="command-head">
    <button class="plain command-name" type="button" aria-expanded={open} title="What it does"
      onclick={() => open ? opened.delete(id) : opened.add(id)}>
      <Icon name="chevron" class="command-chevron" />
      <span class="mono strong ellipsis">{command.name}</span>
      {#if command.missing_since}
        <Badge text="No longer offered" />
      {:else if command.status === "changed"}
        <Badge text="Changed" tone="warn" />
      {:else if command.status === "new"}
        <Badge text="New" tone="accent" />
      {/if}
      <EffectMark effect={command.effect} />
    </button>
    {#if !command.missing_since}
      <div class="segmented states" role="radiogroup" aria-label={`${command.name}: what agents may do`}>
        {#each options as state (state)}
          {@const option = states[state]}
          {@const on = state === effective(command)}
          {@const locked = state !== "off" && hub.readonly}
          {@const title = locked ? `${option.label}: only in the Clak app where the hub runs`
            : state === "approved" && command.status === "changed" ? "Approve the change: it runs without asking, as it is now" : option.help}
          <button class={[state, { on }]} type="button" role="radio" aria-checked={on} aria-label={option.label} {title}
            disabled={locked && !on} aria-disabled={stale && state !== "off" || undefined}
            {@attach choice(commandChoice(program, command, state, locked || stale))}
            onclick={() => choose(state)}><Icon name={option.icon} /></button>
        {/each}
      </div>
    {/if}
  </div>
  <div class="command-more">
    {#if command.description}
      <div class="quiet selectable">{command.description}</div>
    {:else}
      <div class="quiet">No description</div>
    {/if}
    {#if command.effect}<div class="quiet">{EFFECTS[command.effect].says}</div>{/if}
    {#if command.changes.length}
      <div class="caption">What changed</div>
      <dl class="facts changes">
        {#each command.changes as line, i (i)}
          <dt>{line.label}</dt><dd class="selectable">{line.value}</dd>
        {/each}
      </dl>
    {/if}
    {#if command.approved}
      {@const word = command.status === "approved" ? "Approved" : "Last approved"}
      <div class="quiet">{`${word} ${ago(command.approved.at, clock.programs)} ${approvedBy[command.approved.how] || ""}`.trim()}</div>
    {/if}
  </div>
</div>
