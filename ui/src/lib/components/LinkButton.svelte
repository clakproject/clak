<!-- A button that looks like a link, with the icon in front. -->
<script lang="ts">
  import type { MouseEventHandler } from "svelte/elements";
  import type { IconName } from "../icons.ts";
  import Icon from "./Icon.svelte";

  let { text, icon, title, onclick }: { text: string; icon?: IconName; title?: string; onclick: MouseEventHandler<HTMLButtonElement> } = $props();
</script>

<button class="link" {title} {onclick}>{#if icon}<Icon name={icon} />{/if}<span>{text}</span></button>
