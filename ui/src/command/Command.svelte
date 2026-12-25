<!-- A command's question in full, in a window of its own, opened from the question's row: what
     changed since the user approved it, what the agent sends with it (as the hub cleaned it,
     secrets masked), what it does, what it takes. Nothing here answers: the question's window
     does, and this one closes with it. -->
<script lang="ts">
  import EffectMark from "../lib/components/EffectMark.svelte";
  import { EFFECTS } from "../lib/effects.ts";
  import type { ConsentRequest, Line } from "../lib/hub-data.ts";
  import { entering } from "../lib/motion.ts";

  let { request }: { request: ConsentRequest | null } = $props();

  const value = (lines: Line[], label: string) => lines.find((l) => l.label === label)?.value;

  const tool = $derived(request?.tools[0]);
  const context = $derived.by(() => {
    const program = value(request?.what ?? [], "Program");
    const agent = value(request?.who ?? [], "Agent");
    return [program && `in ${program}`, agent && `asked by ${agent}`].filter(Boolean).join(" · ");
  });
</script>

<svelte:head>
  {#if request}<title>Clak — {tool?.name || "command"}</title>{/if}
</svelte:head>

{#snippet lines(items: Line[])}
  {#each items as line}
    <dt>{line.label}</dt>
    <dd class="selectable">{line.value}</dd>
  {/each}
{/snippet}

<div class="titlebar" data-tauri-drag-region></div>
{#if request}
  <main {@attach entering({ rise: 6 })}>
    <header>
      <h1>
        <span class="name selectable">{tool?.name}</span>
        {#if tool?.note}<span class="badge warn">{tool.note}</span>{/if}
        <EffectMark effect={tool?.effect} />
      </h1>
      <p id="context" class="quiet">{context}</p>
      {#if tool?.effect}
        <p id="effect" class={tool.effect === "destructive" ? "notice err" : "quiet"}>{EFFECTS[tool.effect].says}</p>
      {/if}
    </header>
    {#if tool?.changes.length}
      <section>
        <h2>Changes since approval</h2>
        <dl id="changes" class="card facts">{@render lines(tool.changes)}</dl>
      </section>
    {/if}
    {#if request.arguments.length}
      <section>
        <h2>Arguments <span class="count">sent by the agent</span></h2>
        <dl class="card facts code">{@render lines(request.arguments)}</dl>
      </section>
    {/if}
    {#if tool?.description}
      <section>
        <h2>Description</h2>
        <p id="description" class="card selectable">{tool.description}</p>
      </section>
    {/if}
    {#if tool?.parameters.length}
      <section>
        <h2>Parameters</h2>
        <dl class="card facts named">{@render lines(tool.parameters)}</dl>
      </section>
    {/if}
  </main>
{:else}
  <main><p class="quiet">This question is no longer open.</p></main>
{/if}
