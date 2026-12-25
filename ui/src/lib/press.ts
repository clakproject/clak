// Where a press began. The click of a finger goes to what is under it when it lifts: a button
// that took another's place meanwhile would take a press meant for that one.

/// Follows the presses of `page` (the window). What it returns says, in a button's click, whether
/// the press began on that button; a click without a press (the keyboard, a screen reader) is
/// always its own.
export function presses(page: EventTarget): (click: MouseEvent) => boolean {
  let began: Node | null = null;
  page.addEventListener("pointerdown", (e) => (began = e.target as Node), { capture: true });
  // Over, once the button has had its click.
  page.addEventListener("click", () => (began = null));
  return (click) => click.detail === 0 || !began || (click.currentTarget as Node).contains(began);
}
