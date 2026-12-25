<script lang="ts">
  import type { SettingsStatus } from "../lib/app-data.ts";
  import Icon from "../lib/components/Icon.svelte";
  import LinkButton from "../lib/components/LinkButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import Section from "../lib/components/Section.svelte";
  import Setting from "../lib/components/Setting.svelte";
  import Switch from "../lib/components/Switch.svelte";
  import { hub } from "../lib/hub.svelte.ts";
  import { mac } from "../lib/platform.ts";
  import Permissions from "./Permissions.svelte";
  import { settings } from "./settings.svelte.ts";

  let { data }: { data: SettingsStatus } = $props();

  const broker = $derived(!hub.state.offline && hub.state.broker);
  const startup = $derived(data.autostart);
  const disabled = $derived(startup.state === "disabled");
  const on = $derived(startup.state === "on" || (mac && disabled));
  const line = $derived.by(() => {
    if (disabled) return mac ? "Waiting for approval" : "Disabled in Task Manager › Startup apps";
    if (startup.state === "elsewhere") return `Another copy starts instead: ${startup.registered}`;
    if (mac) return startup.installed ? "In the menu bar, without the panel" : "In the menu bar, without the panel · this copy, not the one in /Applications";
    return startup.installed ? "In the tray, without the panel" : "In the tray, without the panel · this copy, not the installed one";
  });
</script>

<Section text="Permissions" />
<Permissions />
<Section text="Startup" />
<div class="card">
  <Setting icon="power" text={mac ? "Open Clak when you log in" : "Open Clak when you sign in to Windows"} detail={line}>
    <Switch checked={on} label={mac ? "Open Clak when you log in" : "Open at sign-in"} onchange={(value) => settings.set("autostart", value)} />
    {#snippet below()}
      {#if !mac && disabled}<LinkButton text="Open Startup apps" onclick={() => settings.open("startup")} />{/if}
      {#if !mac && settings.message}<div class="quiet danger">{settings.message}</div>{/if}
    {/snippet}
  </Setting>
  {#if mac && disabled}
    <Notice tone="warn">Needs approval in Login Items{#snippet action()}<button onclick={() => settings.open("startup")}>Open Login Items</button>{/snippet}</Notice>
  {:else if mac && settings.message}
    <Notice tone="warn">{settings.message}</Notice>
  {/if}
</div>
<Section text="Alerts" />
<div class="card group settings">
  <Setting icon="bell" text="Notifications" detail="Show program connections and changes to agent access.">
    <Switch checked={data.notifications} label="Notifications" onchange={(value) => settings.set("notifications", value)} />
  </Setting>
  <Setting icon="speaker" text="Sound for consent windows">
    <Switch checked={data.consent_sound} label="Sound for consent windows" onchange={(value) => settings.set("consent_sound", value)} />
  </Setting>
  <Setting icon="speaker" text="Sound when an agent connects">
    <Switch checked={data.connection_sound} label="Sound when an agent connects" onchange={(value) => settings.set("connection_sound", value)} />
  </Setting>
  {#if !mac}
    <div class="setting">
      <Icon name="options" class="lead" />
      <LinkButton text="Windows notification settings" title="If Windows notifications are off, tray alerts don't show" onclick={() => settings.open("notifications")} />
    </div>
  {/if}
</div>
<Section text="Hub" />
<div class="card group settings">
  <Setting icon="folder" text="Folder" detail={data.home} mono title="CLAK_HOME moves it, for testing">
    <button onclick={() => settings.open("home")}>{mac ? "Show in Finder" : "Show in File Explorer"}</button>
  </Setting>
  {#if broker}
    <Setting icon="program" text="Programs connect at" detail={`ws://127.0.0.1:${broker.ws_port}`} mono />
    <Setting icon="agents" text="Agents connect at" detail={broker.control ?? "?"} mono />
  {/if}
  <Setting icon="api" text="Server icons" detail="Load website icons for your MCP servers and APIs.">
    <Switch checked={data.server_icons} label="Server icons" onchange={(value) => settings.set("server_icons", value)} />
  </Setting>
</div>
