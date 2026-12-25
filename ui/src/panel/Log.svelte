<!-- The oldest rows are at the top. Follow new ones only from the bottom. On the Mac the
     text is selectable. On Windows click, Ctrl and Shift select rows and Ctrl+C copies them. -->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { copy } from "../lib/clipboard.ts";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import PageTitle from "../lib/components/PageTitle.svelte";
  import { clock } from "../lib/describe.ts";
  import type { LogLine } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { mac } from "../lib/platform.ts";
  import { choices, pickRow } from "./log.ts";
  import type { Show } from "./routes.ts";

  let { show }: { show: Show } = $props();

  let list: HTMLDivElement;
  let filter = $state("");
  let agent = $state("");
  let program = $state("");
  const rows = $derived(hub.visibleLog);
  const grants = $derived(new Set(hub.state.grants.map((g) => g.id)));
  const search = $derived(filter.trim().toLowerCase());
  const visible = $derived(new Set(rows.filter((r) =>
    (!search || r.text.toLowerCase().includes(search)) && (!agent || r.agent === agent) && (!program || r.program === program))));

  const agents = $derived(choices(rows, "agent", agent));
  const programs = $derived(choices(rows, "program", program));

  // Lines have no unique id. The hub retains their identity when it trims the backlog.
  const picked = new SvelteSet<LogLine>();
  let anchor = -1;
  function pick(row: LogLine, e: MouseEvent) {
    if (!mac) anchor = pickRow([...visible], row, picked, anchor, e);
  }

  function copySelection(e: KeyboardEvent) {
    if (mac || !e.ctrlKey || e.key.toLowerCase() !== "c") return;
    const selected = rows.filter((r) => picked.has(r));
    if (!selected.length) return;
    void copy(selected.map((r) => `${clock(r.ts)}  ${r.text}`).join("\r\n"));
    e.preventDefault();
  }

  function clear() {
    hub.clearLog();
    picked.clear();
    anchor = -1;
    agent = program = "";
  }

  export async function shown() {
    await tick();
    list.scrollTop = list.scrollHeight;
  }

  $effect.pre(() => {
    const kept = new Set(rows);
    untrack(() => { for (const line of picked) if (!kept.has(line)) picked.delete(line); });
    if (list && list.scrollHeight - list.scrollTop - list.clientHeight < 24) void shown();
  });
</script>

<PageTitle text="Log">
  <select aria-label="Agent" class:hidden={!agents.length} bind:value={agent}>
    <option value="">All agents</option>
    {#each agents as name (name)}<option value={name}>{name}</option>{/each}
  </select>
  <select aria-label="Program" class:hidden={!programs.length} bind:value={program}>
    <option value="">All programs</option>
    {#each programs as name (name)}<option value={name}>{name}</option>{/each}
  </select>
  <label class="search"><Icon name="search" /><input type="search" placeholder="Filter events" aria-label="Filter events" spellcheck="false"
    title="Connections, permissions, revocations. Command contents are never logged." bind:value={filter}></label>
  <IconButton icon="trash" label="Clear all events in this panel" onclick={clear} />
</PageTitle>
<div class="card log">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (one stop for scrolling and copying the log) -->
  <div class={["log-list", { selectable: mac }]} role="list" aria-label="Log" tabindex="0" bind:this={list} onkeydown={copySelection}>
    {#each rows as row (row)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (mouse selection on Windows, the call has its own button) -->
      <div class={["log-row", row.kind, { hidden: !visible.has(row), selected: picked.has(row) }]} role="listitem" onclick={(e) => pick(row, e)}>
        <span class="time mono">{clock(row.ts)}</span><span class={["dot", row.kind]}></span><span class="text">{row.text}</span>
        {#if row.call_id}
          <button class={["plain icon-button", { hidden: hub.readonly || !row.grant_id || !grants.has(row.grant_id) }]}
            title="Open this call" aria-label="Open this call" onclick={(e) => {
              e.stopPropagation();
              show(`status:call:${row.grant_id}:${row.call_id}`);
            }}><Icon name="chevron" /></button>
        {/if}
      </div>
    {/each}
  </div>
  <div class={["log-empty", { hidden: visible.size }]} role="status">{rows.length ? "No events match this filter" : "No activity yet"}</div>
</div>
