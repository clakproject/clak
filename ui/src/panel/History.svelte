<script lang="ts">
  import { choice } from "../lib/choice.ts";
  import Crumbs from "../lib/components/Crumbs.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import Meter from "../lib/components/Meter.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Section from "../lib/components/Section.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import * as D from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { toneOf } from "./calls.ts";
  import { replyFor } from "./reply.svelte.ts";
  import type { Show, StatusView } from "./routes.ts";

  interface Props {
    id: string;
    home: () => void;
    go: (next: StatusView) => void;
    show: Show;
  }
  let { id, home, go, show }: Props = $props();

  const grant = $derived(hub.state.grants.find((g) => g.id === id));
  const resource = $derived(grant && D.resourceOf(hub.state, grant.resource_id));

  // Keep the names and the last answer on screen even after the permission ends.
  let title = $state("Permission");
  let agent = $state("");
  $effect(() => {
    if (resource) title = D.resourceTitle(resource);
    if (grant) agent = D.agentOf(hub.state, grant);
  });

  // Each visit needs a fresh answer, then one whenever a call starts or finishes.
  const answer = replyFor(() => hub.replies.history, (reply) => reply.grant_id === id, () => clock.status);
  const counts = $derived(grant && `${grant.calls}|${grant.finished}|${grant.errors}`);
  let asked: string | undefined;
  $effect(() => {
    if (!counts || asked === counts) return;
    asked = counts;
    hub.send({ type: "history", grant_id: id });
  });
  const data = $derived(answer());
  const calls = $derived(data?.calls ?? []);
  const limit = $derived(data?.limit ?? 0);
  const usage = $derived(data?.stats ?? []);
  const timed = $derived(usage.reduce((n, u) => n + u.calls, 0));
  const spent = $derived(usage.reduce((n, u) => n + u.seconds, 0));
  const failing = $derived(D.mostFailing(usage));
  let expanded = $state(false);
  $effect.pre(() => {
    void hub.state;
    void clock.status;
    void data;
    expanded = false;
  });
</script>

{#snippet stat(value: number | string, label: string, err = false)}
  <div class="stat"><div class={["value", { err }]}>{value}</div><div class="quiet">{label}</div></div>
{/snippet}

{#snippet bars(list: D.Usage[], errors: boolean)}
  {@const top = Math.max(1, ...list.map((u) => u.calls))}
  {#each list as u (u.tool)}
    <div class={["usage", { failing: errors }]}>
      <div class="line"><span class="mono strong ellipsis">{u.tool}</span><span class="quiet">{errors ? D.failureLine(u) : D.usageLine(u)}</span></div>
      <Meter percent={Math.max(2, Math.round((errors ? D.errorRate(u) : u.calls / top) * 100))} />
    </div>
  {/each}
{/snippet}

<Crumbs trail={[{ text: "Status", go: home }]} last={title} />
<div class="card hero">
  <ProgramTile state={hub.state} {resource} size={48} />
  <div class="lines">
    <div>Used by <strong>{agent}</strong></div>
    <div class="quiet">{grant ? D.grantDetail(grant, clock.status) : ""}</div>
  </div>
  <div class="actions">
    {#if resource}
      <button title="Where it comes from, and its commands" onclick={() => show(`programs:program:${resource!.id}`)}>Open program</button>
    {/if}
    {#if grant}
      <button class="danger" title="Ends this permission" {@attach choice({ is: ["revoke", id], settle: 0 })}
        onclick={() => hub.send({ type: "revoke", grant_id: id })}>Revoke</button>
    {/if}
  </div>
</div>
{#if grant}
  <div class="card stats">
    {@render stat(grant.calls, grant.calls === 1 ? "call" : "calls")}
    {@render stat(grant.errors, grant.errors === 1 ? "error" : "errors", grant.errors > 0)}
    {@render stat(timed ? D.duration(spent / timed) : "–", "on average")}
  </div>
  {#if !data || !calls.length}<div class="quiet status">{data ? "No calls yet" : "Loading…"}</div>{/if}
{:else}
  <Notice tone="info">Permission ended</Notice>
{/if}
{#if timed}
  <div class="columns">
    <div>
      <Section text="Most used" />
      <div class="card">{@render bars(D.mostUsed(usage), false)}</div>
    </div>
    <div>
      <Section text="Most errors" />
      <div class="card">
        {#if failing.length}
          {@render bars(failing, true)}
        {:else}
          <div class="no-errors"><Icon name="ok" /><span>No errors</span></div>
        {/if}
      </div>
    </div>
  </div>
{/if}
{#if calls.length}
  <Section text="Calls" count={calls.length} />
  <div class="card group">
    <table class="calls">
      <thead><tr><th></th><th>When</th><th>Command</th><th class="right">Time</th><th>Outcome</th><th></th></tr></thead>
      <tbody>
        {#each calls as c (c.id)}
          {@const kind = toneOf(c.outcome)}
          {@const open = () => go({ page: "call", id, call: c.id })}
          <tr class:click={c.detail} tabindex={c.detail ? 0 : undefined} title={c.detail ? "What was sent and what came back" : undefined}
            onclick={c.detail ? open : undefined} onkeydown={c.detail ? (e) => (e.key === "Enter" || e.key === " ") && open() : undefined}>
            <td class={["tone", kind]}><Icon name={kind === "warn" ? "minus" : kind} /></td>
            <td class="quiet-text">{D.when(c.at, clock.status)}</td>
            <td class="mono">{c.tool}</td>
            <td class="quiet-text right">{D.duration(c.seconds)}</td>
            <td class={D.failed(c.outcome) ? "danger" : "quiet-text"}>{D.outcome(c.outcome)}</td>
            <td class="chevron">{#if c.detail}<Icon name="chevron" />{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
{#if limit > 0 && calls.length >= limit}<div class="quiet">Last {limit} · counts cover all</div>{/if}
{#if grant?.tools.length}
  <details class="expander" bind:open={expanded}>
    <summary>Commands allowed for the session ({grant.tools.length})</summary>
    <div class="tags">{#each grant.tools as tool (tool)}<Tag text={tool} mono />{/each}</div>
  </details>
{/if}
