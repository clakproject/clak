<script lang="ts">
  import { untrack } from "svelte";
  import { invoke } from "../lib/backend.ts";
  import LinkButton from "../lib/components/LinkButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import { changeFor, type Change, type Edit } from "./backup.ts";

  interface Props {
    form: { edit: Edit; folder: string };
    busy: boolean;
    configure: (change: Change) => Promise<void>;
    close: () => void;
  }
  let { form, busy, configure, close }: Props = $props();

  const titles = { on: "Automatic backup", folder: "Where the backups go", password: "A new password" };
  const edit = $derived(form.edit);
  let folder = $state(untrack(() => form.folder));
  let error = $state("");
  let password = $state<HTMLInputElement>();
  let again = $state<HTMLInputElement>();

  // Opening the same form again focuses the password without replacing the fields.
  $effect(() => {
    if (form.edit !== "folder") setTimeout(() => password?.focus(), 0);
  });

  async function choose() {
    const chosen = await invoke("backup_choose_folder").catch(() => null);
    if (chosen) {
      folder = chosen;
      error = "";
    }
  }

  async function save() {
    if (busy) return;
    const change = changeFor(edit, folder, password?.value ?? "", again?.value ?? "");
    if (typeof change === "string") {
      error = change;
      return;
    }
    error = "";
    try {
      await configure(change);
      close();
    } catch (e) {
      error = String(e);
    }
  }
</script>

<div class="card inline-editor">
  <div class="editor-title"><strong>{titles[edit]}</strong></div>
  {#if edit !== "password"}
    <div class="field">
      <span>Folder</span>
      <div class="folder-line">
        {#if folder}<span class="mono ellipsis" title={folder}>{folder}</span>{:else}<span class="quiet-text">None chosen</span>{/if}
        <LinkButton text="Choose…" onclick={choose} />
      </div>
    </div>
  {/if}
  {#if edit !== "folder"}
    <label class="field"><span>Password</span><input type="password" aria-label="Password" autocomplete="new-password" spellcheck="false" bind:this={password}></label>
    <label class="field">
      <span>Again</span>
      <input type="password" aria-label="Password again" autocomplete="new-password" spellcheck="false" bind:this={again}
        onkeydown={(e) => { if (e.key === "Enter") void save(); }}>
    </label>
    <div class="quiet hint">Asked when you restore a backup. Clak doesn't keep it: without it the backups can't be opened, by anyone.{edit === "password"
      ? " The backups already written keep the password they were written with." : ""}</div>
  {:else}
    <div class="quiet hint">A folder another computer or a cloud keeps a copy of is a good one: the backups are locked with your password.</div>
  {/if}
  {#if error}<Notice tone="err">{error}</Notice>{/if}
  <div class="buttons">
    <button onclick={close} disabled={busy}>Cancel</button>
    <button class="accent" onclick={save} disabled={busy}>{busy ? "Locking…" : edit === "on" ? "Turn on" : "Save"}</button>
  </div>
</div>
