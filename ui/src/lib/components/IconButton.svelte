<!-- A button that is only an icon: `label` is read aloud, and shown on hover. -->
<script lang="ts">
  import type { MouseEventHandler } from "svelte/elements";
  import type { IconName } from "../icons.ts";
  import Icon from "./Icon.svelte";

  let { icon, label, onclick }: { icon: IconName; label: string; onclick: MouseEventHandler<HTMLButtonElement> } = $props();
</script>

<button class="plain icon-button" title={label} aria-label={label} {onclick}><Icon name={icon} /></button>
