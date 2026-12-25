import assert from "node:assert/strict";
import { test } from "node:test";
import { counter } from "./elapsed.ts";

test("time goes on by itself, whatever the clock says, and through a sleep", () => {
  let [count, clock] = [1000, 5_000_000];
  const elapsed = counter(() => count, () => clock);
  const start = elapsed();
  const passes = (ms: number, more = 0) => ((count += ms), (clock += ms + more), elapsed() - start);
  assert.equal(passes(500, 1), 500);
  // Set back: nothing comes back.
  assert.equal(passes(500, -60_000), 1000);
  assert.equal(passes(500), 1500);
  // Asleep for a minute: the count stood still.
  assert.equal(passes(0, 60_000), 61_500);
  assert.equal(passes(500), 62_000);
});
