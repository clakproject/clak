<!-- An agent and, wired to it, the programs it may use and those it may not. -->
<script lang="ts">
  import { choice } from "../lib/choice.ts";
  import AgentTile from "../lib/components/AgentTile.svelte";
  import Badge from "../lib/components/Badge.svelte";
  import BringToFront from "../lib/components/BringToFront.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import ProgramName from "../lib/components/ProgramName.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import * as D from "../lib/describe.ts";
  import type { Grant, Resource, Session } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { plural } from "../lib/names.ts";
  import BlockRow from "./BlockRow.svelte";
  import type { StatusView } from "./routes.ts";

  let { session, go }: { session: Session; go: (next: StatusView) => void } = $props();

  const grants = $derived(hub.state.grants.filter((g) => g.session_id === session.id).sort((a, b) => a.since - b.since));
  const blocks = $derived(hub.state.blocks.filter((b) => b.session_id === session.id));
  const linked = $derived(grants.length + blocks.length > 0);
  const bypass = $derived(D.bypass(hub.state, clock.status));

  function scope(grant: Grant, resource?: Resource) {
    if (bypass?.covers(session.id, resource)) return "permissions bypassed";
    return grant.tools.length ? `${plural(grant.tools.length, "command", "commands")} allowed for the session` : "approved commands only";
  }
</script>

<div class="card agent" data-id={session.id}>
  <div class={["head", { wired: linked }]}>
    <AgentTile {session} size={36} />
    <div class="lines">
      <div class="name"><strong class="big">{D.sessionTitle(session)}</strong><Tag text={session.via === "mcp" ? "MCP" : "CLI"} /></div>
      <div class="quiet" title={D.sessionProcess(session)}>{D.sessionDetail(session, clock.status)}</div>
      {#if session.cwd}
        <div class="folder quiet" title={session.cwd}><Icon name="folder" /><span class="mono ellipsis">{session.cwd}</span></div>
      {/if}
      {#if !linked}<div class="quiet">No programs in use</div>{/if}
    </div>
    <button class="small bare ends" title="Ends all its permissions" {@attach choice({ is: ["disconnect", session.id], settle: 0 })}
      onclick={() => hub.send({ type: "forget_session", session_id: session.id })}>Disconnect</button>
  </div>
  {#if linked}
    <div class="wires">
      {#each grants as grant (grant.id)}
        {@const resource = D.resourceOf(hub.state, grant.resource_id)}
        {@const title = resource ? D.resourceTitle(resource) : grant.resource_id}
        <div class={["grant wire", { live: D.recent(grant, clock.status) }]} data-id={grant.id}>
          <button class="plain click-row" title="Calls and statistics" aria-label={title} onclick={() => go({ page: "history", id: grant.id })}>
            <span class="row-body">
              <ProgramTile state={hub.state} {resource} size={24} />
              <span class="lines">
                <ProgramName {resource} fallback={grant.resource_id} />
                <span class="quiet" title={D.grantDetail(grant, clock.status)}>{D.grantBrief(grant, clock.status)} · {scope(grant, resource)}</span>
              </span>
              {#if grant.errors > 0}<Badge text={plural(grant.errors, "error", "errors")} tone="err" />{/if}
            </span>
          </button>
          {#if resource && D.showable(resource)}
            <BringToFront id={resource.id} reset={[grant, hub.mode, clock.status]} title={`Brings ${title} to the front`} />
          {/if}
          <button class="small bare ends" title={`Ends the permission to use ${title}`} {@attach choice({ is: ["revoke", grant.id], settle: 0 })}
            onclick={() => hub.send({ type: "revoke", grant_id: grant.id })}>Revoke</button>
        </div>
      {/each}
      {#each blocks as block (block.id)}<BlockRow {block} />{/each}
    </div>
  {/if}
</div>
