<!-- The icon's box: each agent with the programs it may use under it, or, with no agent, the
     programs that are ready; the waiting questions, a newer Clak if there is one, the way to the
     panel. A click on an agent opens the panel on it,
     one on a program its history. The window stays while it is hidden. -->
<script lang="ts">
  import { tick } from "svelte";
  import type { UpdateStatus } from "../lib/app-data.ts";
  import { invoke, listen } from "../lib/backend.ts";
  import AgentTile from "../lib/components/AgentTile.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Logo from "../lib/components/Logo.svelte";
  import ProgramName from "../lib/components/ProgramName.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Tile from "../lib/components/Tile.svelte";
  import * as D from "../lib/describe.ts";
  import type { Grant, Session } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { arrivals } from "../lib/motion.ts";
  import { plural } from "../lib/names.ts";

  /// Whether the hub has been read: nothing of it is shown, or measured, before.
  let ready = $state(false);
  let update = $state.raw<UpdateStatus | null>(null);
  let content: HTMLElement;

  async function start() {
    await hub.start();
    ready = true;
    // "2 minutes ago" moves on even when the hub is silent.
    void listen("flyout-shown", () => hub.tick());
    // Drawn and measured first: the box opens without waiting for the newer version.
    await tick();
    update = await invoke("update_status");
    void listen("update", (u) => (update = u));
  }
  void start();

  const bySince = (a: { since: number }, b: { since: number }) => a.since - b.since;
  const open = (tab: string | null) => void invoke("open_panel", { tab });
  const revoke = (g: Grant) => hub.send({ type: "revoke", grant_id: g.id });

  const offline = $derived(hub.mode === "offline" || hub.state.offline);
  const sessions = $derived([...hub.state.sessions].sort(bySince));
  const pending = $derived(hub.state.pending);
  const bypass = $derived(offline ? null : D.bypass(hub.state, hub.now));
  /// Clak's own settings are always there: they don't count.
  const programs = $derived(offline ? [] : hub.state.resources.filter((r) => r.origin.kind !== "hub").sort(bySince));
  /// Two rows: past them, the last place says how many more there are.
  const PLACES = 8;
  const shown = $derived(programs.length > PLACES ? programs.slice(0, PLACES - 1) : programs);
  const headline = $derived.by(() => {
    if (!ready) return "";
    if (offline) return "Not running";
    const many = programs.length && plural(programs.length, "program", "programs");
    if (!sessions.length) return ["Ready", many].filter(Boolean).join(" · ");
    const grants = hub.state.grants.length;
    return [plural(sessions.length, "agent", "agents"), many, grants && plural(grants, "permission", "permissions")].filter(Boolean).join(" · ");
  });
  const version = $derived(update?.newer?.version);

  // A row that changes place is moved, and the focus in it is lost on the way: back to it.
  $effect.pre(() => {
    void hub.state;
    const had = document.activeElement;
    void tick().then(() => {
      if (document.activeElement === document.body && had instanceof HTMLElement && had.isConnected) had.focus({ preventScroll: true });
    });
  });

  // The window takes the height of the content: the body, plus what the list hides when it is
  // taller than the window. Said only when it changes.
  let height = 0;
  function fit() {
    const next = Math.ceil(document.body.offsetHeight + content.scrollHeight - content.clientHeight);
    if (next === height) return;
    height = next;
    void invoke("flyout_resize", { height });
  }
  // As soon as something is redrawn: a window not on screen yet may not observe sizes.
  $effect(() => {
    void [hub.state, hub.mode, hub.now, update];
    if (ready) fit();
  });
  // And for what changes size by itself.
  $effect(() => {
    if (!ready) return;
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    return () => observer.disconnect();
  });
</script>

