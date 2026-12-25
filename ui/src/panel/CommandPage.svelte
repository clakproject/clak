<script lang="ts">
  import { copy } from "../lib/clipboard.ts";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import Empty from "../lib/components/Empty.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Section from "../lib/components/Section.svelte";
  import Tag from "../lib/components/Tag.svelte";
  import * as D from "../lib/describe.ts";
  import { EFFECTS } from "../lib/effects.ts";
  import type { Resource } from "../lib/hub-data.ts";
  import { hub } from "../lib/hub.svelte.ts";
  import { clock } from "./clock.svelte.ts";
  import TryCommand from "./TryCommand.svelte";

  let { resource, tool }: { resource: Resource; tool: D.Tool } = $props();

  const line = $derived(D.usage(resource.name, tool));
  let expanded = $state(false);
  $effect.pre(() => {
    void hub.state;
    void clock.programs;
    void tool;
    expanded = false;
  });
</script>

{#if tool.effect}
  <div class="effect-line"><EffectMark effect={tool.effect} /><span class="quiet">{EFFECTS[tool.effect].says}</span></div>
{/if}
{#if tool.description}<p class="description selectable">{tool.description}</p>{/if}
<Section text="From the command line" />
<div class="code"><span class="mono selectable">{line}</span><IconButton icon="copy" label="Copy" onclick={() => copy(line)} /></div>
<Section text="Parameters" count={tool.parameters.length} />
{#if tool.parameters.length}
  <div class="card group">
    {#each tool.parameters as p (p.name)}
      <div class="parameter">
        <div class="name">
          <span class="mono strong">{p.name}</span><Tag text={D.parameterType(p)} />{#if p.required}<Tag text="required" tone="warn" />{/if}
        </div>
        {#if p.description}<div class="selectable">{p.description}</div>{/if}
        {#if p.choices.length}<div class="quiet">values  <span class="mono">{p.choices.join(", ")}</span></div>{/if}
        {#if p.default}<div class="quiet">if omitted  <span class="mono">{p.default}</span></div>{/if}
      </div>
    {/each}
  </div>
{:else}
  <Empty text="No parameters" />
{/if}
{#if tool.schema}
  <details class="expander" bind:open={expanded}><summary>JSON schema</summary><pre class="mono selectable">{tool.schema}</pre></details>
{/if}
{#if hub.readonly}
  <Section text="Try it" />
  <div class="quiet">Commands can be tried in the app where the hub runs.</div>
{:else}
  <TryCommand {resource} {tool} onrun={() => expanded = false} />
{/if}
