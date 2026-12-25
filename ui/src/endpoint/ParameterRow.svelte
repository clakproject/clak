<!-- A parameter being written: its name, where it goes, its type and what it is. -->
<script lang="ts">
  import Icon from "../lib/components/Icon.svelte";
  import type { ParameterPlace, ParameterType } from "../lib/app-data.ts";
  import type { Parameter } from "./endpoint.ts";

  interface Props {
    parameter: Parameter;
    places: ParameterPlace[];
    types: ParameterType[];
    onchange: (patch: Partial<Parameter>) => void;
    onremove: () => void;
  }
  let { parameter: p, places, types, onchange, onremove }: Props = $props();
</script>

<div class="ed-param">
  <input type="text" class="mono" maxlength="128" spellcheck="false" aria-label="Parameter name" value={p.name} oninput={(e) => onchange({ name: e.currentTarget.value })}>
  <select
    aria-label="In" value={p.in}
    onchange={(e) => {
      const place = e.currentTarget.value as ParameterPlace;
      onchange(place === "path" ? { in: place, required: true } : { in: place });
    }}
  >
    {#each places as place (place)}<option value={place}>{place}</option>{/each}
  </select>
  <select aria-label="Type" value={p.type} onchange={(e) => onchange({ type: e.currentTarget.value as ParameterType })}>
    {#each types as type (type)}<option value={type}>{type}</option>{/each}
  </select>
  <!-- A path parameter is always there: without it, the address doesn't exist. -->
  <input type="checkbox" aria-label="Required" checked={p.required || p.in === "path"} disabled={p.in === "path"} onchange={(e) => onchange({ required: e.currentTarget.checked })}>
  <input type="text" maxlength="300" aria-label="Parameter description" value={p.description} oninput={(e) => onchange({ description: e.currentTarget.value })}>
  <button class="plain icon-button" title="Remove" aria-label="Remove parameter" onclick={onremove}><Icon name="trash" /></button>
</div>
