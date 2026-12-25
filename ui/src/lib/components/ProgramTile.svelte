<!-- A connected program's tile: the icon of its executable, of the MCP server or API behind it,
     or Clak's for the hub's own settings. -->
<script lang="ts">
  import { iconSource } from "../describe.ts";
  import type { HubState, Resource } from "../hub-data.ts";
  import Tile from "./Tile.svelte";

  let { state, resource, size }: { state: HubState; resource: Resource | undefined; size: 20 | 24 | 36 | 48 } = $props();

  const origin = $derived(resource?.origin);
</script>

{#if origin?.kind === "hub"}
  <Tile icon="settings" {size} source="clak" />
{:else if origin?.kind === "connector"}
  <Tile icon={origin.protocol === "rest" ? "api" : "mcp"} {size} source={resource && iconSource(state, resource.id)} />
{:else}
  <Tile icon="program" {size} source={origin?.exe} />
{/if}
