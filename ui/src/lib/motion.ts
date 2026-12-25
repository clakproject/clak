// Motion, as WinUI and AppKit move: what arrives decelerates into place. None when the system
// asks for less. Web Animations, not classes: the markup stays the same.
import type { Attachment } from "svelte/attachments";
import { mac } from "./platform.ts";

const still = matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = (): boolean => still.matches;

/// A duration or a curve of clak.css.
const motion = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/// What arrives: it rises into place as it appears.
export function enter(node: Element, { rise = 8, delay = 0, time = "--arrive" }: { rise?: number; delay?: number; time?: "--arrive" | "--normal" } = {}): void {
  if (still.matches) return;
  node.animate([{ opacity: 0, transform: `translateY(${rise}px)` }, { opacity: 1, transform: "none" }], {
    easing: motion("--ease"), fill: "backwards", duration: parseFloat(motion(time)), delay,
  });
}

/// A page that takes the place of another.
export const enterPage = (node: Element): void => enter(node, { rise: mac ? 6 : 12 });
/// What an expander or a group held.
export const unfold = (node: Element): void => enter(node, { rise: -6, time: "--normal" });

/// `{@attach entering()}`: the element arrives when it is drawn.
export const entering = (options?: Parameters<typeof enter>[1]): Attachment => (node) => enter(node, options);

/// Whether the node, or what holds it, is already arriving: then its content needn't.
function arriving(node: Element): boolean {
  for (let n: Element | null = node; n; n = n.parentElement) if (n.getAnimations().some((a) => a.playState === "running")) return true;
  return false;
}

/// `{@attach arrivals}` on what holds lists of rows with a `data-id`: the rows new in a list
/// already on screen (an agent that connects, a program allowed) arrive one after the other.
/// Many at once is another list (a filter, another page): it is just there, as is a list drawn
/// for the first time. The lists are drawn with a key, or a row that moves would be a new one.
export const arrivals: Attachment = (container) => {
  const rows = () => [...container.querySelectorAll<HTMLElement>("[data-id]")];
  const ids = () => new Set(rows().map((n) => n.dataset.id));
  let before = ids();
  let drawn = container.childElementCount > 0;
  const observer = new MutationObserver(() => {
    const fresh = drawn && !arriving(container) ? rows().filter((n) => !before.has(n.dataset.id)) : [];
    before = ids();
    drawn = container.childElementCount > 0;
    const outer = fresh.filter((n) => !fresh.some((m) => m !== n && m.contains(n)));
    if (outer.length <= 3) outer.forEach((n, i) => enter(n, { rise: 6, delay: i * 40 }));
  });
  observer.observe(container, { childList: true, subtree: true });
  return () => observer.disconnect();
};

/// An expander (<details>) opened by hand: what it holds drops into place. One that is drawn
/// open is just there. Once per window (window.ts).
export function unfoldExpanders(): void {
  document.addEventListener("click", (e) => {
    const summary = e.target instanceof Element ? e.target.closest("summary") : null;
    const details = summary?.parentElement;
    if (!(details instanceof HTMLDetailsElement)) return;
    requestAnimationFrame(() => {
      if (details.open) for (const child of details.children) if (child !== summary) unfold(child);
    });
  });
}
