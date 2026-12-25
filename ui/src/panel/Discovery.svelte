<script lang="ts">
  import { tick } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import type { Found, ImportResult } from "../lib/app-data.ts";
  import { errorText, invoke } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import Notice from "../lib/components/Notice.svelte";
  import { hub } from "../lib/hub.svelte.ts";
  import { plural } from "../lib/names.ts";
  import FoundServer from "./FoundServer.svelte";
  import { clock } from "./clock.svelte.ts";
  import { choose, distinct, entries, markAdded, target } from "./discovery.ts";

  let { reviewing = $bindable() }: { reviewing: boolean } = $props();

  // A scan owns its results. If the hub moves away while it waits the answer goes with it.
  class Scan {
    found = $state<Found[] | null>(null);
    local = $state<Found[] | null>(null);
    chosen = new SvelteSet<string>();
    results = new SvelteMap<string, ImportResult>();
    busy = $state<"scan" | "check" | "import" | null>("scan");
    error = $state("");
    servers = $derived(entries(this.found ?? [], this.local));
  }
  let scan = $state<Scan>();
  let count = 0;

  async function search(review = false) {
    if (hub.readonly || scan?.busy) return;
    const step = new Scan();
    scan = step;
    reviewing = review;
    clock.programs = Date.now();
    try {
      step.found = distinct(await invoke("connector_import_list") ?? []);
    } catch (e) {
      step.error = errorText(e);
      step.found = [];
    }
    step.busy = null;
  }

  export function review() {
    if (scan) reviewing = true;
    else void search(true);
  }

  export function look() {
    if (!reviewing) void search();
  }

  export function update(servers: number, readonly: boolean) {
    const changed = servers !== count;
    count = servers;
    if (readonly) {
      scan = undefined;
      reviewing = false;
    } else if (!scan || (changed && !reviewing)) void search();
  }

  async function checkLocal(step: Scan) {
    if (step.busy || hub.readonly) return;
    step.busy = "check";
    step.error = "";
    let servers: Found[];
    try {
      step.local = distinct(await invoke("connector_check_local"));
      servers = step.servers;
    } catch (e) {
      step.local = null;
      step.error = errorText(e);
      servers = step.found ?? [];
    }
    const available = new Set(servers.filter((f) => !f.added).map((f) => f.key));
    for (const key of step.chosen) if (!available.has(key)) step.chosen.delete(key);
    step.busy = null;
  }

  let importButton = $state<HTMLButtonElement>();
  async function runImport(step: Scan) {
    const keys = [...step.chosen];
    if (!keys.length || step.busy) return;
    const focused = document.activeElement === importButton;
    step.busy = "import";
    step.error = "";
    try {
      const results = await invoke("connector_import", { keys });
      for (const result of results) step.results.set(result.key, result);
      markAdded(step.servers, step.results);
      step.chosen.clear();
    } catch (e) {
      step.error = errorText(e);
    }
    step.busy = null;
    if (focused && step.error && step === scan) {
      await tick();
      if (document.activeElement === document.body) importButton?.focus({ preventScroll: true });
    }
  }

  async function setup(step: Scan, candidate: string) {
    try {
      await invoke("connector_open", { id: null, signIn: false, candidate });
    } catch (e) {
      step.error = errorText(e);
    }
  }

  // If a preview cannot be drawn, discard its scan and let Retry and Add work again.
  function failed(error: unknown) {
    const step = new Scan();
    step.error = errorText(error);
    step.found = [];
    step.busy = null;
    scan = step.error ? step : undefined;
    reviewing = false;
  }

  const sources = (found: Found[]) => [...new Set(found.map((f) => f.source))];
</script>

{#if scan?.error && !reviewing}
  <Notice tone="warn">{scan.error}{#snippet action()}<button onclick={() => search()}>Retry</button>{/snippet}</Notice>
{:else if scan}
  <svelte:boundary onerror={failed}>
    {@render preview(scan)}
  </svelte:boundary>
{/if}

{#snippet preview(step: Scan)}
  {@const busy = step.busy}
  {@const found = step.servers}
  {@const fresh = found.filter((f) => !f.added)}
  {#if reviewing}
    <div class="card import-card discovery">
      <div class="editor-title">
        <h2>Discover MCP servers</h2>
        <p class="quiet">Clak checks client profiles, apps, extensions and programs on PATH. Only import servers you trust. Import starts them and can copy variables or tokens.</p>
        {#if new Set(found.map(target)).size < found.length}
          <p class="quiet">For duplicate commands or addresses, choose which app supplies the credentials.</p>
        {/if}
      </div>
      <div class="local-check">
        <div class="lines">
          <strong>Local HTTP</strong>
          <div class="quiet" role="status">{busy === "check" ? "Waiting for local MCP replies…"
            : step.local?.length ? plural(step.local.length, "MCP server replied", "MCP servers replied")
            : step.local ? "No MCP reply. Enable the server in Figma or JetBrains and try again."
            : "Check the default Figma and JetBrains addresses on this computer without credentials."}</div>
        </div>
        <button disabled={!!busy} onclick={() => checkLocal(step)}>{step.local ? "Check again" : "Check local HTTP"}</button>
      </div>
      {#if step.found === null}
        <div class="quiet" role="status">Looking for MCP servers…</div>
      {:else if found.length}
        {#each sources(found) as source (source)}
          <div class="import-source">
            <div class="section"><h3>{source}</h3></div>
            {#each found.filter((f) => f.source === source) as item (item.key)}
              <FoundServer {item} result={step.results.get(item.key)} busy={!!busy} checked={step.chosen.has(item.key)}
                reply={step.local?.find((f) => target(f) === target(item))}
                onchange={(on) => choose(step.chosen, found, item, on)} setup={() => setup(step, item.key)} />
            {/each}
          </div>
        {/each}
      {:else if !step.error && !step.local}
        <div class="quiet">No local files matched. Check local HTTP or use Add.</div>
      {/if}
      {#if step.error}<Notice tone="err">{step.error}</Notice>{/if}
      <!-- Reposition the sticky bar when its actions change. -->
      {#key busy === "import" ? "importing" : step.results.size ? "done" : found.length ? "choose" : "empty"}
        <div class="buttons">
          <button class="link" disabled={!!busy} onclick={() => search(true)}>Refresh</button>
          <button disabled={!!busy} onclick={() => search()}>{step.results.size ? "Done" : "Cancel"}</button>
          {#if found.length}
            {@const disabled = !step.chosen.size || !!busy}
            <button class="accent" bind:this={importButton} {disabled} {@attach choice({ is: fresh.map((f) => f.key), works: !disabled })}
              onclick={() => runImport(step)}>{busy === "import" ? "Importing…" : step.chosen.size ? `Import ${step.chosen.size}` : "Import"}</button>
          {/if}
        </div>
      {/key}
    </div>
  {:else if fresh.length}
    <Notice tone="info">
      <div role="status">
        <strong>{plural(new Set(fresh.map(target)).size, "possible MCP server", "possible MCP servers")}</strong>
        <div class="quiet">{sources(fresh).join(", ")}</div>
      </div>
      {#snippet action()}<button onclick={review}>Review…</button>{/snippet}
    </Notice>
  {/if}
{/snippet}
