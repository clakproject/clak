<script lang="ts">
  import Empty from "../lib/components/Empty.svelte";
  import PageTitle from "../lib/components/PageTitle.svelte";
  import Section from "../lib/components/Section.svelte";
  import { ago } from "../lib/describe.ts";
  import type { Broker } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import AgentCard from "./AgentCard.svelte";
  import BlockRow from "./BlockRow.svelte";
  import FirstRun from "./FirstRun.svelte";
  import Needs from "./Needs.svelte";
  import { previousSteps, progress, remember } from "./first-run.ts";
  import type { Show, StatusView } from "./routes.ts";

  let { broker, go, show }: { broker: Broker; go: (next: StatusView) => void; show: Show } = $props();

  const sessions = $derived([...hub.state.sessions].sort((a, b) => a.since - b.since));
  const loose = $derived(hub.state.blocks.filter((b) => !b.session_id));
  const started = $derived(`Started ${ago(broker.since, hub.now)}` + (broker.can_ask || broker.bypass ? "" : " · no new permissions")
    + (hub.readonly ? " · separate process" : ""));

  // Only the hub here says what the user has done.
  let hidden = $state(false);
  const steps = $derived.by(() => {
    if (hub.readonly || hidden) return "over";
    return progress(previousSteps(), hub.state, hub.log);
  });
  $effect(() => {
    if (!hub.readonly) remember(steps);
  });
</script>

<PageTitle text="Status"><span class="quiet">{started}</span></PageTitle>
<Needs {show} />
{#if steps !== "over"}
  <FirstRun {steps} hide={() => hidden = true} {show} />
{/if}
{#if sessions.length || steps === "over"}
  <Section text="Agents" count={sessions.length || undefined} />
  {#each sessions as session (session.id)}
    <AgentCard {session} {go} />
  {:else}
    <Empty icon="agents" text="No agents connected" detail="An agent shows up here the first time it runs clak.">
      <button onclick={() => show("settings:integration")}>Set up an agent</button>
    </Empty>
  {/each}
{/if}
{#if loose.length}
  <div class="card loose">{#each loose as block (block.id)}<BlockRow {block} />{/each}</div>
{/if}
