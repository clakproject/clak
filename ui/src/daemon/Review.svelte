<!-- A program's commands as Clak keeps them: opened, each can be approved, asked each time, turned
     off or on. An approval names the version on screen. -->
<script lang="ts">
  import EffectMark from "../lib/components/EffectMark.svelte";
  import type { CommandsReply, KeptCommand, ProgramCommands } from "../lib/hub-data.ts";
  import Lines from "./Lines.svelte";

  let { program, open, onopen, onclose, decide }: {
    program: ProgramCommands;
    /// Its commands, while it is open.
    open: CommandsReply | undefined;
    onopen: () => void;
    onclose: () => void;
    decide: (what: object) => void;
  } = $props();

  const STATUS = { approved: "approved", changed: "changed", new: "new", ask: "asks every time", off: "off" };

  const commands = $derived(open?.commands ?? []);
  const offered = $derived(commands.filter((c) => !c.missing_since));
  const fresh = $derived(offered.filter((c) => c.status === "new" || c.status === "changed").map((c) => ({ name: c.name, digest: c.digest })));
</script>

{#snippet button(text: string, what: object, kind?: string)}<button class={kind} onclick={() => decide(what)}>{text}</button>{/snippet}

{#snippet command(c: KeptCommand)}
  <div class="review">
    <p>{`${c.name} (${c.missing_since ? "no longer offered" : STATUS[c.status] || c.status})`}{#if c.effect}{" "}<EffectMark effect={c.effect} />{/if}{c.description ? ` — ${c.description}` : ""}</p>
    <Lines lines={c.changes} />
    {#if !c.missing_since}
      <!-- With another definition they are other buttons: a press on the ones before doesn't reach them. -->
      {#key c.digest}<div class="actions">
        {#if c.status !== "approved" && c.state !== "off"}
          {@render button(c.status === "changed" ? "Approve the change" : "Approve", { action: "approve", name: c.name, digest: c.digest }, "accent")}
        {/if}
        {#if c.state === "off"}
          {@render button("Turn on", { action: "ask", name: c.name })}
        {:else}
          {#if c.state !== "ask" && c.status !== "new"}{@render button("Ask each time", { action: "ask", name: c.name })}{/if}
          {@render button("Turn off", { action: "off", name: c.name }, "deny")}
        {/if}
      </div>{/key}
    {/if}
  </div>
{/snippet}

<div class="card">
  <p class="title">{`${program.label}: ${program.approved} approved`}{program.to_review ? ` · ${program.to_review} new or changed` : ""}</p>
  {#if open}
    {#each commands as c (c.name)}{@render command(c)}{/each}
    <div class="actions">
      {#if program.to_review}
        {@render button("Approve the new and changed", { action: "approve_all", commands: fresh }, "accent")}
      {/if}
      {#if program.approved}{@render button("Reset approvals", { action: "reset" })}{/if}
      {#if commands.length > offered.length}{@render button("Forget the ones no longer offered", { action: "forget_missing" })}{/if}
      <button onclick={onclose}>Close</button>
    </div>
  {:else}
    <div class="actions"><button onclick={onopen}>Commands</button></div>
  {/if}
</div>
