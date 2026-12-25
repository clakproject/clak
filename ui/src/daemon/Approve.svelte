<!-- A button that approves what is on screen, and only that: with another `version` (a command's
     digest, or those of a set) it is another button. A press that began on the one before sends
     nothing, with the mouse, a finger or the keyboard. -->
<script lang="ts" module>
  import { presses } from "../lib/press.ts";

  const beganHere = presses(window);
</script>

<script lang="ts">
  let { text, version, onclick }: { text: string; version: string | null; onclick: () => void } = $props();
</script>

{#key version}<button class="accent" onclick={(e) => { if (beganHere(e)) onclick(); }}>{text}</button>{/key}
