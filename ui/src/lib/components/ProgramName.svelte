<!-- A program's name, with what is open in it next to it, quieter. `fallback` for one that is
     gone. -->
<script lang="ts">
  import { nameParts } from "../describe.ts";
  import type { Resource } from "../hub-data.ts";

  let { resource, fallback }: { resource: Resource | undefined; fallback: string } = $props();

  const { app, what } = $derived(nameParts(resource, fallback));
</script>

<span class="program-name ellipsis" title={what ? `${app} — ${what}` : undefined}><strong>{app}</strong>{#if what}<span class="what">{what}</span>{/if}</span>
