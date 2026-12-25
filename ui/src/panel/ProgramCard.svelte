<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../lib/components/Icon.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import * as D from "../lib/describe.ts";
  import type { Resource } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { plural } from "../lib/names.ts";
  import type { Show } from "./routes.ts";

  interface Props {
    id: string;
    cache: string | null;
    name: string;
    command: string;
    where: string;
    connected: Resource[];
    status?: string;
    tone?: string;
    more?: string;
    off?: boolean;
    show: Show;
    tile: Snippet;
    badge?: Snippet;
    tags: Snippet;
    actions?: Snippet;
    bars?: Snippet;
    editor?: Snippet;
  }
  let { id, cache, name, command, where, connected, status, tone = "", more, off, show, tile, badge, tags, actions, bars, editor }: Props = $props();

  const kept = $derived(hub.state.commands.find((p) => p.key === cache));

  function opening(r: Resource) {
    return [D.nameParts(r).what, r.name === command ? null : `clak ${r.name}`, plural(r.tools.length, "command", "commands"),
      r.status || `connected ${D.ago(r.since, clock.programs)}`].filter(Boolean).join(" · ");
  }

  function agents(id: string) {
    const names = hub.state.grants.filter((g) => g.resource_id === id).map((g) => D.sessionOf(hub.state, g)?.name).filter(Boolean);
    return [...new Set(names)].join(", ");
  }
</script>

<div class={["card ed-card", { off }]} data-id={id}>
  <div class="row-body top">
    {@render tile()}
    <div class="lines">
      <div class="ed-title">
        <strong class="ed-name">{name}</strong>{@render badge?.()}<Tag text={`clak ${command}`} mono title="What agents type" />{@render tags()}
      </div>
      <div class="mono quiet ellipsis selectable" title={where}>{where}</div>
      {#each connected as r (r.id)}
        {@const users = D.users(hub.state, r.id, "")}
        {@const health = D.health(hub.state, r.id, clock.programs)}
        <button class="plain opening" title={`${D.resourceTitle(r)}: origin and commands`} onclick={() => show(`programs:program:${r.id}`)}>
          <span class="dot ok"></span><span class="ellipsis">{status ?? opening(r)}</span>
          {#if users}<span class="users" title={`Used by ${users}`}><Icon name="people" /><span class="ellipsis">{agents(r.id)}</span></span>{/if}
          <Icon name="chevron" class="chevron" />
        </button>
        {#if health}
          <div class={["quiet health", health.failed && "caution-text"]} title="Since the agents' permissions began">{health.text}</div>
        {/if}
      {:else}
        <div class="quiet idle"><span class={["dot", tone]}></span><span>{status ?? "Not connected"}</span></div>
      {/each}
      {#if more || kept}
        <div class="ed-more quiet">
          {#if more}<span>{more}</span>{/if}
          {#if kept}
            <button class="link" title="Which commands run without asking" onclick={() => show(`programs:commands:${cache}`)}>{kept.to_review
              ? `${plural(kept.to_review, "command", "commands")} to review` : plural(kept.approved, "approved command", "approved commands")}</button>
          {/if}
        </div>
      {/if}
    </div>
    {#if actions}<div class="ed-actions">{@render actions()}</div>{/if}
  </div>
  {#if bars}<div class="ed-bars">{@render bars()}</div>{/if}
  {@render editor?.()}
</div>
