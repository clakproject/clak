import assert from "node:assert/strict";
import { test } from "node:test";
import { presses } from "./press.ts";

/// What the module needs of a button and of its events.
const button = () => {
  const node = { contains: (other: unknown) => other === node };
  return node;
};
const event = (type: string, target: object, detail = 1) => Object.defineProperties(new Event(type), {
  target: { value: target }, currentTarget: { value: target }, detail: { value: detail },
}) as MouseEvent;

test("a press counts only for the button it began on", () => {
  const page = new EventTarget();
  const mine = presses(page);
  const [old, other] = [button(), button()];
  page.dispatchEvent(event("pointerdown", old));
  assert.equal(mine(event("click", old)), true);
  assert.equal(mine(event("click", other)), false);
});

test("a click without a press is the button's own, also after a press elsewhere", () => {
  const page = new EventTarget();
  const mine = presses(page);
  const [old, other] = [button(), button()];
  assert.equal(mine(event("click", other)), true);
  page.dispatchEvent(event("pointerdown", old));
  assert.equal(mine(event("click", other, 0)), true);
  page.dispatchEvent(event("click", old));
  assert.equal(mine(event("click", other)), true);
});
