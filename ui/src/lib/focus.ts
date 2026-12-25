import { tick } from "svelte";

/// Browsers can try to keep a changing row pinned to the same spot. The panel
/// keeps the page's scroll position when the hub sends new data.
export async function keepScroll(page?: HTMLElement): Promise<void> {
  if (!page || !page.scrollTop) return;
  const top = page.scrollTop;
  await tick();
  page.scrollTop = top;
}

/// Moving a keyed row can still drop the focus. When a group gains or loses its heading
/// Svelte can even have to mount the row anew. In that case find the same control in it.
export async function keepFocus(page?: HTMLElement): Promise<void> {
  const active = document.activeElement;
  if (!page || !(active instanceof HTMLElement) || !page.contains(active)) return;

  const row = active.closest<HTMLElement>("[data-id]");
  const name = (node: HTMLElement) => node.getAttribute("aria-label") || node.title || node.textContent?.trim();
  const label = name(active);
  // A control can change its name in place, e.g. the way back from a command to its program.
  const path: number[] = [];
  for (let node = active; node !== (row ?? page); node = node.parentElement!) {
    path.unshift([...node.parentElement!.children].indexOf(node));
  }
  const field = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  const start = field ? active.selectionStart : null;
  const end = field ? active.selectionEnd : null;
  const direction = field ? active.selectionDirection : null;
  await tick();
  if (document.activeElement !== document.body) return;

  let target: HTMLElement | undefined = active;
  if (!active.isConnected) {
    const scope = row
      ? [...page.querySelectorAll<HTMLElement>("[data-id]")].find((r) => r.dataset.id === row.dataset.id)
      : page;
    if (!scope) return;
    const same = [...scope.querySelectorAll<HTMLElement>(active.tagName)].filter((n) => name(n) === label);
    if (same.length === 1) target = same[0];
    else {
      const at = path.reduce<Element | undefined>((node, index) => node?.children[index], scope);
      if (!(at instanceof HTMLElement) || at.tagName !== active.tagName) return;
      target = at;
    }
  }
  target?.focus({ preventScroll: true });
  if (start !== null && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.selectionStart !== null) {
    target.setSelectionRange(start, end, direction ?? undefined);
  }
}
