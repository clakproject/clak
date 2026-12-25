<script lang="ts">
  import { choice } from "../lib/choice.ts";
  import Tile from "../lib/components/Tile.svelte";
  import { ago } from "../lib/describe.ts";
  import type { Block } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";

  let { block }: { block: Block } = $props();
</script>

<div class="grant wire blocked" data-id={block.id}>
  <span class="row-body">
    <Tile icon="deny" size={24} />
    <span class="lines">
      <strong class="ellipsis">{block.program}</strong>
      <span class="quiet ellipsis">Blocked {ago(block.since, clock.status)}{block.session_id ? "" : ` for ${block.agent} (pid ${block.pid})`}</span>
    </span>
  </span>
  {#if !hub.readonly}
    <button class="small bare" title="The agent may ask again" {@attach choice({ is: ["unblock", block.id] })}
      onclick={() => hub.send({ type: "unblock", id: block.id })}>Unblock</button>
  {/if}
</div>
