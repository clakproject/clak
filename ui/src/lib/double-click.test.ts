import assert from "node:assert/strict";
import { test } from "node:test";
import { guardDoubleClicks } from "./double-click.ts";

const page = new EventTarget();
Object.assign(globalThis, { addEventListener: page.addEventListener.bind(page) });
guardDoubleClicks();

const button = () => {
  const node = { closest: (what: string) => (what.includes("button") ? node : null) };
  return node;
};
/// Whether a click at that moment and place reaches the button.
function reaches(on: object, timeStamp: number, clientX = 50, pointer = true): boolean {
  if (pointer) page.dispatchEvent(new Event("pointerdown"));
  const click = new Event("click", { cancelable: true });
  for (const [name, value] of Object.entries({ target: on, timeStamp, clientX, clientY: 50 })) Object.defineProperty(click, name, { value });
  return page.dispatchEvent(click);
}

test("the second click of a double click doesn't reach a button that took the place of the first", () => {
  const [approve, under] = [button(), button()];
  assert.equal(reaches(approve, 1000), true);
  assert.equal(reaches(under, 1190), false);
  assert.equal(reaches(under, 1380), false, "nor does a third");
  assert.equal(reaches(under, 2000), true);
});

test("the same button, another place and the keyboard are free", () => {
  const [one, two] = [button(), button()];
  assert.equal(reaches(one, 5000), true);
  assert.equal(reaches(one, 5100), true);
  assert.equal(reaches(two, 5200, 90), true);
  assert.equal(reaches(one, 5250, 90, false), true);
});
