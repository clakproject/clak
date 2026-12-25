<script lang="ts">
  import type { AgentsRow } from "../lib/app-data.ts";
  import Badge from "../lib/components/Badge.svelte";
  import Empty from "../lib/components/Empty.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Section from "../lib/components/Section.svelte";
  import Tile from "../lib/components/Tile.svelte";
  import { arrivals } from "../lib/motion.ts";
  import { mac } from "../lib/platform.ts";
  import { setup } from "./setup.svelte.ts";

  const data = $derived(setup.data);
  const missing = mac ? "clak not found next to this app" : "Can't find clak.exe next to this app.";
</script>

{#snippet state(row: AgentsRow)}
  <span title={row.help ?? undefined}><Badge text={row.state} tone={row.tone} /></span>
{/snippet}

{#snippet message(id: string)}
  {#if setup.messages[id]}<div class="message">{setup.messages[id]}</div>{/if}
{/snippet}

{#snippet buttons(row: AgentsRow)}
  {@const working = setup.busy.has(row.id)}
  {#if working}<span class="spinner" aria-label="Working"></span>{/if}
  {#if row.primary}
    <button class:accent={row.tone !== "off"} disabled={working} title={row.id === "path" ? row.help ?? undefined : undefined}
      onclick={() => setup.run("agents_add", row.id)}>{row.primary}</button>
  {/if}
  {#if row.remove}
    <button class="bare ends" disabled={working} onclick={() => setup.run("agents_remove", row.id)}>{row.remove}</button>
  {/if}
{/snippet}

{#snippet group(rows: AgentsRow[], icon: "skill" | "client")}
  <div class="card group rows">
    {#each rows as row (row.id)}
      <div class="setup" data-id={row.id}>
        <Tile {icon} size={36} />
        <div class="lines">
          <div class="name"><strong>{row.name}</strong>{@render state(row)}</div>
          <div class="mono quiet ellipsis selectable" title={row.path}>{row.path}</div>
          {@render message(row.id)}
        </div>
        <div class="actions">
          {@render buttons(row)}
          {#if icon === "client" && row.copy}
            <IconButton icon="copy" label="Copy the entry, to add it by hand" onclick={() => setup.copy(row.id)} />
          {/if}
        </div>
      </div>
    {/each}
  </div>
{/snippet}

<div>
  <div {@attach arrivals}>
    {#if data}
      <Section text="Command line" title="For agents with a shell: Claude Code, Codex, Gemini CLI…" />
      <div class="card group rows">
        <div class="setup cli" data-id="path">
          <Tile icon="terminal" size={36} />
          <div class="lines">
            <div class="name"><strong class="mono">clak</strong>{#if data.path}{@render state(data.path)}{/if}</div>
            <div class="mono quiet ellipsis selectable" title={data.cli || ""}>{data.cli || missing}</div>
            {@render message("path")}
          </div>
          <div class="actions">
            {#if data.path}{@render buttons(data.path)}{/if}
            {#if data.cli}<IconButton icon="copy" label="Copy the path" onclick={() => setup.copy("path", "Path copied")} />{/if}
          </div>
        </div>
      </div>
      {#snippet copySkill()}
        <button class="small" title="For agents without skills: paste it into their instructions file"
          onclick={() => setup.copy(data?.skills[0]?.id || "skill:")}><Icon name="copy" />Copy the instructions</button>
      {/snippet}
      <Section text="Skills" title="Teach each coding agent on this computer to use clak"
        children={data.skills.length || (!mac && data.cli) ? copySkill : undefined} />
      {#if data.skills.length}
        {@render group(data.skills, "skill")}
      {:else if mac}
        <Empty icon="skill" text="No skills available" detail="Check that the clak executable is next to this app." />
      {/if}
      <Section text="MCP clients" title="For agents without a shell: an MCP server with three fixed tools (programs, commands, run). A changed file is backed up as .clak-bak.">
        {#if !mac}<button class="small" onclick={() => setup.chooseShim()}><Icon name="file" />Choose the shim…</button>{/if}
        <button class="small" onclick={() => setup.refresh()}><Icon name="refresh" />Check again</button>
      </Section>
      {@render message("shim")}
      {@render group(data.clients, "client")}
      <div class="mono quiet ellipsis selectable shim" title={data.shim || ""}>{data.shim ? `Shim: ${data.shim}` : `Shim not found (${data.shim_name})`}</div>
    {/if}
  </div>
</div>
