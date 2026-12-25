<script lang="ts">
  import { onMount } from "svelte";
  import { choice } from "../lib/choice.ts";
  import Tag from "../lib/components/Tag.svelte";
  import type { HubRequest, KeptCommand } from "../lib/hub-data.ts";
  import { plural } from "../lib/names.ts";
  import { approvalFor, type Together } from "./commands.ts";

  interface Props {
    program: string;
    which: Together;
    list: KeptCommand[];
    stale: boolean;
    approve: (message: HubRequest) => void;
    cancel: () => void;
  }
  let { program, which, list, stale, approve, cancel }: Props = $props();

  const approval = $derived(approvalFor(program, list));
  const destructive = $derived(list.filter((c) => c.effect === "destructive"));
  const others = $derived(list.filter((c) => c.effect !== "destructive"));
  let first: HTMLButtonElement;
  onMount(() => first.focus());
</script>

{#snippet names(commands: KeptCommand[])}
  <div class="tags">{#each commands as command (command.name)}<Tag text={command.name} mono />{/each}</div>
{/snippet}

<div class="card approve-question" data-id={`approve:${which}`}>
  {#if which === "read-only"}<div>Marked as read-only: they should change nothing. Clak doesn't check it.</div>{/if}
  {#if others.length}{@render names(others)}{/if}
  {#if destructive.length}
    <div class="danger">Marked as destructive: they can delete or overwrite data.</div>
    {@render names(destructive)}
  {/if}
  <div class="quiet">Once approved, they run without asking for every agent you let use the program, also those set to ask every time. One that changes asks again.</div>
  <div class="buttons">
    <button bind:this={first} onclick={cancel}>Cancel</button>
    <button class="accent" aria-disabled={stale || undefined} {@attach choice({ is: [which, approval], works: !stale })}
      onclick={() => approve(approval)}>Approve {plural(list.length, "command", "commands")}</button>
  </div>
</div>
