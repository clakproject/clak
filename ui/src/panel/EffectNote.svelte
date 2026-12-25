<script lang="ts">
  import type { Effect } from "../lib/hub-data.ts";

  let { list }: { list: { effect: Effect | null }[] } = $props();
</script>

{#if list.some((c) => c.effect)}
  <div class="quiet effect-note">Read-only and destructive come from the program, or from a REST API's HTTP method. Clak doesn't check.</div>
{/if}
