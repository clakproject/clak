<script lang="ts">
  import type { ConfigImport } from "../lib/app-data.ts";
  import { invoke } from "../lib/backend.ts";
  import Section from "../lib/components/Section.svelte";
  import Setting from "../lib/components/Setting.svelte";
  import { hub } from "../lib/hub.svelte.ts";
  import { plural } from "../lib/names.ts";
  import { settings } from "./settings.svelte.ts";

  let result = $state.raw<ConfigImport[] | string>();

  async function exportConfig() {
    try {
      const done = await invoke("config_export");
      if (!done) return;
      const { connectors, apis } = done.counts;
      result = `Exported ${plural(connectors, "MCP server", "MCP servers")} and ${plural(apis, "API", "APIs")} to ${done.path}`;
    } catch (e) {
      result = String(e);
    }
  }

  async function importConfig() {
    try {
      const imported = await invoke("config_import");
      if (imported) result = imported;
    } catch (e) {
      result = String(e);
    }
  }
</script>

<Section text="Configuration file" />
<div class="card group settings">
  <Setting icon="file" text="Transfer servers and APIs" detail="Share a configuration file without stored credentials or permissions."
    title="No token, key or sign-in goes in the file, and no permission: each server asks for what it needs, and each agent asks as usual">
    <button onclick={importConfig} disabled={hub.state.offline}>Import…</button>
    <button onclick={exportConfig}>Export…</button>
    {#snippet below()}
      {#if settings.secrets.length}
        <div class="caution-text">The command line of {settings.secrets.join(", ")} looks like it carries a key: it goes in the file as it is.</div>
      {/if}
      {#if typeof result === "string" && result}
        <div class="quiet selectable">{result}</div>
      {:else if Array.isArray(result)}
        <div class="transfer-results">
          {#each result as r, i (i)}
            <div class={r.ok ? "quiet" : "danger"}>{r.kind} “{r.name}”: {r.ok ? r.added ? "added" : "already here" : r.message}</div>
          {:else}
            <div class="quiet">Nothing in that file.</div>
          {/each}
        </div>
      {/if}
    {/snippet}
  </Setting>
</div>
