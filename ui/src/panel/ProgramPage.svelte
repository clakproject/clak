<!-- A program and one of its commands share the same replies. Ask for the descriptions and
     schemas here only. The snapshot has the names and a version for the whole list. -->
<script module lang="ts">
  // A suffix being edited lasts while looking at the commands of the same program.
  let naming = $state<{ id: string; value: string; error: string }>();
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { invoke } from "../lib/backend.ts";
  import BringToFront from "../lib/components/BringToFront.svelte";
  import ClickRow from "../lib/components/ClickRow.svelte";
  import Crumbs from "../lib/components/Crumbs.svelte";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Section from "../lib/components/Section.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import * as D from "../lib/describe.ts";
  import type { Resource, ToolsReply } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { plural } from "../lib/names.ts";
  import CommandPage from "./CommandPage.svelte";
  import EffectNote from "./EffectNote.svelte";
  import { commandList } from "./command-list.svelte.ts";
  import { effective, states } from "./commands.ts";
  import type { ProgramView } from "./routes.ts";

  interface Props {
    view: Extract<ProgramView, { id: string }>;
    go: (next: ProgramView) => void;
    leave: () => void;
  }
  let { view, go, leave }: Props = $props();

  const id = $derived(view.id);
  const resource = $derived(D.resourceOf(hub.state, id));
  const kept = $derived(hub.state.commands.find((p) => p.key === resource?.cache));
  // With an older hub use its command summary as well as the names.
  const version = $derived(resource && JSON.stringify([resource.tools, resource.tools_version ?? kept?.version]));
  $effect(() => {
    if (version) hub.send({ type: "describe", resource_id: id });
  });

  // Keep the current fields while a new description is on its way. A late reply for an
  // older list must not put its description and Run button back.
  const before = untrack(() => hub.replies.tools);
  let reply = $state.raw<ToolsReply>();
  $effect.pre(() => {
    const next = hub.replies.tools;
    if (!next || next === before || next.resource_id !== id) return;
    if (resource?.tools_version !== undefined && next.tools_version !== resource.tools_version) return;
    reply = next;
  });
  const list = $derived(reply ? D.tools(reply) : null);

  const answer = commandList(() => view.page === "program" ? kept?.key : undefined);
  const decided = $derived(new Map(answer.data?.commands.map((c) => [c.name, c])));
  let title = $state("Program");

  $effect(() => {
    if (view.page !== "program") return;
    if (resource) title = D.resourceTitle(resource);
    if (naming && naming.id !== resource?.id) naming = undefined;
  });

  const back = () => go({ page: "program", id: view.id });
  const tool = $derived.by(() => {
    if (view.page !== "command") return;
    const name = view.name;
    return list?.find((t) => t.name === name);
  });
  $effect(() => {
    if (view.page !== "command") return;
    if (!resource) queueMicrotask(leave);
    else if (list && !tool) queueMicrotask(back);
  });

  let field = $state<HTMLInputElement>();
  async function edit(r: Resource) {
    naming = { id: r.id, value: r.suffix || "", error: "" };
    await tick();
    field?.focus();
    field?.select();
  }

  async function save() {
    const draft = naming;
    if (!draft) return;
    try {
      await invoke("program_suffix", { resourceId: draft.id, suffix: draft.value });
      if (naming === draft) naming = undefined;
    } catch (e) {
      draft.error = String(e);
    }
  }
</script>

{#if view.page === "command"}
  {#if resource}
    <Crumbs trail={[{ text: "Programs", go: leave }, { text: D.resourceTitle(resource), go: back }]} last={view.name} mono />
    {#if tool}
      {#key view.name}<CommandPage {resource} {tool} />{/key}
    {:else}
      <div class="quiet">Loading…</div>
    {/if}
  {/if}
{:else}
  <Crumbs trail={[{ text: "Programs", go: leave }]} last={title} />
  {#if !resource}
    <div class="quiet">Disconnected</div>
  {:else}
    {@const r = resource}
    <div class="card hero">
      <ProgramTile state={hub.state} resource={r} size={48} />
      <div class="lines">
        <div class="selectable">{D.origin(r.origin, r.resource.publisher)}</div>
        <div class="tags">
          <Tag text={`clak ${r.name}`} mono />
          {#if !hub.readonly && r.origin.kind !== "hub" && r.base && !naming}
            <IconButton icon="edit" label="Name it for the agents: a suffix of your own instead of -2" onclick={() => edit(r)} />
          {/if}
          <Tag text={plural(r.tools.length, "command", "commands")} />
          <Tag text={`connected ${D.ago(r.since, clock.programs)}`} />
        </div>
        {#if naming?.id === r.id}
          <div class="naming">
            <div class="command-line">
              <span class="mono quiet">clak {r.base}-</span>
              <input type="text" class="mono" aria-label="Suffix" placeholder="test" maxlength="24" spellcheck="false"
                bind:this={field} bind:value={naming.value} onkeydown={(e) => {
                  if (e.key === "Enter") void save();
                  if (e.key === "Escape") naming = undefined;
                }}>
              <button onclick={() => naming = undefined}>Cancel</button>
              <button class="accent" onclick={save}>Save</button>
            </div>
            <div class="quiet hint">To tell this one apart when you talk to an agent. Empty: automatic. It lasts while the program stays connected.</div>
            {#if naming.error}<Notice tone="err">{naming.error}</Notice>{/if}
          </div>
        {/if}
        <div class="users"><Icon name="people" /><span>{D.users(hub.state, r.id)}</span></div>
      </div>
      {#if D.showable(r)}<BringToFront id={r.id} reset={[r, hub.mode, clock.programs, list, decided]} text="Show" title="Brings its window to the front" />{/if}
    </div>
    {#if r.status}<Notice tone="warn">{r.status}</Notice>{/if}
    {#snippet approvals()}
      {#if kept}
        {@const summary = kept}
        <button class="small" title="Which commands run without asking"
          onclick={() => go({ page: "commands", key: summary.key, title: summary.label })}><Icon name="shield" />{summary.to_review
            ? `Review ${plural(summary.to_review, "command", "commands")}` : `Approvals (${summary.approved})`}</button>
      {/if}
    {/snippet}
    <Section text="Commands" count={list?.length || undefined} children={kept ? approvals : undefined} />
    {#if !list?.length}
      <div class="quiet">{list ? "No commands" : "Loading…"}</div>
    {:else}
      <EffectNote {list} />
      <div class="card group commands">
        {#each list as t (t.name)}
          {@const command = decided.get(t.name)}
          <ClickRow title={t.name} onclick={() => go({ page: "command", id: r.id, name: t.name })}>
            <span class="row-body">
              <span class="mono cmd">{t.name}</span><span class="quiet ellipsis">{t.summary}</span><EffectMark effect={t.effect} />
              {#if command && !command.missing_since}
                {@const state = effective(command)}
                {@const mark = states[state]}
                <span class={["decided", state]} role="img" aria-label={mark.label} title={mark.help}><Icon name={mark.icon} /></span>
              {/if}
            </span>
          </ClickRow>
        {/each}
      </div>
    {/if}
  {/if}
{/if}
