import assert from "node:assert/strict";
import { test } from "node:test";
import { latest } from "./latest.ts";

test("only the last question's answer counts", () => {
  const turn = latest();
  const first = turn.next();
  const second = turn.next();
  assert.equal(first(), false);
  assert.equal(second(), true);
  turn.skip();
  assert.equal(second(), false);
});
