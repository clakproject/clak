<script lang="ts">
  import { tick } from "svelte";
  import { invoke, type Commands } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import Notice from "../lib/components/Notice.svelte";
  import Setting from "../lib/components/Setting.svelte";
  import { bypass, sessionTitle } from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { when } from "./settings-time.ts";

  let draft = $state<{ session: string; mode: "hour" | "until_quit" }>();
  let error = $state("");
  let busy = $state(false);
  let card: HTMLDivElement;
  const active = $derived(bypass(hub.state, clock.settings));
  const readonly = $derived(hub.readonly || !hub.state.broker);
  const only = "Only the process that runs the hub can change this.";
  const detail = $derived(active
    ? [active.until == null ? active.left : `Until ${when(active.until)} · ${active.left}`, readonly && only].filter(Boolean).join(". ")
    : readonly ? only : "Requests are approved without asking you, commands included. It ends by itself, after an hour or when Clak quits.");

  // The chosen agent is gone: never substitute another agent or everyone.
  $effect.pre(() => {
    if (active || readonly) draft = undefined;
    else if (draft?.session && !hub.state.sessions.some((s) => s.id === draft?.session)) {
      draft = undefined;
      error = "This agent is no longer connected.";
    }
  });

  function focus() {
    card.querySelector<HTMLElement>("select, button")?.focus();
  }

  async function edit(open: boolean) {
    draft = open ? { session: "", mode: "hour" } : undefined;
    error = "";
    await tick();
    focus();
  }

  async function setBypass(args: Parameters<Commands["bypass_set"]>[0]) {
    error = "";
    busy = true;
    try {
      await invoke("bypass_set", args);
      draft = undefined;
    } catch (e) {
      error = String(e);
    }
    busy = false;
    await tick();
    if (document.activeElement === document.body) focus();
  }
</script>

{#snippet button()}
  <button disabled={!!active && busy} onclick={() => active ? setBypass({ mode: "off" }) : edit(true)}>{active ? "Turn off" : "Turn on…"}</button>
{/snippet}

<div class="card permissions" data-id="permissions" bind:this={card}>
  <Setting icon="shield" text={active ? `Permissions bypassed for ${active.who}` : "Bypass permissions"} {detail}
    children={readonly || draft ? undefined : button} />
  {#if draft}
    {@const form = draft}
    <!-- Let the native selects start disabled for the correct text color in forced colors. -->
    {#key busy}
      <div class="bypass-form">
        <label class="field">
          <span>Who</span>
          <select disabled={busy} bind:value={draft.session}>
            <option value="">All agents</option>
            {#each hub.state.sessions as session (session.id)}<option value={session.id}>{sessionTitle(session)}</option>{/each}
          </select>
        </label>
        <label class="field">
          <span>How long</span>
          <select disabled={busy} bind:value={draft.mode}>
            <option value="hour">One hour</option>
            <option value="until_quit">Until Clak quits</option>
          </select>
        </label>
      </div>
    {/key}
    <Notice tone="warn">
      {(form.session ? "Only do this if you trust this agent. Clak's settings still ask you."
        : "Only do this if you trust every local agent and program. Agents can add and run programs.") + " What was changed stays changed after the bypass ends."}
      {#snippet action()}
        <div class="actions">
          <button disabled={busy} onclick={() => edit(false)}>Cancel</button>
          <button class="danger" disabled={busy} {@attach choice({ is: hub.state.sessions.map((s) => s.id), works: !busy })}
            onclick={() => setBypass({ mode: form.mode, sessionId: form.session || null })}>Turn on bypass</button>
        </div>
      {/snippet}
    </Notice>
  {/if}
  {#if active}
    <Notice tone="warn">Blocks and disabled commands still apply. Forms and sign-ins still need you.{active.all ? "" : " Programs that connect and Clak's settings still ask you."}</Notice>
  {/if}
  {#if error}<Notice tone="err">{error}</Notice>{/if}
</div>
