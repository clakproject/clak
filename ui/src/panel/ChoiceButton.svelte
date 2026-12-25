<!-- A press belongs to the version the user saw when it began. Keep the button through
     unrelated hub updates. Replace it when the choice changes, even under the same name. -->
<script lang="ts" module>
  import { presses } from "../lib/press.ts";

  export const beganHere = presses(window);
</script>

<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Props = Omit<HTMLButtonAttributes, "onclick"> & {
    text?: string;
    button?: HTMLButtonElement;
    version: string | null;
    onclick: () => void;
  };
  let { text, version, onclick, class: kind = "accent", disabled, button = $bindable(), children, ...attrs }: Props = $props();

  let since = Infinity;
  $effect.pre(() => {
    since = disabled ? Infinity : performance.now();
  });
</script>

{#key version}
  <button bind:this={button} class={kind} {disabled} {...attrs} onclick={(e) => { if (!disabled && beganHere(e, since)) onclick(); }}>
    {#if children}{@render children()}{:else}{text}{/if}
  </button>
{/key}
