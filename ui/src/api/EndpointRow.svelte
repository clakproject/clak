<!-- An endpoint in the list: whether it becomes a command, and what can be done with it. -->
<script lang="ts">
  import Icon from "../lib/components/Icon.svelte";
  import { tip, type Row } from "./api.ts";

  interface Props {
    row: Row;
    selected: boolean;
    onfocus: () => void;
    oninclude: (include: boolean) => void;
    onedit: () => void;
    onremove: () => void;
  }
  let { row, selected, onfocus, oninclude, onedit, onremove }: Props = $props();

  const e = $derived(row.endpoint);
  const summary = $derived(e.description ? "  ·  " + e.description.split("\n")[0] : "");

  // The keys of the row itself, not of what is in it.
  const keys = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const item = event.currentTarget;
    if (event.target !== item) return;
    if (event.key === "Enter") onedit();
    else if (event.key === "Delete") onremove();
    else if (event.key === " ") oninclude(!row.include);
    else if (event.key === "ArrowDown") (item.nextElementSibling as HTMLElement | null)?.focus();
    else if (event.key === "ArrowUp") (item.previousElementSibling as HTMLElement | null)?.focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
</script>

<div
  class={["ed-ep", { selected }]} role="option" aria-selected={row.include} tabindex="0" title={tip(e)}
  {onfocus} onkeydown={keys} ondblclick={(event) => { if (!(event.target instanceof HTMLInputElement)) onedit(); }}
>
  <input type="checkbox" aria-label={e.name} tabindex="-1" checked={row.include} onchange={(event) => oninclude(event.currentTarget.checked)}>
  <span class={["ed-method", e.method.toLowerCase()]}>{e.method}</span>
  <div class="ed-ep-text">
    <div class="ed-ep-path">{e.path}</div>
    <div class="quiet"><span class="ed-ep-name">{e.name}</span>{summary}</div>
  </div>
  <button class="plain icon-button" title="Edit" aria-label="Edit" tabindex="-1" onclick={onedit}><Icon name="edit" /></button>
  <button class="plain icon-button" title="Remove" aria-label="Remove" tabindex="-1" onclick={onremove}><Icon name="trash" /></button>
</div>
