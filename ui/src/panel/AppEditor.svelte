<script module lang="ts">
  export interface AppDraft {
    key: string;
    name: string;
    label: string;
    command: string;
    exe: string;
    was: string;
    error: string;
  }
</script>

<script lang="ts">
  import { invoke } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import LinkButton from "../lib/components/LinkButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import { cliFrom } from "../lib/names.ts";

  let { draft = $bindable(), close }: { draft: AppDraft; close: (editing: AppDraft) => void } = $props();

  const moved = $derived(draft.exe !== draft.was);

  async function choose() {
    const editing = draft;
    try {
      const exe = await invoke("app_choose", { exe: draft.exe });
      if (exe) {
        editing.exe = exe;
        editing.error = "";
      }
    } catch (e) {
      editing.error = String(e);
    }
  }

  async function save() {
    const editing = draft;
    try {
      await invoke("app_edit", { key: draft.key, label: draft.label, command: draft.command, exe: moved ? draft.exe : null });
      close(editing);
    } catch (e) {
      editing.error = String(e);
    }
  }
</script>

<div class="inline-editor app-editor" data-id={`edit:${draft.key}`}>
  <label class="field"><span>Name</span><input type="text" placeholder={draft.name} aria-label="Name" bind:value={draft.label} maxlength="64"></label>
  <label class="field">
    <span>Command</span>
    <div class="command-line">
      <span class="mono quiet">clak</span>
      <input type="text" class="mono" placeholder={cliFrom(draft.label.trim() || draft.name)} aria-label="Command"
        bind:value={draft.command} maxlength="24" spellcheck="false">
    </div>
  </label>
  <div class="field">
    <span>Location</span>
    <div class="folder-line">
      <span class="mono ellipsis selectable" title={draft.exe}>{draft.exe}</span>
      <LinkButton text="Choose…" onclick={choose} />
      {#if moved}<LinkButton text="Undo" onclick={() => draft.exe = draft.was} />{/if}
    </div>
  </div>
  <div class="quiet hint">{moved
    ? "Remembered by the file at the new location, its developer or, if unsigned, its content. Its copy at the old location will ask again."
    : "Agents see the name and use the application with the command; a second open instance gets -2. Empty: its own."}</div>
  {#if draft.error}<Notice tone="err">{draft.error}</Notice>{/if}
  <div class="buttons">
    <button onclick={() => close(draft)}>Cancel</button>
    <button class="accent" {@attach choice({ is: [draft.key, draft.exe] })} onclick={save}>Save</button>
  </div>
</div>
