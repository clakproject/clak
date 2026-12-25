<!-- Labels and values. -->
<script lang="ts">
  import type { Line } from "../lib/hub-data.ts";

  let { lines }: { lines: Line[] } = $props();
</script>

{#if lines.length}<dl class="lines">{#each lines as line}<dt>{line.label}</dt><dd>{line.value}</dd>{/each}</dl>{/if}
