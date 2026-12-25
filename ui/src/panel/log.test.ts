import assert from "node:assert/strict";
import { test } from "node:test";
import type { LogLine } from "../lib/hub-data.ts";
import { choices, pickRow } from "./log.ts";

const line = (text: string, agent?: string): LogLine => ({ text, agent, kind: "info", ts: 1 });

test("filters retain their chosen value when the log rolls over", () => {
  const rows = [line("connected", "Two"), line("asked", "Two"), line("opened")];
  assert.deepEqual(choices(rows, "agent", "One"), ["One", "Two"]);
  assert.deepEqual(choices(rows, "agent", "Two"), ["Two"]);
  assert.deepEqual(choices(rows, "program", ""), []);
});

test("Windows ranges use visible rows and retain their anchor until the next click", () => {
  const a = line("opened"), b = line("opened"), c = line("asked"), d = line("answered"), e = line("closed");
  const rows = [a, b, d, e];
  const picked = new Set([c]);
  const anchor = pickRow(rows, d, picked, -1, { ctrlKey: true, shiftKey: false });
  assert.deepEqual([...picked], [c, d]);
  assert.equal(pickRow(rows, a, picked, anchor, { ctrlKey: true, shiftKey: true }), anchor);
  assert.deepEqual([...picked], [c, d, a, b]);
  assert.equal(pickRow(rows, e, picked, anchor, { ctrlKey: false, shiftKey: true }), anchor);
  assert.deepEqual([...picked], [d, e]);
  assert.equal(pickRow(rows, e, picked, anchor, { ctrlKey: true, shiftKey: false }), 3);
  assert.deepEqual([...picked], [d]);
  assert.equal(pickRow(rows, a, picked, -1, { ctrlKey: false, shiftKey: true }), 0);
  assert.deepEqual([...picked], [a]);
});
