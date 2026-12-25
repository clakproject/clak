<!-- One party of the question: its icon, its name, the signature and one line about it. A program
     that runs in Java or Python says so: the signature is the runtime's. -->
<script lang="ts">
  import Badge from "../lib/components/Badge.svelte";
  import Tile from "../lib/components/Tile.svelte";
  import { runtime } from "../lib/names.ts";
  import { isPath } from "./paths.ts";

  let { caption, name, exe, signature, detail }: { caption: string; name: string; exe?: string; signature?: string; detail?: string } = $props();

  const path = $derived(exe && isPath(exe) ? exe : null);
  const runs = $derived(path && runtime(path));
  /// Who signed, in green; anything else, in amber.
  const signer = $derived(signature?.startsWith("signed by ") ? signature.slice("signed by ".length) : null);
  const good = $derived(!!signer || signature === "signed");
</script>

<div class="party">
  <div class="party-icon"><Tile {name} size={40} source={path} /></div>
  <div class="party-lines">
    <div class="quiet">{caption}</div>
    <strong title={name}>{name}</strong>
    {#if detail}<div class="quiet party-detail" title={detail}>{detail}</div>{/if}
    {#if runs || signature}
      <div class="party-marks">
        {#if runs}<span class="badge" title={`Runs in ${runs}`}>{runs}</span>{/if}
        {#if signature}<Badge text={`${good ? "✓ " : ""}${signer || signature}`} tone={good ? "ok" : "warn"} title={good ? "Signed by" : "Signature"} />{/if}
      </div>
    {/if}
  </div>
</div>
