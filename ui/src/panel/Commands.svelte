<!-- What the user decided about the commands of one program, even when it isn't connected.
     Only the panel of the app hosting the hub may approve or re-enable one. -->
<script lang="ts">
  import { tick } from "svelte";
  import { choice } from "../lib/choice.ts";
  import Crumbs from "../lib/components/Crumbs.svelte";
  import type { HubRequest } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { plural } from "../lib/names.ts";
  import ApprovalQuestion from "./ApprovalQuestion.svelte";
  import CommandRow from "./CommandRow.svelte";
  import EffectNote from "./EffectNote.svelte";
  import { commandList } from "./command-list.svelte.ts";
  import { approvalFor, CommandOrder, effective, toApprove, together, toReview, type Together } from "./commands.ts";

  let { program, title, leave }: { program: string; title?: string; leave: () => void } = $props();

  const answer = commandList(() => program);
  const data = $derived(answer.data);
  const stale = $derived(answer.stale);
  const order = new CommandOrder();
  const list = $derived(data ? order.ordered(data.commands) : []);
  const offered = $derived(list.filter((c) => !c.missing_since));
  const review = $derived(offered.filter(toReview));
  const approved = $derived(offered.filter((c) => effective(c) === "approved").length);
  const asking = $derived(offered.filter((c) => effective(c) === "ask").length);
  const off = $derived(offered.length - approved - asking);
  const counts = $derived([`${approved} approved`, asking && `${asking} asking`, off && `${off} disabled`,
    review.length && `${review.length} to review`].filter(Boolean).join(" · "));

  let rows = $state<HTMLDivElement>();
  let approving = $state<Together>();
  const listed = $derived(approving && !hub.readonly ? toApprove(offered, approving) : []);
  $effect(() => {
    if (!listed.length) approving = undefined;
  });

  function send(message: HubRequest) {
    hub.send(message);
    hub.send({ type: "commands", key: program });
  }

  // The button used may go, and the one taking its place could undo what was just done.
  function act(message: HubRequest) {
    send(message);
    rows?.querySelector<HTMLButtonElement>(".command-name")?.focus({ preventScroll: true });
  }

  async function cancel() {
    const which = approving;
    approving = undefined;
    await tick();
    document.getElementById(`approve-${which}`)?.focus();
  }

  function approve(message: HubRequest) {
    approving = undefined;
    act(message);
  }
</script>

{#snippet group(which: Together)}
  {@const some = toApprove(offered, which).length > 0}
  <button id={`approve-${which}`} disabled={hub.readonly || !some} aria-expanded={approving === which}
    title={hub.readonly ? "Only in the Clak app where the hub runs" : some ? "Shows which ones first" : together[which].none}
    onclick={() => approving = which}>{together[which].label}</button>
{/snippet}

<Crumbs trail={[{ text: "Programs", go: leave }]} last={title || data?.label || "Commands"} />
{#if !data}
  <div class="quiet">Loading…</div>
{:else}
  <div class="commands-summary">
    <div class="quiet">{plural(offered.length, "command", "commands")} · {counts}</div>
    <EffectNote list={offered} />
    <div class="buttons">
      {#if !hub.readonly && review.length}
        {@const fresh = approvalFor(program, review)}
        <button class="accent" title="The new and changed commands shown here, as they are" aria-disabled={stale || undefined}
          {@attach choice({ is: fresh, works: !stale })} onclick={() => act(fresh)}>Approve the new and changed</button>
      {/if}
      {@render group("all")}
      {@render group("read-only")}
      {#if approved}
        <button title="Every approved command asks again" {@attach choice({ is: ["reset", program], settle: 0 })}
          onclick={() => act({ type: "reset_commands", key: program })}>Reset approvals</button>
      {/if}
      {#if offered.length < list.length}
        {@const missing = list.filter((c) => c.missing_since).map((c) => c.name)}
        <button aria-disabled={stale || undefined} {@attach choice({ is: ["forget", program, missing], works: !stale })}
          onclick={() => act({ type: "forget_missing", key: program })}>Forget the ones no longer offered</button>
      {/if}
    </div>
  </div>
  {#if approving && listed.length}
    {#key approving}<ApprovalQuestion {program} which={approving} list={listed} {stale} {approve} {cancel} />{/key}
  {/if}
  {#if list.length}
    <div class="card group commands-review" bind:this={rows}>
      {#each list as command (command.name)}
        <CommandRow {program} {command} {stale} {send} />
      {/each}
    </div>
  {:else}
    <div class="quiet">No commands seen yet</div>
  {/if}
{/if}
