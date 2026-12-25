<script lang="ts">
  import { invoke } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import Badge from "../lib/components/Badge.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import Switch from "../lib/components/Switch.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import Tile from "../lib/components/Tile.svelte";
  import * as D from "../lib/describe.ts";
  import type { Api, Connector, Resource } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { cliFrom } from "../lib/names.ts";
  import { clock } from "./clock.svelte.ts";
  import type { MenuItem } from "./Menu.svelte";
  import MoreButton from "./MoreButton.svelte";
  import ProgramCard from "./ProgramCard.svelte";
  import { serviceVersion } from "./programs.ts";
  import type { Show } from "./routes.ts";

  let { item, connected, show }: { item: Api | Connector; connected: Resource[]; show: Show } = $props();

  const server = $derived("transport" in item ? item : undefined);
  const api = $derived("base_url" in item ? item : undefined);
  const icon = $derived(api ? "api" : "mcp");
  const cache = $derived(`${icon}:${item.id}`);
  const version = $derived(serviceVersion(item));
  // The switch shows the user's choice before the hub answers. A second press is
  // already for the opposite action.
  let enabled = $derived(item.enabled);
  const oauth = $derived(item.auth === "oauth" || item.auth === "oauth-app");
  const signIn = $derived(item.enabled && item.state === "sign-in required");
  const stdio = $derived(server?.transport === "stdio");
  const empty = $derived(server?.state === "active" && server.tools === 0);
  const retry = $derived(item.enabled && stdio && (item.state === "unreachable" || empty));
  const problem = $derived(item.enabled && item.state !== "active" && server?.error);
  const clear = $derived(api ? api.auth !== "none" && D.unencrypted(api.base_url) : D.unencrypted(server!.url));
  const tone = $derived(server ? D.connectorKind(server) : !item.enabled ? "" : signIn ? "err" : "ok");
  const word = $derived(!item.enabled ? "Off" : stdio && item.state === "unreachable" ? "Waiting to retry"
    : item.state.replace(/^./, (c) => c.toUpperCase()));

  function open(id: string, signIn: boolean) {
    return invoke(api ? "api_open" : "connector_open", { id, signIn }).catch(() => {});
  }

  async function enable(service: Api | Connector, on: boolean) {
    const rest = "base_url" in service;
    // The menu can outlive the card. Only turn on the service it was opened for.
    if (on) {
      const current = (rest ? hub.state.apis : hub.state.connectors).find((s) => s.id === service.id);
      if (hub.readonly || !current || serviceVersion(current) !== serviceVersion(service)) return;
    }
    await invoke(rest ? "api_enable" : "connector_enable", { id: service.id, on });
  }

  async function toggle(on: boolean) {
    enabled = on;
    try {
      await enable(item, on);
    } catch {
      enabled = item.enabled;
    }
  }

  function items(): MenuItem[] {
    const service = item;
    const { id, enabled } = service;
    const actions: MenuItem[] = [{ label: "Edit…", run: () => open(id, false) }];
    if (api && oauth) actions.push({ label: "Sign in…", run: () => open(id, true) });
    actions.push({ label: enabled ? "Turn off" : "Turn on", run: () => enable(service, !enabled).catch(() => {}) },
      "-", { label: "Remove", danger: true, run: () => invoke(api ? "api_remove" : "connector_remove", { id }).catch(() => {}) });
    return actions;
  }
</script>

{#snippet actions()}
  <Switch checked={enabled} label="Enabled" title="Off: hidden from agents, stays saved"
    {@attach choice({ is: enabled ? ["off", item.id] : ["on", item.id, version], settle: enabled ? 0 : undefined })}
    onchange={toggle} />
  <MoreButton {items} {version} />
{/snippet}

{#snippet bars()}
  {#if server && retry}
    <Notice tone="info">
      <div>{empty ? "No commands yet. Open the local app if needed. Clak checks again automatically."
        : "Clak will retry automatically. Open the local app if the server needs it."}{#if server.error}<div class="quiet selectable">{server.error}</div>{/if}</div>
      {#snippet action()}
        {#if !hub.readonly}
          <button onclick={() => invoke("connector_retry", { id: item.id }).catch(() => {})}>{empty ? "Refresh now" : "Retry now"}</button>
        {/if}
      {/snippet}
    </Notice>
  {:else if problem || (api && signIn)}
    <Notice tone={tone === "err" ? "err" : "warn"}>
      {problem || "The service no longer accepts the sign-in"}
      {#snippet action()}
        {#if !hub.readonly && (signIn || item.state === "token rejected")}
          <button onclick={() => open(item.id, signIn)}>{signIn ? "Sign in…" : "Edit…"}</button>
        {/if}
      {/snippet}
    </Notice>
  {/if}
  {#if clear}
    <Notice tone="warn" title={`The ${api ? "key" : "token"} and all data travel in clear text`}>Unencrypted (http)</Notice>
  {/if}
{/snippet}

<ProgramCard id={item.id} {cache} name={item.name} command={item.cli || item.command || cliFrom(item.name)}
  where={api ? api.base_url : stdio ? server?.launch ?? "" : server!.url} {connected}
  status={api ? D.apiState(api) : D.connectorState(server!, clock.programs)} {tone} off={!item.enabled} {show}
  actions={hub.readonly ? undefined : actions} bars={retry || problem || (api && signIn) || clear ? bars : undefined}>
  {#snippet tile()}<Tile {icon} size={36} source={cache} />{/snippet}
  {#snippet badge()}{#if tone !== "ok" && word}<Badge text={word} tone={tone || "off"} />{/if}{/snippet}
  {#snippet tags()}
    <Tag text={api ? "API" : "MCP"} />{#if oauth}<Tag text="OAuth" />{/if}{#if stdio}<Tag text="stdio" title="A program on this computer, started by Clak" />{/if}
  {/snippet}
</ProgramCard>
