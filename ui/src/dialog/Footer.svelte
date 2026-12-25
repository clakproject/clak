<!-- A dialog's foot: what is wrong with the form, then Cancel and the default button. What is
     given to it (an error) comes before. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    problem: string | null | undefined;
    cancel?: string;
    save: string;
    disabled: boolean;
    oncancel: () => void;
    onsave: () => void;
    children?: Snippet;
  }
  let { problem, cancel = "Cancel", save, disabled, oncancel, onsave, children }: Props = $props();

  let button: HTMLButtonElement;
  export function focusSave(): void {
    button.focus();
  }
</script>

<footer class="ed-foot">
  {@render children?.()}
  <span id="validation" class="quiet" role="status">{problem ?? ""}</span>
  <div class="ed-buttons">
    <button id="cancel" onclick={oncancel}>{cancel}</button>
    <button bind:this={button} id="save" aria-describedby="validation" class="accent" {disabled} onclick={onsave}>{save}</button>
  </div>
</footer>