{#snippet program(g: Grant)}
  {@const r = D.resourceOf(hub.state, g.resource_id)}
  {@const title = r ? D.resourceTitle(r) : g.resource_id}
  {@const label = `${title}: calls and statistics`}
  <div class={["program wire", D.recent(g, hub.now) && "live"]} data-id={g.id}>
    <button class="plain hit program-open" type="button" title={label} aria-label={label} onclick={() => open(`status:history:${g.id}`)}>
      <ProgramTile state={hub.state} resource={r} size={24} />
      <span class="lines">
        <ProgramName resource={r} fallback={g.resource_id} />
        <span class="quiet ellipsis" title={D.grantDetail(g, hub.now)}>{D.grantBrief(g, hub.now)}{#if g.errors}<span class="errors">{` · ${plural(g.errors, "error", "errors")}`}</span>{/if}</span>
      </span>
    </button>
    <button class="bare ends revoke" type="button" title={`Ends the permission to use ${title}`} onclick={() => revoke(g)}>Revoke</button>
  </div>
{/snippet}

{#snippet agent(s: Session)}
  {@const own = hub.state.grants.filter((g) => g.session_id === s.id).sort(bySince)}
  {@const label = `${D.sessionTitle(s)}: open in the panel`}
  <div class="card agent" data-id={s.id}>
    <div class={["head", own.length && "wired"]}>
      <button class="plain hit agent-open" type="button" title={label} aria-label={label} onclick={() => open("status")}>
        <AgentTile session={s} size={28} />
        <span class="lines">
          <strong class="ellipsis">{D.sessionTitle(s)}</strong>
          <span class="quiet ellipsis">{s.via === "mcp" ? "MCP" : "Command line"} · {own.length ? plural(own.length, "program", "programs") : "no programs yet"}</span>
        </span>
      </button>
    </div>
    {#if own.length}
      <div class="wires">{#each own as g (g.id)}{@render program(g)}{/each}</div>
    {/if}
  </div>
{/snippet}

<header>
  <Logo />
  <div class="lines">
    <div class="name">Clak</div>
    <div id="headline" class="quiet ellipsis">{headline}</div>
  </div>
</header>
<main id="content" bind:this={content}>
  <button id="bypass" class={["notice warn", !bypass && "hidden"]} onclick={() => open("settings:general")}>
    {#if bypass}<span class="lines"><span class="title">Permissions bypassed for {bypass.who}</span><span class="quiet">{bypass.left} · Open settings</span></span>{/if}
  </button>
  <section id="pending" class={[!pending.length && "hidden"]} {@attach arrivals}>
    {#each pending as p (p.id)}
      <div class="notice warn" data-id={p.id}>
        <span class="lines"><span class="title">{p.title}</span><span class="quiet">Waiting for your answer</span></span>
        <!-- Only the app hosting the hub shows the question. -->
        {#if hub.mode === "local"}<button class="accent" type="button" title="Brings the permission window to the front" onclick={() => void invoke("consent_front")}>Answer</button>{/if}
      </div>
    {/each}
  </section>
  <section id="agents" {@attach arrivals}>
    {#if ready}
      {#if sessions.length && !offline}
        {#each sessions as s (s.id)}{@render agent(s)}{/each}
      {:else if programs.length}
        <div class="quiet ready">Your agents can ask to use these</div>
        <div class="programs">
          {#each shown as r (r.id)}
            {@const label = `${D.resourceTitle(r)}: open in the panel`}
            <button class="plain ready-program" type="button" title={label} aria-label={label} onclick={() => open(`programs:program:${r.id}`)}>
              <ProgramTile state={hub.state} resource={r} size={36} />
              <span class="ellipsis">{r.resource.app}</span>
            </button>
          {/each}
          {#if programs.length > shown.length}
            {@const more = programs.length - shown.length}
            <button class="plain ready-program" type="button" title="All the programs, in the panel" aria-label={`${more} more: open in the panel`} onclick={() => open("programs")}>
              <span class="tile size-36 more">+{more}</span>
              <span>More</span>
            </button>
          {/if}
        </div>
      {:else}
        <div class="empty">{offline ? "Agents can't reach your programs" : "No program is connected yet"}</div>
      {/if}
    {/if}
  </section>
  <!-- A newer Clak: the row opens Settings, where it installs. -->
  <section id="update" class={[!version && "hidden"]}>
    {#if version}
      {@const label = `Clak ${version}: install from Settings`}
      <button class="plain hit update-row" type="button" title={label} aria-label={label} onclick={() => open("settings:about")}>
        <Tile icon="refresh" size={28} />
        <span class="lines">
          <span class="title ellipsis">Clak {version} is available</span>
          <span class="quiet ellipsis">Install from Settings</span>
        </span>
      </button>
    {/if}
  </section>
</main>
<footer>
  <button id="panel" class="plain hit" type="button" onclick={() => open(null)}><span>Open the panel</span><Icon name="chevron" /></button>
  <IconButton icon="power" label="Quit Clak" onclick={() => void invoke("quit")} />
</footer>
