<script lang="ts">
  import PageTitle from "../lib/components/PageTitle.svelte";
  import Section from "../lib/components/Section.svelte";
  import { arrivals } from "../lib/motion.ts";
  import { mac } from "../lib/platform.ts";
  import About from "./About.svelte";
  import Backup from "./Backup.svelte";
  import Configuration from "./Configuration.svelte";
  import General from "./General.svelte";
  import Setup from "./Setup.svelte";
  import { keepFocus, keepScroll } from "../lib/focus.ts";
  import type { Tab } from "./routes.ts";
  import { settings } from "./settings.svelte.ts";
  import { setup } from "./setup.svelte.ts";

  let { page, current }: { page?: HTMLElement; current?: Tab } = $props();

  const parts = [
    { id: "general", title: "General" }, { id: "integration", title: "Integration" },
    { id: "backup", title: "Backup" }, { id: "about", title: "About" },
  ];
  const buttons: HTMLButtonElement[] = $state([]);
  let part = $state("general");

  $effect.pre(() => {
    void setup.data;
    if (current === "settings" && part === "integration") {
      void keepScroll(page);
      void keepFocus(page);
    }
  });

  export function route(place: string) {
    part = parts.some((p) => p.id === place) ? place : "general";
    if (page) page.scrollTop = 0;
    if (part === "integration") void setup.refresh();
  }

  function move(e: KeyboardEvent) {
    const here = parts.findIndex((p) => p.id === part);
    const to = { ArrowRight: here + 1, ArrowLeft: here - 1, Home: 0, End: parts.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + parts.length) % parts.length;
    route(parts[next]!.id);
    buttons[next]?.focus();
  }

  export function shown() {
    void settings.refresh();
    if (part === "integration") void setup.refresh();
  }
</script>

<svelte:window onfocus={() => { if (current === "settings") shown(); }} />

<PageTitle text="Settings">
  <div class={mac ? "segmented" : "pivot"} role="tablist" aria-label="Settings">
    {#each parts as p, i (p.id)}
      {@const selected = p.id === part}
      <button bind:this={buttons[i]} role="tab" id={`settings-tab-${p.id}`} aria-controls={`settings-${p.id}`}
        class:selected aria-selected={selected} tabindex={selected ? 0 : -1}
        onclick={() => route(p.id)} onkeydown={move}>{p.title}</button>
    {/each}
  </div>
</PageTitle>
{#each parts as p (p.id)}
  <div role="tabpanel" id={`settings-${p.id}`} aria-labelledby={`settings-tab-${p.id}`} class:hidden={p.id !== part}
    {@attach p.id === "general" ? arrivals : undefined}>
    {#if p.id === "general"}
      {#if settings.data}<General data={settings.data} />{/if}
    {:else if p.id === "integration"}
      <Setup />
    {:else if p.id === "backup"}
      <Section text="Backup" title="Everything you set up here, tokens and permissions included, in a file locked with your password" />
      <Backup />
      <div>{#if settings.data}<Configuration />{/if}</div>
    {:else if settings.data}
      <About data={settings.data} />
    {/if}
  </div>
{/each}
