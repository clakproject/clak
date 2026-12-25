<script lang="ts">
  import type { SettingsStatus } from "../lib/app-data.ts";
  import { invoke } from "../lib/backend.ts";
  import Logo from "../lib/components/Logo.svelte";
  import Meter from "../lib/components/Meter.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import Setting from "../lib/components/Setting.svelte";
  import Switch from "../lib/components/Switch.svelte";
  import { settings } from "./settings.svelte.ts";
  import { when } from "./settings-time.ts";

  let { data }: { data: SettingsStatus } = $props();

  let checkError = $state("");
  const update = $derived(data.update);
  const error = $derived(update.checking ? null : checkError || update.error);
  const line = $derived(update.checking ? "Checking for updates…"
    : update.newer && update.checked ? `Checked ${when(update.checked)}`
    : error ? "Couldn't check for updates"
    : update.checked ? `Up to date · checked ${when(update.checked)}` : null);
  const progress = $derived(settings.progress);

  async function check() {
    checkError = "";
    update.checking = true;
    try {
      // A settings refresh can replace the whole object while the check is in flight.
      const checked = await invoke("update_check_now");
      if (settings.data) settings.data.update = checked;
    } catch (e) {
      checkError = String(e);
      if (settings.data) settings.data.update.checking = false;
    }
  }

  async function download() {
    try {
      await invoke("update_open");
    } catch (e) {
      settings.message = String(e);
    }
  }

  async function install() {
    settings.progress = { version: update.newer!.version, downloaded: 0, total: null };
    // It returns only if the user said no or on an error. Otherwise Clak starts again.
    try {
      await invoke("update_install");
      if (settings.progress && !("error" in settings.progress)) settings.progress = null;
    } catch (e) {
      settings.progress = { error: String(e) };
    }
  }
</script>

<div class="card about-card">
  <div class="about">
    <Logo />
    <div class="lines">
      <strong>Clak {data.version}</strong>
      {#if line}<div class={["quiet", { danger: error }]}>{line}</div>{/if}
    </div>
    <div class="actions">
      {#if update.checking}<span class="spinner" aria-label="Checking"></span>{/if}
      <button onclick={check} disabled={update.checking}>Check now</button>
    </div>
  </div>
  {#if progress}
    {#if "error" in progress}
      <Notice tone="warn">Couldn't install the update: {progress.error}{#snippet action()}<button onclick={download}>Download</button>{/snippet}</Notice>
    {:else if "installing" in progress}
      <Notice tone="info">Installing Clak {progress.version}…</Notice>
    {:else}
      {@const percent = progress.total ? Math.round((100 * progress.downloaded) / progress.total) : null}
      <Notice tone="info">
        <div>Downloading Clak {progress.version}{percent === null ? "…" : `… ${percent}%`}<Meter percent={percent ?? 0} /></div>
      </Notice>
    {/if}
  {:else if update.newer}
    <Notice tone="info">
      Clak {update.newer.version} is available
      {#snippet action()}
        <div class="actions">
          <button onclick={download}>Download</button>
          <button class="accent" onclick={install}>Install and restart</button>
        </div>
      {/snippet}
    </Notice>
  {:else if error}
    <Notice tone="warn">{error}</Notice>
  {/if}
</div>
<div class="card group settings">
  <Setting icon="refresh" text="Check for updates automatically" detail="Every hour">
    <Switch checked={data.update_check} label="Check for updates automatically" onchange={(value) => settings.set("update_check", value)} />
  </Setting>
  {#if data.update_check}
    <Setting icon="refresh" text="Install updates automatically" detail="When no agent is connected">
      <Switch checked={data.auto_update} label="Install updates automatically" onchange={(value) => settings.set("auto_update", value)} />
    </Setting>
  {/if}
</div>
