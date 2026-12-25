<script lang="ts">
  import { tick, untrack } from "svelte";
  import { appIcon } from "../lib/app-icons.svelte.ts";
  import { invoke } from "../lib/backend.ts";
  import ClickRow from "../lib/components/ClickRow.svelte";
  import Empty from "../lib/components/Empty.svelte";
  import Groups from "../lib/components/Groups.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import Offline from "../lib/components/Offline.svelte";
  import PageTitle from "../lib/components/PageTitle.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Segmented from "../lib/components/Segmented.svelte";
  import { byDomain, iconSource, resourceOf, type Attention } from "../lib/describe.ts";
  import type { AllowedApp } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { arrivals, enterPage } from "../lib/motion.ts";
  import { mac } from "../lib/platform.ts";
  import ApplicationCard from "./ApplicationCard.svelte";
  import type { AppDraft } from "./AppEditor.svelte";
  import Commands from "./Commands.svelte";
  import Discovery from "./Discovery.svelte";
  import { openMenu } from "./Menu.svelte";
  import ProgramPage from "./ProgramPage.svelte";
  import ServiceCard from "./ServiceCard.svelte";
  import { clock } from "./clock.svelte.ts";
  import { keepFocus } from "./focus.ts";
  import type { Program } from "./programs.ts";
  import { programView, type Filter, type ProgramView, type Show, type Tab } from "./routes.ts";

  interface Props {
    current?: Tab;
    page?: HTMLElement;
    entries: Program[];
    needs: Attention[];
    show: Show;
  }
  let { current, page, entries, needs, show }: Props = $props();

  const vault = mac ? "stay in your keychain" : "stay encrypted for your Windows user";
  const filters = {
    all: { title: "All", intro: `Everything agents can use. Tokens, keys and sign-ins ${vault}.`,
      empty: ["apps", "No programs yet", "Open an application that has a Clak extension, or add an MCP server or a REST API."] },
    apps: { title: "Applications", intro: "These applications can reconnect to Clak. Forget one and it asks for permission next time.",
      empty: ["apps", "No trusted applications", "Open an application that has a Clak extension: the first time it connects, Clak asks you."] },
    mcp: { title: "MCP servers", intro: `Agents see each server as a connected program. Tokens and sign-ins ${vault}.`,
      empty: ["mcp", "No MCP servers yet", "Use Add to find servers on this computer or to enter a command or address."] },
    apis: { title: "APIs", intro: `Agents see each API as a program, with a command per endpoint. Keys and tokens ${vault}.`,
      empty: ["api", "No REST APIs yet", "Load an OpenAPI document or add the endpoints you need."] },
  } as const;

  let list: HTMLDivElement;
  let detail: HTMLDivElement;
  let discovery: Discovery;
  let reviewing = $state(false);
  let filter = $state<Filter>("all");
  let view = $state.raw<ProgramView>();
  let scrolled = 0;
  let draft = $state<AppDraft>();

  const options = $derived((Object.keys(filters) as Filter[]).map((value) => ({
    value, text: filters[value].title, count: value === "all" ? entries.length : entries.filter((p) => p.kind === value).length,
  })));
  const listed = $derived(filter === "all" ? entries : entries.filter((p) => p.kind === filter));
  const empty = $derived(filters[filter].empty);
  const own = $derived(hub.state.resources.filter((r) => r.origin.kind === "hub"));
  const groups = $derived.by(() => {
    const attention = new Set(needs.map((n) => n.id));
    return byDomain(listed, (p) => p.url, "On this computer").map((g) => ({
      ...g, alert: g.items.filter((p) => attention.has(p.id)).length,
      help: g.key === "local" ? "Applications, and servers started by Clak on this computer" : `What is at ${g.title} and its subdomains`,
    }));
  });

  // Keep the list in place behind a program, with the rows it had on entry.
  const cards = $derived({ groups, own: filter === "all" ? own : [] });
  let behind = $state.raw<typeof cards>();
  const displayed = $derived(view ? behind : cards);

  // The program's icon, like the list's, follows the Server icons switch in Settings
  // even when it's the other page that shows. Don't keep its commands or forms mounted.
  let lastIcon = $state<string | null>(null);
  $effect(() => {
    if (view) {
      const r = view.page === "program" ? resourceOf(hub.state, view.id) : undefined;
      lastIcon = r?.origin.kind === "hub" ? "clak" : r?.origin.kind === "connector" ? iconSource(hub.state, r.id) : null;
    } else {
      behind = undefined;
      if (lastIcon) appIcon(lastIcon, 48);
    }
  });

  function select(kind: Filter) {
    view = undefined;
    filter = kind;
    clock.programs = Date.now();
    if (page) page.scrollTop = 0;
  }

  function go(next: ProgramView) {
    clock.programs = Date.now();
    if (view) void keepFocus(detail);
    else {
      scrolled = page?.scrollTop ?? 0;
      if (current) behind = cards;
    }
    view = next;
    if (page) page.scrollTop = 0;
  }

  $effect(() => {
    if (view) enterPage(detail);
  });

  export async function home() {
    if (!view) return;
    view = undefined;
    clock.programs = Date.now();
    await tick();
    enterPage(list);
    if (page) page.scrollTop = scrolled;
  }

  export function route(place: string) {
    const next = programView(place);
    if (typeof next === "string") select(next);
    else if (next) go(next);
  }

  export function shown() {
    if (!view) discovery.look();
  }

  function add(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
    openMenu(e.currentTarget, [
      { label: "MCP server…", run: () => invoke("connector_open", { id: null, signIn: false }).catch(() => {}) },
      { label: "REST API…", run: () => invoke("api_open", { id: null, signIn: false }).catch(() => {}) },
      "-",
      { label: "Discover MCP servers…", run: () => { select("mcp"); discovery.review(); } },
    ]);
  }

  async function edit(app: AllowedApp) {
    draft = { key: app.key, name: app.name, label: app.label || "", command: app.command || "", exe: app.exe, was: app.exe, error: "" };
    await tick();
    const editor = list.querySelector<HTMLElement>(".app-editor");
    editor?.scrollIntoView({ block: "nearest" });
    const first = editor?.querySelector("input");
    first?.focus();
    first?.setSelectionRange(0, 0);
  }

  $effect.pre(() => {
    if (hub.state.offline) view = undefined;
    if (draft && (hub.readonly || !hub.state.apps.some((a) => a.key === draft?.key))) draft = undefined;
  });

  // Only a new hub state (or a change of mode) needs another look. On entry shown() handles it.
  const ready = $derived(!!current);
  $effect(() => {
    if (!ready) return;
    const count = hub.state.connectors.length;
    const readonly = hub.readonly;
    untrack(() => {
      if (current === "programs") discovery.update(count, readonly);
    });
  });
