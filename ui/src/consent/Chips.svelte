<!-- The commands of a program, as names to tap, each with its note (new, changed, asks every
     time): what one does opens under them. -->
<script lang="ts">
  import { EFFECTS } from "../lib/effects.ts";
  import type { ConsentTool } from "../lib/hub-data.ts";

  let { tools }: { tools: ConsentTool[] } = $props();

  let open = $state.raw<ConsentTool | null>(null);
</script>

<div class="tools-chips">
  <div class="chips">
    {#each tools as tool}
      <button
        class={["chip", open === tool && "on"]} type="button" aria-expanded={open === tool}
        onclick={() => (open = open === tool ? null : tool)}
      >{tool.name}{#if tool.note}<span class="chip-note">{tool.note}</span>{/if}{#if tool.effect}<span class={["chip-note", tool.effect]}>{tool.effect}</span>{/if}</button>
    {/each}
  </div>
  {#if open}
    <div class="chip-text quiet"><span class="chip-name">{open.name}</span>{open.description || "No description."}{#if open.effect}<div class="chip-effect">{EFFECTS[open.effect].says}</div>{/if}</div>
  {/if}
</div>
