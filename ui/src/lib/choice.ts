// The buttons that decide something. A press answers what the user saw when it began: the page may
// have changed since, under the pointer or under the focus, or while the browser was busy and the
// press waited. So a press counts only if, when it really happened, its button
// - said the same: what it does, and to what;
// - worked;
// - had been on screen for a moment, there where it was pressed. A second click of a double click
//   isn't for what the first one uncovered.
// With the keyboard it is the focus that must have been there, unless the user moved it.
//
// A button that moves is judged only at the point pressed: a line more above it, or the pointer
// still on it, changes nothing, and nothing else needs to stand still. The keyboard and a screen
// reader don't aim at a point: they work also while it moves.
import type { Attachment } from "svelte/attachments";

/// The moment, in milliseconds: more than a double click, less than it takes to read and aim.
export const SETTLE = 700;

export interface Choice {
  /// What a click does, and to what: the action, the state it starts from, the version on screen.
  /// With another one it is another choice, also on the same button. Compared as JSON.
  is: unknown;
  /// Whether it can be chosen now. The button's look is its own matter.
  works?: boolean;
  /// `SETTLE`, or less: 0 for what only takes away, which is always safe and must be quick.
  settle?: number;
}

/// `{@attach choice({ is, works, settle })}`, on the button, the link, or the label of a switch: a
/// click that doesn't count stops there, before any `onclick`, and does nothing.
export function choice(shown: Choice): Attachment<HTMLElement> {
  return (node) => {
    follow();
    // Attached again at each change: it is still the same button.
    const button = known.get(node) ?? new Button(node);
    known.set(node, button);
    button.show(shown);
    buttons.add(button);
    node.addEventListener("click", button.clicked, { capture: true });
    return () => {
      buttons.delete(button);
      node.removeEventListener("click", button.clicked, { capture: true });
    };
  };
}

/// When something was painted, as `performance.now()` and the events count. Until then, never.
interface Moment { at: number }
const LONG_AGO: Moment = { at: -Infinity };

let coming: Moment | undefined;
/// When what changes now will be on screen: a press before that was for what was there.
function painted(): Moment {
  if (coming) return coming;
  const moment: Moment = (coming = { at: Infinity });
  requestAnimationFrame(() => {
    coming = undefined;
    setTimeout(() => (moment.at = performance.now()));
  });
  return moment;
}

interface Point { x: number; y: number }
interface Box { left: number; top: number; right: number; bottom: number }
const holds = (box: Box, { x, y }: Point) => x >= box.left - 1 && x <= box.right + 1 && y >= box.top - 1 && y <= box.bottom + 1;
/// Less than a pixel apart is the same place.
const same = (a: Box, b: Box) => Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.right - b.right) < 1 && Math.abs(a.bottom - b.bottom) < 1;
const empty = (box: Box) => box.right <= box.left || box.bottom <= box.top;
const shift = ({ left, top, right, bottom }: Box, { x, y }: Point): Box => ({ left: left - x, top: top - y, right: right - x, bottom: bottom - y });

/// What scrolls, and how far the user took it in all. Read when the buttons are looked at: a scroll
/// by itself costs nothing, however many they are.
const scrolled = new Map<Element, { at: Point; end: number; byHand: Point }>();
function readScrolls(): void {
  for (const [node, was] of scrolled) {
    if (!node.isConnected) {
      scrolled.delete(node);
      continue;
    }
    const at = { x: node.scrollLeft, y: node.scrollTop };
    const end = node.scrollHeight - node.clientHeight;
    // The page got shorter than where it was: the browser took it to the end, not the user.
    const pushed = at.y < was.at.y && end < was.end && at.y >= end - 1;
    if (!pushed) was.byHand = { x: was.byHand.x + at.x - was.at.x, y: was.byHand.y + at.y - was.at.y };
    Object.assign(was, { at, end });
  }
}
const scrolls = (node: Element | null) => {
  if (node && !scrolled.has(node)) scrolled.set(node, { at: { x: 0, y: 0 }, end: 0, byHand: { x: 0, y: 0 } });
};
function scrolledFor(button: Element): Point {
  const sum = { x: 0, y: 0 };
  for (const [node, { byHand }] of scrolled) {
    if (!node.contains(button)) continue;
    sum.x += byHand.x;
    sum.y += byHand.y;
  }
  return sum;
}

