<script lang="ts">
  import Offline from "../lib/components/Offline.svelte";
  import PageTitle from "../lib/components/PageTitle.svelte";
  import { hub } from "../lib/hub.svelte.ts";
  import { enterPage } from "../lib/motion.ts";
  import Call from "./Call.svelte";
  import History from "./History.svelte";
  import Overview from "./Overview.svelte";
  import { clock } from "./clock.svelte.ts";
  import { keepFocus } from "./focus.ts";
  import { statusView, type Show, type StatusView, type Tab } from "./routes.ts";

  let { page, current, show }: { page?: HTMLElement; current?: Tab; show: Show } = $props();

  let view = $state.raw<StatusView>({ page: "overview" });
  let waiting = $state.raw<StatusView>();
  const broker = $derived(!hub.state.offline && hub.state.broker);

  function go(next: StatusView) {
    clock.status = Date.now();
    void keepFocus(page);
    view = next;
    if (page) {
      enterPage(page);
      page.scrollTop = 0;
    }
  }

  export function home() {
    if (view.page !== "overview") go({ page: "overview" });
  }

  export function route(place: string) {
    const next = statusView(place);
    if (broker) go(next);
    else waiting = next;
  }

  // A request from the tray can precede the first state. Losing the hub later ends the visit.
  $effect.pre(() => {
    if (!broker) view = { page: "overview" };
    else if (waiting) {
      go(waiting);
      waiting = undefined;
    }
  });
</script>

{#if current}
  {#if !broker}
    <PageTitle text="Status" />
    <Offline />
  {:else}
    {#key view}
      {#if view.page === "history"}
        <History id={view.id} {go} {show} {home} />
      {:else if view.page === "call"}
        <Call id={view.id} call={view.call} {go} {home} />
      {:else}
        <Overview {broker} {go} {show} />
      {/if}
    {/key}
  {/if}
{/if}
