<!-- Nothing here: what would be, and the button to start with. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { IconName } from "../icons.ts";
  import Icon from "./Icon.svelte";

  let { icon, text, detail, children }: { icon?: IconName; text: string; detail?: string; children?: Snippet } = $props();
</script>

<div class="empty">{#if icon}<Icon name={icon} />{/if}<div class="lines"><strong>{text}</strong>{#if detail}<div class="quiet">{detail}</div>{/if}</div>{@render children?.()}</div>
