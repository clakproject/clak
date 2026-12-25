<!-- Something to know, with what can be done about it on the right (`action`). -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { tone, title, children, action }: { tone: "info" | "warn" | "err" | "ok"; title?: string; children: Snippet; action?: Snippet } = $props();
</script>

<div class={["notice", tone]} {title}><div class="text">{@render children()}</div>{@render action?.()}</div>
