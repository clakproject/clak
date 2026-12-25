// Where and when a press began: with the mouse, a finger or a key. A click comes at its end, and
// goes to the button that is there then, even if the press began on another one, or while this
// one was off.

interface Press {
  /// Null when the browser didn't say where it began: it's silent over a button that is off.
  on: Node | null;
  at: number;
}

/// Follows the presses of `page` (the window). What it returns says, in a button's click, whether
/// the press began on that button, and not before `since` (as `performance.now()` counts). A
/// click without a press, as a screen reader's, is always the button's own.
export function presses(page: EventTarget): (click: MouseEvent, since?: number) => boolean {
  let press: Press | null = null;
  const begins = (e: Event) => (press = { on: e.target as Node, at: e.timeStamp });
  /// It goes on, or ends, and nobody saw it begin.
  const unseen = () => (press ??= { on: null, at: 0 });
  const key = (act: (e: KeyboardEvent) => void) => (e: Event) => {
    if (["Enter", " "].includes((e as KeyboardEvent).key)) act(e as KeyboardEvent);
  };
  const first = { capture: true };
  page.addEventListener("pointerdown", begins, first);
  page.addEventListener("pointerup", unseen, first);
  page.addEventListener("pointercancel", () => (press = null), first);
  page.addEventListener("keydown", key((e) => (e.repeat ? unseen() : begins(e))), first);
  page.addEventListener("keyup", key(() => {
    const ended = unseen();
    // The click of the space bar comes with this event, before any timer.
    setTimeout(() => { if (press === ended) press = null; });
  }), first);
  // Over, once the button has had its click.
  page.addEventListener("click", () => (press = null));
  return (click, since = 0) => !press || (press.at >= since && !!press.on && (click.currentTarget as Node).contains(press.on));
}
