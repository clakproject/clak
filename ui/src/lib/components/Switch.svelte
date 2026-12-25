<!-- A switch, with "On" or "Off" next to it on Windows, as in WinUI. It shows `checked`, or what
     the user just chose until `checked` changes. An `onchange` that rejects puts it back: what
     went wrong is said by who changes it. -->
<script lang="ts">
  import type { MouseEventHandler } from "svelte/elements";

  interface Props {
    checked: boolean;
    label: string;
    title?: string;
    disabled?: boolean;
    onclickcapture?: MouseEventHandler<HTMLLabelElement>;
    onchange: (on: boolean) => unknown;
  }
  let { checked, label, title, disabled = false, onclickcapture, onchange }: Props = $props();

  let on = $derived(checked);

  const change = async () => {
    try {
      await onchange(on);
    } catch {
      on = checked;
    }
  };
</script>

<label class="switch" {title} {onclickcapture}><span class="state">{on ? "On" : "Off"}</span><input type="checkbox" role="switch" aria-label={label} {disabled} bind:checked={on} onchange={change}><span class="track"></span></label>
