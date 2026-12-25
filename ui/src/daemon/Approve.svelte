<!-- A button that approves what is on screen, and only that: with another `version` (a command's
     digest, or those of a set) it is another button. A press that began on the one before sends
     nothing, with the mouse, a finger or the keyboard; nor does one that began before the button
     stood still where it is. -->
<script lang="ts" module>
  import { presses } from "../lib/press.ts";

  const beganHere = presses(window);
</script>

<script lang="ts">
  import { Place } from "./place.svelte.ts";

  let { text, version, off, onclick }: { text: string; version: string | null; off: boolean; onclick: () => void } = $props();

  const place = new Place(1000);
  const works = $derived(!off && !place.moving);
  let since = Infinity;
  $effect.pre(() => {
    since = works ? performance.now() : Infinity;
  });
</script>

{#key version}
  <button class="accent" aria-disabled={!works || undefined} {@attach place.watch} onclick={(e) => { if (works && beganHere(e, since)) onclick(); }}>{text}</button>
{/key}
