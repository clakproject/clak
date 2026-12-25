import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { choice, SETTLE, type Choice } from "./choice.ts";

// What the module asks of the page, with the clock and the frames in hand.
let now = 0;
let frames: (() => void)[] = [];
let timers: { at: number; run: () => void }[] = [];
let moved: () => void;
const page = new EventTarget();
class Scroller extends EventTarget {}
Object.assign(globalThis, {
  window: page,
  Element: Scroller,
  document: { getAnimations: () => [] },
  getComputedStyle: ({ position = "static" }: { position?: string }) => ({ position }),
  addEventListener: page.addEventListener.bind(page),
  requestAnimationFrame: (run: () => void) => frames.push(run),
  setTimeout: (run: () => void, wait = 0) => timers.push({ at: now + wait, run }),
  MutationObserver: class {
    constructor(look: () => void) { moved = look; }
    observe() {}
  },
});
performance.now = () => now;

/// Time goes by, and the page is painted.
function wait(ms: number): void {
  now += ms;
  for (const run of frames.splice(0)) run();
  const due = timers.filter((t) => t.at <= now);
  timers = timers.filter((t) => t.at > now);
  for (const t of due) t.run();
}

interface Fake extends EventTarget { parentElement: null; box: { left: number; top: number; right: number; bottom: number }; getBoundingClientRect(): object }
let clicks = 0;
/// A button at `top`, 20 pixels high; `shows` is what `{@attach}` does at each change.
function button(is: unknown, more: Partial<Choice> = {}, top = 0) {
  const node = Object.assign(new EventTarget(), {
    parentElement: null, box: { left: 0, top, right: 100, bottom: top + 20 }, getBoundingClientRect() { return this.box; },
  }) as Fake;
  let detach: void | (() => void);
  const shows = (is: unknown, more: Partial<Choice> = {}) => {
    detach?.();
    detach = choice({ is, ...more })(node as unknown as HTMLElement);
  };
  shows(is, more);
  return { node, shows, at: (y: number) => { node.box = { left: 0, top: y, right: 100, bottom: y + 20 }; moved(); } };
}

/// First the window sees it, then the button. `onclick` comes last, if it comes.
function say(type: string, node: object, more: object = {}): void {
  const all = { target: node, timeStamp: now, isPrimary: true, button: 0, clientX: 50, clientY: 10, detail: 0, ...more };
  const event = (): Event => Object.defineProperties(new Event(type, { cancelable: true }), Object.fromEntries(Object.entries(all).map(([k, value]) => [k, { value }])));
  page.dispatchEvent(event());
  if (type === "click") (node as EventTarget).dispatchEvent(event()) && clicks++;
}
type Fakes = ReturnType<typeof button>;
const press = ({ node }: Fakes, more: object = {}) => {
  say("pointerdown", node, more);
  say("pointerup", node, more);
  say("click", node, { detail: 1, ...more });
};
const enter = ({ node }: Fakes, more: object = {}) => {
  say("keydown", node, { key: "Enter", ...more });
  say("click", node, more);
  say("keyup", node, { key: "Enter", ...more });
};
/// How many clicks counted meanwhile.
const counted = (act: () => void): number => {
  const before = clicks;
  act();
  return clicks - before;
};

beforeEach(() => wait(10_000));

test("mouse, keyboard and a click without a press count at the first try", () => {
  const it = button("a");
  wait(20);
  wait(SETTLE);
  for (const act of [() => press(it), () => enter(it), () => say("click", it.node)]) {
    assert.equal(counted(act), 1);
    wait(1);
  }
});

test("what has just appeared doesn't take the second click of a double click", () => {
  const it = button("a");
  wait(20);
  wait(190);
  assert.equal(counted(() => press(it)), 0);
  wait(SETTLE);
  assert.equal(counted(() => press(it)), 1);
});

