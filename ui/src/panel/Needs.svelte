<script lang="ts">
  import type { Snippet } from "svelte";
  import { invoke } from "../lib/backend.ts";
  import Icon from "../lib/components/Icon.svelte";
  import * as D from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { plural } from "../lib/names.ts";
  import type { Show } from "./routes.ts";

  let { show }: { show: Show } = $props();

  const pending = $derived(hub.state.pending);
  const attention = $derived(D.attention(hub.state));
  const review = $derived(hub.state.commands.filter((p) => p.to_review > 0));
  const bypass = $derived(D.bypass(hub.state, clock.status));
  const edit = (n: D.Attention) => invoke(n.kind === "mcp" ? "connector_open" : "api_open", { id: n.id, signIn: n.signIn }).catch(() => {});
</script>

{#snippet need(tone: "accent" | "err" | "warn", id: string, title: string, detail: string, action?: Snippet)}
  <div class="need" data-id={`need:${id}`}>
    <Icon name={tone === "accent" ? "info" : tone} class={tone} />
    <div class="lines"><strong>{title}</strong><div class="quiet">{detail}</div></div>
    {@render action?.()}
  </div>
{/snippet}

{#if pending.length || attention.length || hub.state.commands_error || review.length || bypass}
  <div class="card group needs" role="status" aria-label="Needs you">
    {#each pending as p (p.id)}
      {#snippet answer()}
        {#if !hub.readonly}
          <button class="small" title="Brings the permission window to the front" onclick={() => invoke("consent_front")}>Answer</button>
        {/if}
      {/snippet}
      {@render need("accent", p.id, p.title, hub.readonly ? "Answer in the Clak permission window" : "Waiting for your answer", answer)}
    {/each}
    {#each attention as n (`${n.kind}:${n.id}`)}
      {#snippet repair()}
        {#if !hub.readonly}<button class="small" onclick={() => edit(n)}>{n.signIn ? "Sign in…" : "Edit…"}</button>{/if}
      {/snippet}
      {@render need("err", n.id, n.name, n.problem.replace(/^./, (c) => c.toUpperCase()), repair)}
    {/each}
    {#if hub.state.commands_error}
      {@render need("err", "commands-error", "What you decide about commands can't be saved",
        `It would be lost when Clak starts again: ${hub.state.commands_error}`)}
    {/if}
    {#each review as program (program.key)}
      {#snippet open()}
        <button class="small" onclick={() => show(`programs:commands:${program.key}`)}>Review</button>
      {/snippet}
      {@render need("warn", `review:${program.key}`, program.label,
        `${plural(program.to_review, "command", "commands")} new or changed: agents ask you each time`, open)}
    {/each}
    {#if bypass}
      {#snippet off()}
        {#if !hub.readonly}
          <button class="small" onclick={() => invoke("bypass_set", { mode: "off" }).catch(() => {})}>Turn off</button>
        {/if}
      {/snippet}
      {@render need("warn", "bypass", `Permissions are bypassed for ${bypass.who}`,
        `${bypass.left}. ${bypass.all ? "Agents and programs connect, enabled commands run and settings change without a question." : "Its enabled commands run without a question. Clak's settings still ask."}`, off)}
    {/if}
  </div>
{/if}
