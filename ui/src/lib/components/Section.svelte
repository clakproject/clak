<!-- A section's title, with how many and what goes on the right. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { text, count, title, children }: { text: string; count?: number; title?: string; children?: Snippet } = $props();
</script>

<div class="section"><h2 {title}>{text}</h2>{#if count !== undefined}<span class="count">{count}</span>{/if}{#if children}<div class="actions">{@render children()}</div>{/if}</div>