test("what only takes away works as soon as it is on screen", () => {
  const it = button("off", { settle: 0 });
  assert.equal(counted(() => press(it)), 0);
  wait(20);
  assert.equal(counted(() => press(it)), 1);
});

test("a press that waited is for what was on screen when it happened", () => {
  const it = button("v1");
  wait(20);
  wait(SETTLE);
  const then = now;
  it.shows("v2");
  wait(300);
  assert.equal(counted(() => press(it, { timeStamp: then })), 0);
  wait(1);
  assert.equal(counted(() => enter(it, { timeStamp: then })), 0);
  wait(SETTLE);
  assert.equal(counted(() => press(it)), 1);
});

test("a press held while the choice changes isn't for the new one", () => {
  const it = button(["ask", "approved"]);
  wait(20);
  wait(SETTLE);
  say("pointerdown", it.node);
  it.shows(["ask", "off"]);
  wait(2000);
  say("pointerup", it.node);
  assert.equal(counted(() => say("click", it.node, { detail: 1 })), 0);
});

test("a press begun while the button was off, or on another one, doesn't count", () => {
  const [it, other] = [button("a", { works: false }), button("b")];
  wait(20);
  wait(SETTLE);
  say("pointerdown", it.node);
  it.shows("a");
  wait(100);
  say("pointerup", it.node);
  assert.equal(counted(() => say("click", it.node, { detail: 1 })), 0);
  wait(1);
  // It was already there: once on, it works at once.
  assert.equal(counted(() => press(it)), 1);
  wait(1);
  say("pointerdown", other.node);
  say("pointerup", it.node);
  assert.equal(counted(() => say("click", it.node, { detail: 1 })), 0);
});

test("a button that moves counts where it already was, and everywhere for the keyboard", () => {
  const it = button("a", {}, 0);
  moved();
  wait(20);
  wait(SETTLE);
  it.at(8);
  wait(20);
  assert.equal(counted(() => press(it, { clientY: 15 })), 1);
  wait(1);
  assert.equal(counted(() => press(it, { clientY: 25 })), 0);
  wait(1);
  assert.equal(counted(() => enter(it)), 1);
  wait(SETTLE);
  assert.equal(counted(() => press(it, { clientY: 25 })), 1);
});

test("the user who scrolls knows where the button went; not when the page got shorter", () => {
  const list = Object.assign(new Scroller(), { scrollLeft: 0, scrollTop: 0, scrollHeight: 900, clientHeight: 400, isConnected: true, contains: () => true });
  const it = button("a", {}, 600);
  say("scroll", list);
  moved();
  wait(20);
  wait(SETTLE);
  list.scrollTop = 500;
  it.node.box = { left: 0, top: 100, right: 100, bottom: 120 };
  assert.equal(counted(() => press(it, { clientY: 110 })), 1);
  wait(20);
  // The browser takes it to the new end.
  Object.assign(list, { scrollTop: 300, scrollHeight: 700 });
  it.at(300);
  wait(20);
  assert.equal(counted(() => press(it, { clientY: 310 })), 0);
  wait(SETTLE);
  assert.equal(counted(() => press(it, { clientY: 310 })), 1);
  list.isConnected = false;
  moved();
});

