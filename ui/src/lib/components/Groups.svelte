<!-- Cards in groups that open and close, each under its name and how many. `alert` counts the
     ones that need the user: a badge, seen even closed. One item alone has no header to open: it
     is just its card; nor has the only group, with nothing to tell it from. The groups closed by
     hand are remembered on this computer, under `store`. -->
<script lang="ts" module>
  export interface Group<Item> {
    key: string;
    title: string;
    help: string;
    alert: number;
    items: Item[];
  }
</script>

<script lang="ts" generics="Item extends { id: string }">
  import { tick, type Snippet } from "svelte";
  import { unfold } from "../motion.ts";
  import Badge from "./Badge.svelte";
  import Icon from "./Icon.svelte";

  let { store, groups, item }: { store: string; groups: Group<Item>[]; item: Snippet<[Item]> } = $props();

  let closed = $derived.by((): string[] => {
    // When the list changes, apply the groups remembered for it.
    void groups;
    try {
      const keys: unknown = JSON.parse(localStorage.getItem(store) ?? "[]");
      return Array.isArray(keys) ? keys : [];
    } catch {
      return [];
    }
  });

  const toggle = async (key: string, e: MouseEvent & { currentTarget: HTMLElement }) => {
    const body = e.currentTarget.closest("section")?.lastElementChild;
    const opening = closed.includes(key);
    closed = opening ? closed.filter((k) => k !== key) : [...closed, key];
    try { localStorage.setItem(store, JSON.stringify(closed)); } catch { /* only for now */ }
    await tick();
    if (opening && body) unfold(body);
  };
</script>

{#snippet body(group: Group<Item>)}
  <div class="group-body">{#each group.items as one (one.id)}{@render item(one)}{/each}</div>
{/snippet}

{#each groups as group (group.key)}
  {@const open = !closed.includes(group.key)}
  {#if group.items.length === 1}
    {#key group.items[0]!.id}{@render item(group.items[0]!)}{/key}
  {:else if groups.length === 1}
    <div class="card group">{@render body(group)}</div>
  {:else}
    <section class={["card group", !open && "closed"]} data-id={`group:${group.key}`}>
      <!-- The heading holds the button (not the other way round): a screen reader finds the group
           among the headings, and its button says whether it is open. -->
      <h2 class="group-heading"><button class="plain group-head" aria-expanded={open} title={group.help} onclick={(e) => toggle(group.key, e)}><Icon name="chevron" class="group-chevron" /><span class="group-name">{group.title}</span><span class="count">{group.items.length}</span>{#if group.alert}<Badge text={group.alert === 1 ? "1 needs you" : `${group.alert} need you`} tone="err" />{/if}</button></h2>
      {@render body(group)}
    </section>
  {/if}
{/each}
