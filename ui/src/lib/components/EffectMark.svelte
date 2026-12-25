<!-- What a command does, next to its name: nothing for one that doesn't say. The sentence is
     `EFFECTS[effect].says` (effects.ts). -->
<script lang="ts">
  import { EFFECTS } from "../effects.ts";
  import type { Effect } from "../hub-data.ts";

  let { effect }: { effect: Effect | null | undefined } = $props();

  const mark = $derived(effect ? EFFECTS[effect] : null);
</script>

{#if mark}<span class={["badge effect", mark.tone]} title={mark.says}>{mark.label}</span>{/if}
