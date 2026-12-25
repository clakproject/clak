<!-- A row that opens on click, with the arrow on the right. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let { title, onclick, children }: { title?: string; onclick: () => void; children: Snippet } = $props();
</script>

<button class="plain click-row" {title} {onclick}>{@render children()}<Icon name="chevron" class="chevron" /></button>
