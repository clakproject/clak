// The second click of a double click is for what was under the first one. When that one closed a
// question, or gave its place to another button, the click that comes right after isn't for what is
// there now: it does nothing.

/// The usual limit between the two clicks, in milliseconds, and how far apart they fall, in pixels.
const SOON = 500;
const NEAR = 8;

const control = (target: EventTarget | null): Element | null =>
  (target as Element | null)?.closest?.("label") ?? (target as Element | null)?.closest?.("button, a, input, select, textarea, summary") ?? null;

/// Once per page.
export function guardDoubleClicks(): void {
  let last = { on: null as Element | null, at: -Infinity, x: 0, y: 0 };
  // The keyboard's clicks have no press of the pointer, nor has the one a label passes on.
  let pressed = false;
  addEventListener("pointerdown", () => (pressed = true), { capture: true });
  addEventListener("click", (e) => {
    if (!pressed) return;
    pressed = false;
    const on = control(e.target);
    const again = e.timeStamp - last.at < SOON && Math.hypot(e.clientX - last.x, e.clientY - last.y) < NEAR;
    const elsewhere = again && on !== last.on;
    // A third click is still for the first one's.
    last = { on: elsewhere ? last.on : on, at: e.timeStamp, x: e.clientX, y: e.clientY };
    if (!elsewhere) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });
}