test("a sticky bar may follow a scroll only in part; another button can't", () => {
  const list = Object.assign(new Scroller(), { scrollLeft: 0, scrollTop: 0, scrollHeight: 2000, clientHeight: 400, isConnected: true, contains: () => true });
  const [bar, row] = [button("a", {}, 380), button("b", {}, 380)];
  Object.assign(bar.node, { position: "sticky" });
  say("scroll", list);
  const to = (top: number, scrollTop = list.scrollTop) => {
    list.scrollTop = scrollTop;
    for (const { node } of [bar, row]) node.box = { left: 0, top, right: 100, bottom: top + 20 };
  };
  const both = (clientY: number) => [bar, row].map((it) => {
    wait(1);
    return counted(() => press(it, { clientY }));
  });
  const settles = () => {
    moved();
    wait(20);
    wait(SETTLE);
  };
  settles();
  // It let go of the edge half way.
  to(330, 100);
  assert.deepEqual(both(340), [1, 0]);
  settles();
  // Back at the edge, before the whole scroll.
  to(380, 0);
  assert.deepEqual(both(390), [1, 0]);
  settles();
  // The other way, or further: something else moved it.
  to(420, 100);
  assert.deepEqual(both(430), [0, 0]);
  settles();
  to(300, 200);
  settles();
  to(150, 250);
  assert.deepEqual(both(160), [0, 0]);
  settles();
  // Without a scroll.
  to(190);
  assert.deepEqual(both(200), [0, 0]);
  // The page got shorter, and the browser took it to the end.
  settles();
  Object.assign(list, { scrollHeight: 600 });
  to(230, 200);
  assert.deepEqual(both(240), [0, 0]);
  list.isConnected = false;
  moved();
});

test("a place never painted leaves no trace: the browser scrolls to keep the page still", () => {
  const it = button("a", {}, 0);
  moved();
  wait(20);
  wait(SETTLE);
  it.at(40);
  it.at(0);
  wait(20);
  assert.equal(counted(() => press(it)), 1);
  // Painted there: it did move.
  it.at(40);
  wait(20);
  it.at(0);
  wait(20);
  assert.equal(counted(() => press(it)), 0);
});

test("a focus moved by code doesn't take the Enter meant for another button; one moved by the user does", () => {
  const [one, two] = [button("a"), button("b")];
  wait(20);
  wait(SETTLE);
  say("focusin", two.node);
  wait(20);
  assert.equal(counted(() => enter(two)), 0);
  wait(SETTLE);
  assert.equal(counted(() => enter(two)), 1);
  // Its row moved, and it has the focus back.
  say("focusin", two.node);
  assert.equal(counted(() => enter(two)), 1);
  wait(1);
  say("keydown", two.node, { key: "Tab" });
  say("focusin", one.node);
  assert.equal(counted(() => enter(one)), 1);
});

test("a key held down answers once", () => {
  const it = button("a");
  wait(20);
  wait(SETTLE);
  say("keydown", it.node, { key: "Enter" });
  assert.equal(counted(() => say("click", it.node)), 1);
  wait(50);
  say("keydown", it.node, { key: "Enter", repeat: true });
  assert.equal(counted(() => say("click", it.node)), 0);
  say("keyup", it.node, { key: "Enter" });
});

test("the space bar held down answers when it is let go, on its own button", () => {
  const [it, other] = [button("a"), button("b")];
  wait(20);
  wait(SETTLE);
  for (const [on, times] of [[it, 1], [other, 0]] as const) {
    say("keydown", it.node, { key: " " });
    wait(500);
    say("keydown", on.node, { key: " ", repeat: true });
    say("keyup", on.node, { key: " " });
    assert.equal(counted(() => say("click", on.node)), times);
    wait(1);
  }
  // It went down where nobody saw it.
  say("keydown", it.node, { key: " ", repeat: true });
  say("keyup", it.node, { key: " " });
  assert.equal(counted(() => say("click", it.node)), 0);
  wait(1);
});

test("a press that isn't a choice's leaves nothing behind", () => {
  const [it, off] = [button("a"), button("b", { works: false })];
  wait(20);
  wait(SETTLE);
  for (const which of [1, 2]) {
    say("pointerdown", off.node, { button: which });
    say("pointerup", off.node, { button: which });
    assert.equal(counted(() => say("click", it.node, { detail: 1 })), 1);
    wait(1);
  }
  // It ended while the button was off, where the browser tells only the end.
  say("pointerup", off.node);
  assert.equal(counted(() => say("click", it.node)), 1);
  wait(500);
  assert.equal(counted(() => say("click", it.node, { detail: 1 })), 1);
});
