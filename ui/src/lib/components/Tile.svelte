<!-- A program's or an agent's tile: its real icon once read (`source`: an executable's path,
     `mcp:<id>`, `api:<id>` or `clak`); until then, and without one, a symbol or the initials of a
     name. -->
<script lang="ts">
  import { appIcon, isSite } from "../app-icons.svelte.ts";
  import type { IconName } from "../icons.ts";
  import { initials } from "../names.ts";
  import Icon from "./Icon.svelte";

  type Props = { size: 20 | 24 | 28 | 36 | 40 | 48; source?: string | null } & ({ icon: IconName } | { name: string });
  let { size, source, ...shown }: Props = $props();

  const own = $derived("name" in shown ? initials(shown.name) : null);
  const image = $derived(appIcon(source, size));
</script>

<span
  class={["tile", own && "initials", `size-${size}`, own && `hue-${own.hue}`, image && "image", image && source && isSite(source) && "site"]}
  aria-hidden={own ? "true" : undefined}
>{#if image}<img src={image} alt="" width={size} height={size} draggable="false">{:else if own}{own.letters}{:else if "icon" in shown}<Icon name={shown.icon} />{/if}</span>
