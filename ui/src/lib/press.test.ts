import assert from "node:assert/strict";
import { test } from "node:test";
import { presses } from "./press.ts";

/// What the module needs of a button and of its events.
const button = () => {
  const node = { contains: (other: unknown) => other === node };
  return node;
};
const event = (type: string, target: object, more: object = {}) => {
  const all = { target, currentTarget: target, ...more };
  return Object.defineProperties(new Event(type), Object.fromEntries(Object.entries(all).map(([k, value]) => [k, { value }]))) as MouseEvent;
};
const page = () => {
  const root = new EventTarget();
  return { mine: presses(root), say: (type: string, target: object, more?: object) => root.dispatchEvent(event(type, target, more)) };
};

test("a press counts only for the button it began on", () => {
  const { mine, say } = page();
  const [old, other] = [button(), button()];
  say("pointerdown", old);
  say("pointerup", other);
  assert.equal(mine(event("click", old)), true);
  assert.equal(mine(event("click", other)), false);
});

test("a click without a press is the button's own, also after a press elsewhere", () => {
  const { mine, say } = page();
  const [old, other] = [button(), button()];
  assert.equal(mine(event("click", other)), true);
  say("pointerdown", old);
  say("pointerup", old);
  say("click", old);
  assert.equal(mine(event("click", other), performance.now()), true);
});

test("a press that began too early doesn't count, whether the browser told it or not", () => {
  const { mine, say } = page();
  const it = button();
  say("pointerdown", it, { timeStamp: 100 });
  say("pointerup", it, { timeStamp: 300 });
  assert.equal(mine(event("click", it), 200), false);
  assert.equal(mine(event("click", it), 100), true);
  say("click", it);
  // Down over a button that was off: only the end is told.
  say("pointerup", it, { timeStamp: 300 });
  assert.equal(mine(event("click", it), 200), false);
});

test("a key held down answers once, and only where it went down", async () => {
  const { mine, say } = page();
  const [it, other] = [button(), button()];
  say("keydown", it, { key: "Enter", timeStamp: 100 });
  assert.equal(mine(event("click", it), 50), true);
  say("click", it);
  say("keydown", it, { key: "Enter", timeStamp: 200, repeat: true });
  assert.equal(mine(event("click", it), 50), false);
  say("keyup", it, { key: "Enter" });
  await new Promise((done) => setTimeout(done, 5));
  say("keydown", other, { key: " ", timeStamp: 300 });
  say("keyup", it, { key: " " });
  assert.equal(mine(event("click", it), 50), false);
  await new Promise((done) => setTimeout(done, 5));
  // Over: what a screen reader clicks now is its own. Other keys aren't presses.
  say("keydown", other, { key: "Tab" });
  assert.equal(mine(event("click", it), 50), true);
});