</script>

<div class:hidden={!!view} bind:this={list}>
  <PageTitle text="Programs">
    <button class="accent" aria-haspopup="menu" disabled={hub.readonly} onclick={add}><Icon name="plus" />Add</button>
  </PageTitle>
  <div class="filter"><Segmented {options} label="Show" value={filter} onchange={select} /></div>
  <p class="intro">{filters[filter].intro}</p>
  <div class:hidden={filter === "apps" || filter === "apis"} {@attach arrivals}>
    <Discovery bind:this={discovery} bind:reviewing />
  </div>
  <div {@attach arrivals}>
    {#if current && displayed}
      {#if hub.state.offline}
        <Offline />
      {:else if displayed.groups.length}
        <Groups store="clak.programs.closed" groups={displayed.groups}>
          {#snippet item(entry)}
            {#if "server" in entry || "api" in entry}
              <ServiceCard item={"server" in entry ? entry.server : entry.api} connected={entry.connected} {show} />
            {:else}
              <ApplicationCard {entry} {show} {edit} bind:draft />
            {/if}
          {/snippet}
        </Groups>
      {:else if !reviewing}
        <Empty icon={empty[0]} text={empty[1]} detail={hub.readonly ? "This hub has none." : empty[2]} />
      {/if}
      {#each displayed.own as resource (resource.id)}
        <div class="own" data-id={resource.id}>
          <ClickRow title="Origin and commands" onclick={() => show(`programs:program:${resource.id}`)}>
            <span class="row-body"><ProgramTile state={hub.state} {resource} size={20} /><span class="quiet ellipsis">Clak's own settings are a program too · clak {resource.name}</span></span>
          </ClickRow>
        </div>
      {/each}
    {/if}
  </div>
</div>
<div class:hidden={!view} bind:this={detail} {@attach arrivals}>
  {#if view?.page === "commands"}
    {#key view}<Commands program={view.key} title={view.title} leave={home} />{/key}
  {:else if view}
    {#key view.id}<ProgramPage {view} {go} leave={home} />{/key}
  {/if}
</div>
