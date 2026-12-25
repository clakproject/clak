<!-- A program's commands as Clak keeps them: opened, each can be approved, asked each time, turned
     off or on. An approval names the version on screen. -->
<script lang="ts">
  import EffectMark from "../lib/components/EffectMark.svelte";
  import type { CommandsReply, KeptCommand, ProgramCommands } from "../lib/hub-data.ts";
  import Approve from "./Approve.svelte";
  import Lines from "./Lines.svelte";

  let { program, open, off, onopen, onclose, decide }: {
    program: ProgramCommands;
    /// Its commands, while it is open.
    open: CommandsReply | undefined;
    /// They changed meanwhile: nothing to decide until they are read again.
    off: boolean;
    onopen: () => void;
    onclose: () => void;
    decide: (what: object) => void;
  } = $props();

  const STATUS = { approved: "approved", changed: "changed", new: "new", ask: "asks every time", off: "off" };

  const act = (what: object) => {
    if (!off) decide(what);
  };

  const commands = $derived(open?.commands ?? []);
  const offered = $derived(commands.filter((c) => !c.missing_since));
  const fresh = $derived(offered.filter((c) => c.status === "new" || c.status === "changed").map((c) => ({ name: c.name, digest: c.digest })));
</script>

{#snippet command(c: KeptCommand)}
  <div class="review">
    <p>{`${c.name} (${c.missing_since ? "no longer offered" : STATUS[c.status] || c.status})`}{#if c.effect}{" "}<EffectMark effect={c.effect} />{/if}{c.description ? ` — ${c.description}` : ""}</p>
    <Lines lines={c.changes} />
    {#if !c.missing_since}
      <div class="actions">
        {#if c.status !== "approved" && c.state !== "off"}
          <Approve
            text={c.status === "changed" ? "Approve the change" : "Approve"} version={c.digest} {off}
            onclick={() => decide({ action: "approve", name: c.name, digest: c.digest })} />
        {/if}
        {#if c.state !== "ask" && c.status !== "new"}
          <button aria-disabled={off || undefined} onclick={() => act({ action: "ask", name: c.name })}>{c.state === "off" ? "Turn on" : "Ask each time"}</button>
        {/if}
        {#if c.state !== "off"}<button class="deny" aria-disabled={off || undefined} onclick={() => act({ action: "off", name: c.name })}>Turn off</button>{/if}
      </div>
    {/if}
  </div>
{/snippet}

<div class="card">
  <p class="title">{`${program.label}: ${program.approved} approved`}{program.to_review ? ` · ${program.to_review} new or changed` : ""}</p>
  {#if open}
    {#each commands as c (c.name)}{@render command(c)}{/each}
    <div class="actions">
      {#if program.to_review}
        <Approve text="Approve the new and changed" version={JSON.stringify(fresh)} {off} onclick={() => decide({ action: "approve_all", commands: fresh })} />
      {/if}
      {#if program.approved}<button aria-disabled={off || undefined} onclick={() => act({ action: "reset" })}>Reset approvals</button>{/if}
      {#if commands.length > offered.length}<button aria-disabled={off || undefined} onclick={() => act({ action: "forget_missing" })}>Forget the ones no longer offered</button>{/if}
      <button onclick={onclose}>Close</button>
    </div>
  {:else}
    <div class="actions"><button onclick={onopen}>Commands</button></div>
  {/if}
</div>
