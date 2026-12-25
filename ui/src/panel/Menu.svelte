<!-- Add and More share a single menu, outside the scrolling pages. Its actions belong to
     the entries as they were when the user opened it. -->
<script module lang="ts">
  export type MenuItem = "-" | { label: string; run: () => void; danger?: boolean; help?: string };

  let menu = $state.raw<{ anchor: HTMLElement; items: MenuItem[]; version: string }>();

  export function openMenu(anchor: HTMLElement, items: MenuItem[], version = "add") {
    menu = { anchor, items, version };
  }
</script>

<script lang="ts">
  import { choice } from "../lib/choice.ts";

  let node = $state<HTMLDivElement>();

  function close() {
    menu = undefined;
  }

  function place(element: HTMLElement) {
    const box = menu!.anchor.getBoundingClientRect();
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8));
    const below = box.bottom + 4 + height <= innerHeight - 8;
    element.style.left = `${left}px`;
    element.style.top = `${below ? box.bottom + 4 : Math.max(8, box.top - height - 4)}px`;
    element.getElementsByTagName("button")[0]?.focus();
  }

  function move(e: KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = [...node!.getElementsByTagName("button")];
    const at = buttons.findIndex((b) => b === document.activeElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
    e.preventDefault();
  }
</script>

<svelte:document onmousedowncapture={(e) => { if (node && !node.contains(e.target as Node)) close(); }}
  onkeydown={(e) => { if (e.key === "Escape") close(); }} />
<svelte:window onblur={close} onresize={close} />

{#if menu}
  {#key menu}
    <div class="ed-menu" role="menu" bind:this={node} {@attach place}>
      {#each menu.items as item, i (i)}
        {#if item === "-"}
          <div class="ed-sep" role="separator"></div>
        {:else}
          <button class={["ed-item", { danger: item.danger }]} role="menuitem" title={item.help}
            {@attach choice({ is: [menu.version, item.label], settle: 0 })}
            onkeydown={move} onclick={() => { close(); item.run(); }}>{item.label}</button>
        {/if}
      {/each}
    </div>
  {/key}
{/if}
