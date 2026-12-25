<!-- An icon (icons.ts). `class` for what places it. -->
<script lang="ts">
  import { ICONS, type IconName } from "../icons.ts";

  let { name, class: cls }: { name: IconName; class?: string } = $props();
</script>

<!-- The drawing is ours: nothing that comes from the hub. -->
<span class={["glyph", cls]} aria-hidden="true">{@html `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`}</span>
