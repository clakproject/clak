<!-- A program's commands as Clak keeps them: opened, each can be approved, asked each time, turned
     off or on. An approval names the version on screen, and a press answers only what was on screen
     when it began (choice.ts). -->
<script lang="ts">
  import { choice } from "../lib/choice.ts";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import type { CommandsReply, KeptCommand, ProgramCommands } from "../lib/hub-data.ts";
  import Lines from "./Lines.svelte";

  let { program, open, off, onopen, onclose, decide }: {
    program: ProgramCommands;
    /// Its commands, while it is open.
    open: CommandsReply | undefined;
    /// They changed meanwhile: until they are read again, only what takes away.
    off: boolean;
    onopen: () => void;
    onclose: () => void;
    decide: (what: object) => void;
  } = $props();

  const STATUS = { approved: "approved", changed: "changed", new: "new", ask: "asks every time", off: "off" };

  const commands = $derived(open?.commands ?? []);
  const offered = $derived(commands.filter((c) => !c.missing_since));
  const fresh = $derived(offered.filter((c) => c.status === "new" || c.status === "changed").map((c) => ({ name: c.name, digest: c.digest })));
</script>

<!-- `from` is what it would change, besides what it does. -->
{#snippet button(text: string, what: object, from: unknown, kind?: string, settle?: number, works = !off)}
  <button class={kind} aria-disabled={!works || undefined} {@attach choice({ is: [program.key, what, from], works, settle })} onclick={() => decide(what)}>{text}</button>
{/snippet}
<!-- It takes away from the command it names, whatever has changed: at once, on any list. -->
{#snippet takeAway(text: string, what: object, kind?: string)}{@render button(text, what, null, kind, 0, true)}{/snippet}

{#snippet command(c: KeptCommand)}
  {@const from = [c.state, c.status, c.digest]}
  <div class="review">
    <p>{`${c.name} (${c.missing_since ? "no longer offered" : STATUS[c.status] || c.status})`}{#if c.effect}{" "}<EffectMark effect={c.effect} />{/if}{c.description ? ` — ${c.description}` : ""}</p>
    <Lines lines={c.changes} />
    {#if !c.missing_since}
      <div class="actions">
        {#if c.status !== "approved" && c.state !== "off"}
          {@render button(c.status === "changed" ? "Approve the change" : "Approve", { action: "approve", name: c.name, digest: c.digest }, from, "accent")}
        {/if}
        {#if c.state === "off"}
          {@render button("Turn on", { action: "ask", name: c.name }, from)}
        {:else}
          {#if c.state !== "ask" && c.status !== "new"}{@render takeAway("Ask each time", { action: "ask", name: c.name })}{/if}
          {@render takeAway("Turn off", { action: "off", name: c.name }, "deny")}
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

<div class="card">
  <p class="title">{`${program.label}: ${program.approved} approved`}{program.to_review ? ` · ${program.to_review} new or changed` : ""}</p>
  {#if open}
    {#each commands as c (c.name)}{@render command(c)}{/each}
    <div class="actions">
      {#if program.to_review}
        {@render button("Approve the new and changed", { action: "approve_all", commands: fresh }, null, "accent")}
      {/if}
      {#if program.approved}{@render button("Reset approvals", { action: "reset" }, null, undefined, 0)}{/if}
      {#if commands.length > offered.length}{@render button("Forget the ones no longer offered", { action: "forget_missing" }, commands.filter((c) => c.missing_since).map((c) => c.name))}{/if}
      <button onclick={onclose}>Close</button>
    </div>
  {:else}
    <div class="actions"><button onclick={onopen}>Commands</button></div>
  {/if}
</div>
