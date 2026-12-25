<!-- The way back, then the page's title: "Status › Blender — Project". On the Mac only the page
     above, over the title; on Windows all of them, the large NavigationView breadcrumbs. -->
<script lang="ts">
  import { mac } from "../platform.ts";
  import Icon from "./Icon.svelte";

  interface Crumb {
    text: string;
    go: () => void;
  }
  let { trail, last, mono = false }: { trail: [Crumb, ...Crumb[]]; last: string; mono?: boolean } = $props();

  const above = $derived(trail[trail.length - 1]!);
</script>

{#if mac}
  <button class="plain back" onclick={above.go}><Icon name="back" /><span>{above.text}</span></button>
  <header class="title"><h1 class={{ mono }}>{last}</h1></header>
{:else}
  <header class="title crumbs">
    {#each trail as crumb, i (i)}
      <button class="plain crumb" onclick={crumb.go} title={crumb.text}>{crumb.text}</button><Icon name="chevron" class="sep" />
    {/each}
    <h1 class={{ mono }}>{last}</h1>
  </header>
{/if}
