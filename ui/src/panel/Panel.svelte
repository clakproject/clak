<script lang="ts">
  import { flushSync, onMount } from "svelte";
  import { listen } from "../lib/backend.ts";
  import Icon from "../lib/components/Icon.svelte";
  import Logo from "../lib/components/Logo.svelte";
  import { attention } from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { arrivals, enterPage } from "../lib/motion.ts";
  import HubFooter from "./HubFooter.svelte";
  import Log from "./Log.svelte";
  import Menu from "./Menu.svelte";
  import Programs from "./Programs.svelte";
  import Settings from "./Settings.svelte";
  import Status from "./Status.svelte";
  import { keepFocus, keepScroll } from "../lib/focus.ts";
  import { programsOf } from "./programs.ts";
  import { destination, tabs, type Tab } from "./routes.ts";

  let current = $state<Tab>();
  const pages: Partial<Record<Tab, HTMLElement>> = $state({});
  let status = $state<Status>();
  let programs = $state<Programs>();
  let log = $state<Log>();
  let settings = $state<Settings>();

  // "5 min ago" moves on even when the hub is silent.
  $effect(() => {
    const ticks = setInterval(() => hub.tick(), 15000);
    return () => clearInterval(ticks);
  });
  const entries = $derived(programsOf(hub.state));
  const needs = $derived(attention(hub.state));
  const counts = $derived({ status: hub.state.pending.length, programs: entries.length, log: 0, settings: 0 });

  $effect.pre(() => {
    void hub.state;
    void hub.mode;
    void hub.replies;
    if (current) {
      void keepScroll(pages[current]);
      void keepFocus(pages[current]);
    }
  });

  function show(where: string) {
    const { tab, place } = destination(where);
    if (place !== undefined) {
      if (tab === "status") status!.route(place);
      if (tab === "programs") programs!.route(place);
      if (tab === "settings") settings!.route(place);
    }
    if (current && current !== tab) enterPage(pages[tab]!);
    current = tab;
    if (location.hash.slice(1) !== tab) history.replaceState(null, "", "#" + tab);
    if (tab === "programs") programs!.shown();
    if (tab === "log") log!.shown();
    if (tab === "settings") settings!.shown();
  }

  // Only a second click on the item itself goes home.
  function choose(tab: Tab) {
    if (tab === current) {
      if (tab === "status") status!.home();
      if (tab === "programs") programs!.home();
    }
    show(tab);
  }

  onMount(() => {
    show(location.hash.slice(1));
    // Finish applying a preceding state to the tab it arrived on before switching pages.
    const stop = listen("panel-tab", (where) => flushSync(() => show(where)));
    return () => { void stop.then((off) => off()); };
  });
</script>

<nav id="nav" aria-label="Pages">
  <div class="drag" data-tauri-drag-region></div>
  <div class="brand"><Logo /><span>Clak</span></div>
  {#each tabs as tab (tab.id)}
    {@const selected = tab.id === current}
    {@const alert = tab.id === "programs" ? needs.length : 0}
    {@const count = alert || counts[tab.id]}
    <button class={["plain item", { selected }]} aria-label={tab.title} title={tab.title}
      aria-current={selected ? "page" : "false"} onclick={() => choose(tab.id)}>
      <Icon name={tab.icon} class="icon" /><span class="label">{tab.title}</span><span
        class={["badge", { hidden: !count, accent: tab.id === "status", alert }]}
        title={alert ? alert === 1 ? "One needs you" : `${alert} need you` : ""}
      >{count || ""}</span>
    </button>
  {/each}
  <HubFooter {show} />
</nav>
<main id="pages">
  {#each tabs as tab (tab.id)}
    <section bind:this={pages[tab.id]} id={`page-${tab.id}`} aria-label={tab.title}
      class={["page", { hidden: tab.id !== current, fill: tab.id === "log" }]}
      {@attach tab.id === "status" ? arrivals : undefined}>
      {#if tab.id === "status"}
        <Status bind:this={status} page={pages.status} {current} {show} />
      {:else if tab.id === "programs"}
        <Programs bind:this={programs} page={pages.programs} {current} {entries} {needs} {show} />
      {:else if tab.id === "log"}
        <Log bind:this={log} {show} />
      {:else}
        <Settings bind:this={settings} page={pages.settings} {current} />
      {/if}
    </section>
  {/each}
</main>
<div id="readonly" class={["readonly", { hidden: hub.mode !== "remote" }]}>Read-only: the hub runs in another process.</div>
<Menu />
