<script lang="ts">
  import type { BackupHeader } from "../lib/app-data.ts";
  import { invoke } from "../lib/backend.ts";
  import Notice from "../lib/components/Notice.svelte";
  import Setting from "../lib/components/Setting.svelte";
  import Switch from "../lib/components/Switch.svelte";
  import { hub } from "../lib/hub.svelte.ts";
  import { arrivals } from "../lib/motion.ts";
  import BackupForm from "./BackupForm.svelte";
  import Restore from "./Restore.svelte";
  import type { Change, Edit } from "./backup.ts";
  import { keepFocus } from "../lib/focus.ts";
  import { settings } from "./settings.svelte.ts";
  import { when } from "./settings-time.ts";

  let form = $state.raw<{ edit: Edit; folder: string }>();
  let restore = $state.raw<{ path: string; header: BackupHeader }>();
  let card: HTMLDivElement;
  let busy = $state(false);
  let backing = $state(false);

  const data = $derived(settings.backup);
  const ready = $derived(data?.password && data.folder);
  const last = $derived(data?.last);
  const counts = $derived([...new Set([3, 5, 10, 20, 50, data?.keep ?? 5])].sort((a, b) => a - b));

  function edit(what: Edit) {
    form = { edit: what, folder: data?.folder || "" };
  }

  function closeForm() {
    void keepFocus(card);
    form = undefined;
  }

  async function configure(change: Change) {
    busy = true;
    settings.backupError = "";
    try {
      settings.backup = await invoke("backup_configure", change);
    } finally {
      busy = false;
    }
  }

  async function toggle(on: boolean) {
    if (on && !ready) return edit("on");
    try {
      await configure({ enabled: on });
    } catch (e) {
      settings.backupError = String(e);
      throw e;
    }
  }

  async function backUpNow() {
    backing = true;
    settings.backupError = "";
    try {
      settings.backup = await invoke("backup_now");
    } catch (e) {
      settings.backupError = String(e);
    } finally {
      backing = false;
    }
  }

  async function pick() {
    try {
      const file = await invoke("backup_restore_pick");
      if (!file) return;
      settings.backupError = "";
      restore = file;
    } catch (e) {
      settings.backupError = String(e);
    }
  }
</script>

<div class="backup" bind:this={card} {@attach arrivals}>
  {#if data}
    {#if form}
      {#key form.edit}
        <BackupForm {form} {busy} {configure} close={closeForm} />
      {/key}
    {/if}
    {#if restore}<Restore file={restore} close={() => restore = undefined} />{/if}
    <div class="card group settings">
      <Setting icon="sync" text="Back up automatically" detail={data.enabled
        ? "After every change: servers, APIs and permissions, with their tokens"
        : "Servers, APIs and permissions, with their tokens, locked with a password of yours"}>
        <!-- Reopening the same form resets the switch to the saved setting, keeping the draft. -->
        {#key busy || form}
          <Switch checked={data.enabled} label="Back up automatically" onchange={toggle} disabled={busy} />
        {/key}
      </Setting>
      {#if ready}
        <Setting icon="folder" text="Folder" detail={data.folder} mono>
          <button onclick={() => edit("folder")} disabled={busy}>Change…</button>
        </Setting>
        <Setting icon="history" text="Backups kept" detail="The older ones are removed from the folder">
          <select aria-label="Backups kept" disabled={busy} value={String(data.keep)}
            onchange={(e) => configure({ keep: Number(e.currentTarget.value) }).catch((e) => settings.backupError = String(e))}>
            {#key busy}
              {#each counts as n (n)}<option value={String(n)}>The last {n}</option>{/each}
            {/key}
          </select>
        </Setting>
        <Setting icon="lock" text="Password" detail="Asked when you restore. Clak doesn't keep it">
          <button onclick={() => edit("password")} disabled={busy}>Change…</button>
        </Setting>
        <Setting icon="upload" text="Last backup" tone={last?.error ? "danger" : "quiet"}
          detail={last ? last.error || when(last.at, true).replace(/^./, (c) => c.toUpperCase()) : "None yet"}>
          <button onclick={backUpNow} disabled={busy || backing}>{backing ? "Backing up…" : "Back up now"}</button>
        </Setting>
      {/if}
      <Setting icon="restore" text="Restore" detail="From a backup file, even from another computer: each item is checked here first">
        <button onclick={pick} disabled={!!restore || hub.state.offline}>Restore…</button>
      </Setting>
    </div>
    {#if settings.backupError}<Notice tone="err">{settings.backupError}</Notice>{/if}
  {/if}
</div>