/// Whether it is in a bar that stays in sight while the page scrolls, until its place comes.
function sticks(button: Element): boolean {
  for (let node: Element | null = button; node; node = node.parentElement) {
    if (getComputedStyle(node).position === "sticky") return true;
  }
  return false;
}
/// How much of a movement a scroll explains: the same way, and no further.
const explained = (moved: number, scroll: number) => Math.max(Math.min(scroll, 0), Math.min(Math.max(scroll, 0), moved));

class Button {
  readonly node: HTMLElement;
  says = "";
  private works = false;
  private settle = SETTLE;
  /// Since when it says this, and since when it works.
  private said = LONG_AGO;
  private worked = LONG_AGO;
  /// Where it is, since when, and how far it had been scrolled.
  private box: Box | undefined;
  private there = LONG_AGO;
  private scroll: Point = { x: 0, y: 0 };
  /// Where it was, and until when.
  private was: { box: Box; until: Moment }[] = [];

  constructor(node: HTMLElement) {
    this.node = node;
  }

  show({ is, works = true, settle = SETTLE }: Choice): void {
    const says = JSON.stringify(is);
    if (says !== this.says) this.said = painted();
    if (works && !this.works) this.worked = painted();
    Object.assign(this, { says, works, settle });
  }

  /// Where it is now. `byHand`: the user moved it, and knows where it went.
  look(byHand: boolean): void {
    const { left, top, right, bottom } = this.node.getBoundingClientRect();
    const box = { left, top, right, bottom };
    const now = performance.now();
    // A place never painted wasn't one: from the one before.
    if (this.there.at > now && this.was.at(-1)?.until === this.there) {
      this.box = this.was.pop()!.box;
      this.there = LONG_AGO;
    }
    const old = this.box;
    const [before, scroll] = [this.scroll, scrolledFor(this.node)];
    this.scroll = scroll;
    // The browser may scroll a page to keep it still, when something comes above.
    if (old && same(old, box)) return;
    this.box = box;
    if (!old) return;
    if (empty(old)) {
      // It was hidden.
      this.said = painted();
      this.was = [];
      return;
    }
    // Where it was goes along with what the user did.
    const moved = { x: old.left - left, y: old.top - top };
    let by = byHand ? moved : { x: scroll.x - before.x, y: scroll.y - before.y };
    if (!same(shift(old, by), box) && sticks(this.node)) by = { x: explained(moved.x, by.x), y: explained(moved.y, by.y) };
    const from = shift(old, by);
    // None older than any press still to come.
    this.was = this.was.filter(({ until }) => until.at > now - 10_000).map((w) => ({ ...w, box: shift(w.box, by) }));
    if (same(from, box)) return;
    this.there = painted();
    this.was = [...this.was.filter((w) => !same(w.box, from)), { box: from, until: this.there }];
  }

  /// Whether what happened at `at`, at that point or with that focus, was for this choice.
  meant(at: number, on: { point?: Point; focused?: Moment }): boolean {
    const before = at - this.settle;
    if (!this.works || this.worked.at > at || this.said.at > before) return false;
    if (on.focused && on.focused.at > before) return false;
    const { point } = on;
    return !point || !!this.box && holds(this.box, point) && this.was.every(({ box, until }) => until.at <= before || holds(box, point));
  }

  readonly clicked = (click: MouseEvent): void => {
    const pointed = byPointer(click);
    const press = pointed ? pointer : key;
    // Without a press it is a screen reader's, or the like: it happened now.
    const counts = press ? this.works && press.on === this && press.says === this.says
      : this.meant(click.timeStamp, pointed ? { point: { x: click.clientX, y: click.clientY } } : {});
    if (counts) return;
    click.preventDefault();
    click.stopImmediatePropagation();
  };
}

const known = new WeakMap<EventTarget, Button>();
/// Those on the page.
const buttons = new Set<Button>();
function buttonOf(target: EventTarget | null): Button | undefined {
  for (let node = target as Element | null; node; node = node.parentElement) {
    const button = known.get(node);
    if (button) return button;
  }
  return undefined;
}

