<script lang="ts">
  import Icon from "../lib/components/Icon.svelte";
  import { openMenu, type MenuItem } from "./Menu.svelte";

  let { items, version }: { items: () => MenuItem[]; version: string } = $props();
</script>

<button class="plain icon-button" title="More" aria-label="More" aria-haspopup="menu"
  onclick={(e) => openMenu(e.currentTarget, items(), version)}><Icon name="more" /></button>
