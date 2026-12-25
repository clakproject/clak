<!-- A button that brings a connected program to the front: the app whose window shows it. If it
     can't, it says why on hover, for a moment. An icon, or `text`. -->
<script lang="ts">
  import { errorText, invoke } from "../backend.ts";
  import Icon from "./Icon.svelte";

  let { id, title, text, reset }: { id: string; title: string; text?: string; reset?: unknown } = $props();

  // The panel clears the temporary message when it refreshes the row.
  let problem = $derived.by((): string | null => {
    void reset;
    return null;
  });

  const bring = () =>
    invoke("bring_to_front", { id }).catch((e) => {
      problem = `Couldn't bring it to the front: ${errorText(e)}`;
      setTimeout(() => (problem = null), 3000);
    });
</script>

<button class={[!text && "plain icon-button", problem && "failed"]} title={problem ?? title} aria-label={text ? undefined : title} onclick={bring}>{#if text}{text}{:else}<Icon name="show" />{/if}</button>
