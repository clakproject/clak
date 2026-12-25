<script lang="ts">
  import Icon from "../lib/components/Icon.svelte";
  import { bypass } from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import type { Show } from "./routes.ts";

  let { show }: { show: Show } = $props();

  const broker = $derived(!hub.state.offline && hub.state.broker);
  const active = $derived(broker && bypass(hub.state, hub.now));
  const title = $derived(active ? `Permissions bypassed for ${active.who} · ${active.left} · Open settings`
    : broker ? `Hub settings · PID ${broker.pid}` : "Hub settings");
</script>

<button class={["plain hub-footer", { bypass: active }]} {title} onclick={() => show("settings:general")}>
  {#if active}<Icon name="warn" />{:else}<span class={["dot", broker ? "ok" : "err"]}></span>{/if}
  <div class="lines">
    <strong>{active ? "Bypass on" : broker ? "Hub running" : "Hub not running"}</strong>
    {#if active}<span class="quiet ellipsis">{active.who.replace(/^./, (c) => c.toUpperCase())}</span>{/if}
    <span class="quiet ellipsis">{active ? active.left : broker ? (hub.mode === "local" ? "On this computer" : "In a separate process") : "Reopen to start it"}</span>
  </div>
</button>
