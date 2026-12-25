import assert from "node:assert/strict";
import { test } from "node:test";
import { argument, contents, payload, toneOf } from "./calls.ts";

test("short arguments stay inline, long text and JSON get their own block", () => {
  assert.deepEqual(argument("42"), { block: false, mono: false, text: "42" });
  assert.deepEqual(argument(null), { block: false, mono: true, text: "null" });
  assert.equal(argument("x".repeat(80)).block, false);
  assert.equal(argument("x".repeat(81)).block, true);
  assert.equal(argument("a\nb").block, true);
  assert.deepEqual(argument(' {"x":1} '), argument({ x: 1 }));
  assert.equal(argument("{bad json").text, "{bad json");
});

test("one reply or many, media by size, the rest as text or pretty JSON", () => {
  assert.deepEqual(contents(null), []);
  assert.deepEqual(contents("one"), ["one"]);
  assert.deepEqual(contents([1, 2]), [1, 2]);
  assert.deepEqual(payload({ type: "text", text: "[1]" }), { media: false, mono: true, text: "[\n  1\n]" });
  assert.deepEqual(payload("hello"), { media: false, mono: false, text: "hello" });
  assert.deepEqual(payload({ type: "image", mimeType: "image/png", data: "2 KB" }), { media: true, text: "Image · image/png · 2 KB" });
  assert.equal(payload({ type: "audio" }).text, "Audio · unknown type · ");
  assert.equal(payload({ other: 42 }).text, '{\n  "other": 42\n}');
  assert.deepEqual([toneOf("ok"), toneOf("interrupted"), toneOf("closed")], ["ok", "warn", "err"]);
});
