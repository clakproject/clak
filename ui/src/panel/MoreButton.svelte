<script lang="ts">
  import Icon from "../lib/components/Icon.svelte";
  import { openMenu, type MenuItem } from "./Menu.svelte";

  let { items }: { items: () => MenuItem[] } = $props();
</script>

<button class="plain icon-button" title="More" aria-label="More" aria-haspopup="menu"
  onclick={(e) => openMenu(e.currentTarget, items())}><Icon name="more" /></button>
