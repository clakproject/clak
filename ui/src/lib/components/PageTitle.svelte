<!-- A page's title, with what it needs on the right (a filter, a button). -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { text, children }: { text: string; children?: Snippet } = $props();
</script>

<header class="title"><h1>{text}</h1>{#if children}<div class="actions">{@render children()}</div>{/if}</header>
