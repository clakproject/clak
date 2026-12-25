// What the three dialogs do with their window: ask for what to show, or close; take the height
// of the content.
import type { Component } from "svelte";
import { invoke } from "../lib/backend.ts";
import { openWindow } from "../lib/window.ts";

/// Without a draft there is nothing to edit (the window outlived it): it closes.
export async function openDialog<Draft>(
  ask: "connector_draft" | "api_draft" | "endpoint_draft",
  content: Component<{ draft: Draft }>,
): Promise<void> {
  const draft = (await invoke(ask)) as Draft | null;
  if (draft) openWindow(content, { draft });
  else void invoke("editor_close");
}

/// The window takes the height of the content, now and whenever it changes, and appears.
export function fitToContent(): void {
  const fit = () => void invoke("editor_fit", { height: Math.ceil(document.body.scrollHeight) });
  new ResizeObserver(fit).observe(document.body);
  fit();
}
