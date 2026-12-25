// What every window does at its start: its class on <html>, the guard on double clicks, the overlay
// scroll bars, the expanders' motion, and its component in <body>.
import { mount, type Component } from "svelte";
import { guardDoubleClicks } from "./double-click.ts";
import "./platform.ts";
import { unfoldExpanders } from "./motion.ts";
import { overlayScrollbars } from "./scrollbars.ts";

export function openWindow<Props extends Record<string, unknown>>(content: Component<Props>, props: Props): void {
  guardDoubleClicks();
  overlayScrollbars();
  unfoldExpanders();
  mount(content, { target: document.body, props });
}
