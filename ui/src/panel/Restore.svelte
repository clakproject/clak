<!-- Only the header, the checked plan and the outcome come to the panel. The app keeps
     the opened backup until Restore or Cancel. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import type { BackupHeader, BackupOutcome, BackupPlan } from "../lib/app-data.ts";
  import { invoke } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import Icon from "../lib/components/Icon.svelte";
  import LinkButton from "../lib/components/LinkButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import { afterLocate, canTick, from } from "./backup.ts";

  let { file, close }: { file: { path: string; header: BackupHeader }; close: () => void } = $props();

  const groups = [["app", "Allowed applications"], ["connector", "MCP servers"], ["api", "APIs"]] as const;
  let password = $state<HTMLInputElement>();
  let plan = $state.raw<BackupPlan>();
  let chosen = $state(new SvelteSet<string>());
  let results = $state.raw<BackupOutcome[]>();
  let busy = $state(false);
  let error = $state("");

  onMount(() => {
    setTimeout(() => password?.focus(), 0);
  });

  async function open() {
    if (busy || !password) return;
    busy = true;
    error = "";
    try {
      plan = await invoke("backup_restore_open", { path: file.path, password: password.value });
      password.value = "";
      chosen = new SvelteSet(plan.items.filter((i) => i.chosen).map((i) => i.id));
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function locate(id: string) {
    error = "";
    try {
      const updated = await invoke("backup_restore_locate", { id });
      if (updated) {
        chosen = new SvelteSet(afterLocate(chosen, updated.items, id));
        plan = updated;
      }
    } catch (e) {
      error = String(e);
    }
  }

  async function apply() {
    if (busy) return;
    busy = true;
    error = "";
    try {
      results = await invoke("backup_restore_apply", { ids: [...chosen] });
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    void invoke("backup_restore_cancel").catch(() => {});
    close();
  }
</script>

<div class={["card", plan ? "import-card" : "inline-editor"]}>
  <div class="editor-title"><strong>Restore a backup</strong><div class="quiet">{from(file.header)}</div></div>
  {#if results}
    {#if results.length}
      {#each groups as [kind, title] (kind)}
        {@const done = results.filter((r) => r.kind === kind)}
        {#if done.length}
          <div class="import-source">
            <div class="section"><h2>{title}</h2></div>
            {#each done as result (result.id)}
              <div class="import-row result-row" data-id={`restored:${result.id}`}>
                <Icon name={result.ok ? "ok" : "err"} class={result.ok ? "done" : "failed"} />
                <div class="lines">
                  <div class="ed-title"><strong>{result.name || "(no name)"}</strong></div>
                  <div class={result.ok ? "quiet" : "danger"}>{result.message}</div>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    {:else}
      <div class="quiet">Nothing was restored.</div>
    {/if}
    <div class="buttons"><button class="accent" onclick={close}>Done</button></div>
  {:else}
    {#if plan}
      {#if plan.foreign}
        <Notice tone="warn">This backup comes from another system: each path of that computer was checked here.</Notice>
      {/if}
      <div class="quiet hint">Nothing here is removed or replaced. An application is restored only if its program is the same one at the same place; a server whose program isn't here comes back turned off.{plan.counts?.commands
        ? " The commands you approved come back with the applications, servers and APIs restored, each as it was approved." : ""}</div>
      {#each groups as [kind, title] (kind)}
        {@const items = plan.items.filter((i) => i.kind === kind)}
        {#if items.length}
          <div class="import-source">
            <div class="section"><h2>{title}</h2></div>
            {#each items as item (item.id)}
              {@const enabled = canTick(item)}
              {@const tone = item.state === "blocked" ? "danger" : item.state === "warn" ? "caution-text" : "quiet"}
              <label class="pick import-row" data-id={`restore:${item.id}`}>
                <input type="checkbox" aria-label={item.name} disabled={!enabled || busy} checked={enabled && chosen.has(item.id)}
                  onchange={(e) => e.currentTarget.checked ? chosen.add(item.id) : chosen.delete(item.id)}>
                <div class="lines">
                  <div class="ed-title"><strong>{item.name || "(no name)"}</strong></div>
                  {#if item.detail}<div class="mono quiet ellipsis" title={item.detail}>{item.detail}</div>{/if}
                  {#if item.message}<div class={tone}>{item.message}</div>{/if}
                  {#if item.locate}
                    <LinkButton text={item.state === "blocked" ? "Point to where it is…" : "Point elsewhere…"}
                      onclick={(e) => { e.preventDefault(); void locate(item.id); }} />
                  {/if}
                </div>
              </label>
            {/each}
          </div>
        {/if}
      {/each}
    {:else}
      <div class="field"><span>File</span><span class="mono ellipsis" title={file.path}>{file.path}</span></div>
      <label class="field">
        <span>Password</span>
        <input type="password" aria-label="Password of the backup" autocomplete="current-password" spellcheck="false"
          bind:this={password} onkeydown={(e) => { if (e.key === "Enter") void open(); }}>
      </label>
    {/if}
    {#if error}<Notice tone="err">{error}</Notice>{/if}
    <div class="buttons">
      <button onclick={cancel} disabled={busy}>Cancel</button>
      {#if plan}
        {@const disabled = !chosen.size || busy}
        <button class="accent" {disabled} {@attach choice({ is: [file.path, plan.items], works: !disabled })}
          onclick={apply}>{busy ? "Restoring…" : chosen.size ? `Restore ${chosen.size}` : "Restore"}</button>
      {:else}
        <button class="accent" disabled={busy} onclick={open}>{busy ? "Opening…" : "Open"}</button>
      {/if}
    </div>
  {/if}
</div>