/// A press going on, or whose click may still come: the button it was for, and what that said.
interface Press { on?: Button; says?: string }
let pointer: Press | undefined;
let key: Press | undefined;
/// The click comes with the end of a press or, from a finger, a moment later. After that the press
/// leaves nothing behind: the next click may be a screen reader's.
const LATE_CLICK = 500;

const begun = (button: Button | undefined, counts: boolean | undefined): Press => (button && counts ? { on: button, says: button.says } : {});
/// The clicks of the keyboard and of a screen reader have no count and no pointer.
const byPointer = (click: MouseEvent): boolean => click.detail > 0 || !!(click as Partial<PointerEvent>).pointerType;
const isPress = (e: KeyboardEvent): boolean => e.key === "Enter" || e.key === " ";

/// What has the focus, and since when. When the user moved it, they know where it is.
let focus: { on: EventTarget | null; since: Moment } = { on: null, since: LONG_AGO };

let following = false;
/// Follows the window's presses, its focus, and where its buttons are.
function follow(): void {
  if (following) return;
  following = true;
  const on = <K extends keyof WindowEventMap>(type: K, act: (e: WindowEventMap[K]) => void) =>
    addEventListener(type, act, { capture: true, passive: true });

  let byHand = false;
  let moving = false;
  /// At each change of the page: about a millisecond with 900 buttons.
  const look = () => {
    readScrolls();
    for (const button of buttons) button.look(byHand);
    if (moving) return;
    // What slides into place moves without a change in the page: once there, again.
    const sliding = document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity);
    if (!sliding.length) return;
    moving = true;
    void Promise.allSettled(sliding.map((a) => a.finished)).then(() => {
      moving = false;
      look();
    });
  };
  const lookByHand = () => {
    byHand = true;
    look();
    byHand = false;
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  scrolls(document.scrollingElement);
  on("scroll", ({ target }) => scrolls(target instanceof Element ? target : null));
  on("resize", lookByHand);
  // An error that goes away as the user types makes the page shorter: they know. The change comes
  // before any timer.
  on("input", () => {
    byHand = true;
    setTimeout(() => (byHand = false));
  });

  /// The user is moving the focus: so is what follows before any timer.
  let moves = false;
  const movesFocus = () => {
    moves = true;
    setTimeout(() => (moves = false));
  };
  on("focusin", ({ target }) => {
    // Back where it was, after its row moved or the window came back.
    if (target !== focus.on) focus = { on: target, since: moves ? LONG_AGO : painted() };
  });
  on("mousedown", movesFocus);

  on("pointerdown", (e) => {
    if (!e.isPrimary || e.button) return;
    look();
    const button = buttonOf(e.target);
    pointer = begun(button, button?.meant(e.timeStamp, { point: { x: e.clientX, y: e.clientY } }));
  });
  on("pointerup", (e) => {
    if (!e.isPrimary || e.button) return;
    // Over a button that is off the browser may tell only the end.
    const ended = (pointer ??= {});
    setTimeout(() => { if (pointer === ended) pointer = undefined; }, LATE_CLICK);
  });
  on("pointercancel", () => (pointer = undefined));

  on("keydown", (e) => {
    if (!isPress(e)) return movesFocus();
    moves = false;
    if (e.repeat) {
      // Held down, Enter clicks each time, and has answered once. The space bar clicks at its end.
      if (e.key === "Enter" || !key) key = {};
      return;
    }
    const button = buttonOf(e.target);
    const focused = e.target === focus.on ? focus.since : LONG_AGO;
    key = begun(button, button?.meant(e.timeStamp, { focused }));
  });
  on("keyup", (e) => {
    if (!isPress(e)) return;
    // The click of the space bar comes with this event.
    const ended = key;
    setTimeout(() => { if (key === ended) key = undefined; });
  });
  on("blur", (e) => { if (e.target === window) key = undefined; });

  on("click", (e) => {
    moves = false;
    if (!byPointer(e)) return;
    if (!pointer) look();
    // Its press is over once the click has been everywhere, the control of a label included.
    const done = pointer;
    setTimeout(() => { if (pointer === done) pointer = undefined; });
  });
}
