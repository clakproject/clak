<script lang="ts">
  import { invoke } from "../lib/backend.ts";
  import Badge from "../lib/components/Badge.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import ProgramTile from "../lib/components/ProgramTile.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import Tile from "../lib/components/Tile.svelte";
  import * as D from "../lib/describe.ts";
  import type { AllowedApp, Resource } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import { cliFrom, runtime } from "../lib/names.ts";
  import AppEditor, { type AppDraft } from "./AppEditor.svelte";
  import MoreButton from "./MoreButton.svelte";
  import ProgramCard from "./ProgramCard.svelte";
  import type { Program } from "./programs.ts";
  import type { Show } from "./routes.ts";

  interface Props {
    entry: Extract<Program, { app: AllowedApp } | { resource: Resource }>;
    show: Show;
    edit: (app: AllowedApp) => void;
    draft?: AppDraft;
  }
  let { entry, show, edit, draft = $bindable() }: Props = $props();

  let problem = $derived.by(() => {
    void entry;
    void hub.mode;
    void clock.programs;
    return "";
  });

  async function launch(app: AllowedApp) {
    try {
      await invoke("app_launch", { key: app.key });
    } catch (e) {
      problem = `Couldn't open: ${e}`;
      setTimeout(() => problem = "", 3000);
    }
  }
</script>

{#snippet signature(exe: string, signer?: string | null)}
  {@const runs = runtime(exe)}
  {#if runs}<Tag text={runs} title={`Runs in ${runs}`} />{/if}
  {#if signer}
    <span title={runs ? `${runs} signed by` : "Signed by"}><Badge text={signer} tone="ok" /></span>
  {:else}
    <Badge text="unsigned" tone="warn" />
  {/if}
{/snippet}

{#if "app" in entry}
  {@const app = entry.app}
  {@const name = app.label || app.name}
  {@const command = app.command || entry.connected[0]?.base || cliFrom(name)}
  {@const more = [app.label ? `Its own name: ${app.name}` : null, `Allowed ${D.ago(app.since, clock.programs)}`,
    app.signer ? null : "this version of the file only"].filter(Boolean).join(" · ")}
  <ProgramCard id={app.key} cache={`app:${app.key}`} {name} {command} where={app.exe} connected={entry.connected} {more} {show}>
    {#snippet tile()}<Tile icon="program" size={36} source={app.exe} />{/snippet}
    {#snippet tags()}{@render signature(app.exe, app.signer)}{/snippet}
    {#snippet actions()}
      <button class="plain icon-button" title={problem || `Open ${name}`} aria-label={`Open ${name}`} onclick={() => launch(app)}>
        <Icon name={problem ? "warn" : "play"} />
      </button>
      <MoreButton version={app.key} items={() => {
        const forget = { label: "Forget", danger: true, help: "It will ask again the next time it connects", run: () => hub.send({ type: "forget_app", key: app.key }) };
        return hub.readonly ? [forget] : [{ label: "Edit…", run: () => edit(app) }, "-", forget];
      }} />
    {/snippet}
    {#snippet editor()}
      {#if draft?.key === app.key}
        <AppEditor {draft} close={(editing) => { if (editing === draft) draft = undefined; }} />
      {/if}
    {/snippet}
  </ProgramCard>
{:else}
  <!-- Connected without an entry Clak keeps. Its page is all there is to open. -->
  {@const resource = entry.resource}
  {@const origin = resource.origin}
  {@const where = origin.kind === "connector" ? origin.url || origin.command : !origin.kind ? origin.exe : null}
  <ProgramCard id={resource.id} cache={resource.cache} name={D.nameParts(resource).app} command={resource.name}
    where={where || ""} connected={entry.connected} {show}>
    {#snippet tile()}<ProgramTile state={hub.state} {resource} size={36} />{/snippet}
    {#snippet tags()}{#if !origin.kind && origin.exe}{@render signature(origin.exe, origin.signer)}{/if}{/snippet}
  </ProgramCard>
{/if}
