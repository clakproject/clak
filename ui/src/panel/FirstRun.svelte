<script lang="ts">
  import { copy } from "../lib/clipboard.ts";
  import Icon from "../lib/components/Icon.svelte";
  import IconButton from "../lib/components/IconButton.svelte";
  import Section from "../lib/components/Section.svelte";
  import type { Steps } from "./first-run.ts";
  import type { Show } from "./routes.ts";

  let { steps, hide, show }: { steps: Steps; hide: () => void; show: Show } = $props();

  const prompt = "Use clak to see which programs are connected. Then run one command that only reads, and show me the result.";
  const tasks = [
    { key: "agent", title: "Connect an agent", detail: "Install the clak skill, or add Clak to an MCP client. The agent shows up here the first time it uses clak." },
    { key: "program", title: "Connect a program", detail: "Open an application that has a Clak extension, or add an MCP server or a REST API." },
    { key: "call", title: "Try a command", detail: "Give this to your agent. Clak asks you before the command runs." },
  ] as const;
</script>

<Section text="Get started">
  <button class="small bare" title="Don't show these steps again" onclick={hide}>Hide</button>
</Section>
<ol class="card group steps">
  {#each tasks as task, i (task.key)}
    {@const done = steps[task.key]}
    <li class={["step", { done }]} data-id={`step:${i + 1}`} aria-label={done ? `${task.title}: done` : undefined}>
      {#if done}<Icon name="ok" class="mark" />{:else}<span class="mark" aria-hidden="true">{i + 1}</span>{/if}
      <div class="lines">
        <strong>{task.title}</strong>
        {#if !done}
          <div class="quiet">{task.detail}</div>
          {#if task.key === "call"}
            <div class="code"><span class="selectable">{prompt}</span><IconButton icon="copy" label="Copy" onclick={() => copy(prompt)} /></div>
          {/if}
        {/if}
      </div>
      {#if !done && task.key === "agent"}
        <button onclick={() => show("settings:integration")}>Integration</button>
      {:else if !done && task.key === "program"}
        <button onclick={() => show("programs")}>Programs</button>
      {/if}
    </li>
  {/each}
</ol>
