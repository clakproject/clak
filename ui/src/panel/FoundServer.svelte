<script lang="ts">
  import type { Found, ImportResult } from "../lib/app-data.ts";
  import Badge from "../lib/components/Badge.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import { unencrypted } from "../lib/describe.ts";
  import { locationOf } from "./discovery.ts";

  interface Props {
    item: Found;
    reply?: Found;
    result?: ImportResult;
    busy: boolean;
    checked: boolean;
    onchange: (checked: boolean) => void;
    setup: () => void;
  }
  let { item, reply, result, busy, checked, onchange, setup }: Props = $props();

  const possible = $derived(item.evidence === "executable");
  const blocked = $derived(!!item.problem || !!item.added || !!result?.ok);
</script>

<svelte:element this={possible ? "div" : "label"} class="pick import-row" data-id={`import:${item.key}`}>
  {#if !possible}
    <input type="checkbox" aria-label={`${item.source}: ${item.name}`} {checked} disabled={blocked || busy} onchange={(e) => onchange(e.currentTarget.checked)}>
  {/if}
  <div class="lines">
    <div class="ed-title">
      <strong>{item.name}</strong><Tag text={item.transport === "stdio" ? "stdio" : "HTTP"} />
      {#if reply}<Badge text="MCP replied" tone="ok" />
      {:else if possible}<Badge text="Possible" tone="warn" />
      {:else if item.evidence === "app"}<Badge text="Installed" tone="accent" />
      {:else}<Tag text={item.evidence === "bundle" ? "Extension" : "Profile"} />{/if}
    </div>
    <div class="mono quiet">{locationOf(item)}</div>
    {#if reply}
      <div class="quiet">Server name reported by MCP — {reply.hint}</div>
    {:else if item.hint && !blocked}
      <div class={possible ? "caution-text" : "quiet"}>{item.hint}</div>
    {/if}
    {#if !blocked && item.transport === "http" && unencrypted(item.url)}
      <div class="caution-text">{item.token ? "HTTP sends the token and data in clear text." : "HTTP sends data in clear text."}</div>
    {/if}
    {#if result}
      <div class={result.ok ? "quiet" : "danger"}>{result.message}</div>
    {:else if item.added}
      <div class="quiet">Already in Clak as “{item.added}”</div>
    {:else if item.problem}
      <div class="caution-text">{item.problem} Add it manually.</div>
    {:else if item.transport === "stdio" && item.env.length}
      <div class="quiet">Variables: {item.env.join(", ")}</div>
    {:else if item.transport === "http" && item.token}
      <div class="quiet">Includes a bearer token</div>
    {/if}
    {#if possible && !blocked}<button class="link" disabled={busy} onclick={setup}>Set up command…</button>{/if}
  </div>
</svelte:element>
