<script lang="ts">
  import { onMount } from "svelte";
  import { copy } from "../lib/clipboard.ts";
  import Crumbs from "../lib/components/Crumbs.svelte";
  import Empty from "../lib/components/Empty.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Notice from "../lib/components/Notice.svelte";
  import Section from "../lib/components/Section.svelte";
  import * as D from "../lib/describe.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { argument, contents, payload, toneOf } from "./calls.ts";
  import { replyFor } from "./reply.svelte.ts";
  import type { StatusView } from "./routes.ts";

  interface Props {
    id: string;
    call: string;
    home: () => void;
    go: (next: StatusView) => void;
  }
  let { id, call, home, go }: Props = $props();

  const grant = $derived(hub.state.grants.find((g) => g.id === id));
  const resource = $derived(grant && D.resourceOf(hub.state, grant.resource_id));
  const title = $derived(resource ? D.resourceTitle(resource) : "Permission");
  const history = () => go({ page: "history", id });

  const answer = replyFor(() => hub.replies.call, (reply) => reply.call_id === call, () => clock.status);
  onMount(() => hub.send({ type: "call", grant_id: id, call_id: call }));
  const data = $derived(answer());
</script>

{#snippet block(text: string, mono: boolean)}
  <div class={["payload", { mono }]}>
    <pre class="selectable">{text}</pre>
    <IconButton icon="copy" label="Copy" onclick={() => copy(text)} />
  </div>
{/snippet}

<Crumbs trail={[{ text: "Status", go: home }, { text: title, go: history }]} last={data?.found && data.tool || "Call"} mono />
{#if !data}
  <div class="quiet status">Loading…</div>
{:else if !data.found}
  <Notice tone="info">{data.remote
    ? "What was sent and received is shown only when the hub runs inside this app."
    : "This call is no longer in the history."}</Notice>
{:else}
  {@const kind = toneOf(data.outcome)}
  {@const failed = D.failed(data.outcome)}
  <div class="card hero call-hero">
    <Icon name={kind === "warn" ? "minus" : kind} class={`outcome tone ${kind}`} />
    <div class="lines">
      <div><strong class:danger={failed}>{D.outcome(data.outcome).replace(/^./, (c) => c.toUpperCase())}</strong><span class="quiet">{" · " + D.duration(data.seconds)}</span></div>
      <div class="quiet">{D.when(data.at, clock.status)} · {D.ago(data.at, clock.status)}{grant ? ` · by ${D.agentOf(hub.state, grant)}` : ""}</div>
    </div>
  </div>
  {#if !data.kept}
    <Notice tone="info">Only the latest calls keep what was sent and received.</Notice>
  {:else}
    {@const args = data.arguments && typeof data.arguments === "object" ? Object.entries(data.arguments) : []}
    <Section text="Sent by the agent" />
    {#if args.length}
      <div class="card group args">
        {#each args as [name, value] (name)}
          {@const arg = argument(value)}
          <div class="arg">
            <div class="mono arg-name">{name}</div>
            {#if arg.block}
              {@render block(arg.text, arg.mono)}
            {:else}
              <span class={["selectable value", { mono: arg.mono }]}>{arg.text}</span>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <Empty text="No arguments" />
    {/if}
    <Section text={failed ? "Error" : "Reply"} />
    <div class={["reply", { failed: data.result?.is_error }]}>
      {#each contents(data.result?.content) as item, i (i)}
        {@const part = payload(item)}
        {#if part.media}
          <div class="payload media quiet"><Icon name="program" />{part.text}</div>
        {:else}
          {@render block(part.text, part.mono)}
        {/if}
      {:else}
        <Empty text="Empty reply" />
      {/each}
    </div>
  {/if}
{/if}
