<script module lang="ts">
  import { SvelteMap } from "svelte/reactivity";
  import type { TryResult } from "../lib/app-data.ts";

  // Values and results, including an outstanding request, outlive a visit to the command.
  class Trial {
    digest = $state<string>();
    values = new SvelteMap<string, string>();
    busy = $state(false);
    result = $state.raw<TryResult>();
  }
  const trials = new Map<string, Trial>();

  function trialFor(key: string, digest: string) {
    if (!trials.has(key)) {
      const trial = new Trial();
      trial.digest = digest;
      trials.set(key, trial);
    }
    return trials.get(key)!;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { errorText, invoke } from "../lib/backend.ts";
  import { choice } from "../lib/choice.ts";
  import Notice from "../lib/components/Notice.svelte";
  import Section from "../lib/components/Section.svelte";
  import { duration, type Tool } from "../lib/describe.ts";
  import type { Resource } from "../lib/hub-data.ts";
  import { optionsOf, shownValue, trialOutput, tryArguments } from "./trial.ts";

  let { resource, tool, onrun }: { resource: Resource; tool: Tool; onrun: () => void } = $props();

  const trial = untrack(() => trialFor(`${resource.id}/${tool.name}`, tool.digest));
  const result = $derived(trial.result);

  async function run() {
    onrun();
    trial.digest = tool.digest;
    try {
      const args = tryArguments(tool.parameters, trial.values);
      trial.busy = true;
      trial.result = undefined;
      trial.result = await invoke("program_try", { resourceId: resource.id, tool: tool.name, digest: tool.digest, arguments: args });
    } catch (e) {
      trial.result = { ok: false, message: errorText(e) };
    } finally {
      trial.busy = false;
    }
  }
</script>

<Section text="Try it" title="Runs the command as you, now: what it changes stays changed" />
<div class="card try">
  {#if tool.parameters.length}
    <div class="try-fields">
      {#each tool.parameters as p (p.name)}
        {@const value = shownValue(p, trial.values)}
        {@const options = optionsOf(p)}
        <label class="try-field" data-id={`try:${p.name}`}>
          <span class="mono">{p.name}{#if p.required}<span class="danger">{" *"}</span>{/if}</span>
          {#if options}
            <select aria-label={p.name} {value} onchange={(e) => trial.values.set(p.name, e.currentTarget.value)}>
              <option value="">{p.required ? "Choose…" : "Not given"}</option>
              {#each options as choice, i (i)}
                <option value={choice}>{choice}</option>
              {/each}
            </select>
          {:else if p.type === "object" || p.type === "array"}
            <textarea class="mono" rows="3" spellcheck="false" aria-label={p.name} placeholder={p.type === "array" ? "[ … ]" : "{ … }"}
              {value} oninput={(e) => trial.values.set(p.name, e.currentTarget.value)}></textarea>
          {:else}
            <input type={p.type === "integer" || p.type === "number" ? "number" : "text"} spellcheck="false"
              aria-label={p.name} placeholder={p.default || ""} {value} oninput={(e) => trial.values.set(p.name, e.currentTarget.value)}>
          {/if}
        </label>
      {/each}
    </div>
  {/if}
  <div class="try-run">
    <span class="quiet">It really runs: what it changes stays changed.</span>
    {#if trial.busy}<span class="spinner" aria-label="Running"></span>{/if}
    <button class="accent" disabled={trial.busy}
      {@attach choice({ is: [resource.id, tool.name, tool.digest], works: !trial.busy })}
      onclick={run}>{trial.busy ? "Running…" : "Run"}</button>
  </div>
  {#if trial.digest !== tool.digest}
    <Notice tone="warn"><span role="status">The command changed. Check the description and parameters before running it.</span></Notice>
  {/if}
  <!-- Also of the definition before: without it, it would seem that nothing ran. -->
  {#if result}
    <div class="try-result">
      {#if result.ok}
        <Notice tone={result.is_error ? "err" : "ok"}>{result.is_error ? `It answered with an error, in ${duration(result.seconds)}` : `Done in ${duration(result.seconds)}`}</Notice>
        <pre class="mono selectable">{trialOutput(result.content) || "(nothing)"}</pre>
      {:else}
        <Notice tone="err">{result.message}</Notice>
      {/if}
    </div>
  {/if}
</div>
