<!-- An agent's tile: its own icon, or its initials. Those of the name without the folder it is
     in: the same agent has the same color everywhere. -->
<script lang="ts">
  import type { Session } from "../hub-data.ts";
  import Tile from "./Tile.svelte";

  let { session, size }: { session: Session; size: 28 | 36 } = $props();
</script>

<Tile name={session.name || session.label} {size} source={session.exe} />
