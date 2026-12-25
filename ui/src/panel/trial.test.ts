import assert from "node:assert/strict";
import { test } from "node:test";
import { tool } from "../lib/describe.ts";
import { shownValue, trialOutput, tryArguments } from "./trial.ts";

const { parameters } = tool({
  name: "test", digest: "version", description: "",
  input_schema: { required: ["text"], properties: {
    text: { type: "string" }, n: { type: "number" }, yes: { type: "boolean" }, items: { type: "array" }, options: { type: "object" },
    mode: { enum: ["hello", 3, null] }, str: { enum: ["true"], type: "string" }, optional: { type: "string" },
  } },
});
const args = (values: Record<string, string>) => tryArguments(parameters, new Map(Object.entries(values)));

test("trial fields keep the command's types and omit empty optional arguments", () => {
  const values = { text: " hi ", n: "1.25", yes: "false", items: "[2]", options: '{"n":3}', mode: "null", str: "true", optional: " " };
  assert.deepEqual({ ...args(values) }, { text: "hi", n: 1.25, yes: false, items: [2], options: { n: 3 }, mode: null, str: "true" });
  assert.equal(args({ text: "1", mode: "3" }).mode, 3);
  assert.equal(args({ text: "1", mode: "hello" }).mode, "hello");
});

test("an invalid trial names the field, before any request", () => {
  assert.throws(() => args({ text: " " }), { message: "text is required." });
  assert.throws(() => args({ text: "ok", n: "Infinity" }), { message: "n isn't a number." });
  assert.throws(() => args({ text: "ok", items: "[" }), { message: "items isn't valid JSON." });
});

test("a choice that the definition no longer has is neither shown nor sent", () => {
  const values = { text: "ok", mode: "draft", yes: "maybe" };
  assert.deepEqual({ ...args(values) }, { text: "ok" });
  const shown = parameters.map((p) => [p.name, shownValue(p, new Map(Object.entries(values)))]);
  assert.deepEqual(shown.filter(([, value]) => value), [["text", "ok"]]);
});

test("a trial shows text as it is and everything else as JSON", () => {
  assert.equal(trialOutput(null), "");
  assert.equal(trialOutput({ type: "text", text: "one" }), "one");
  assert.equal(trialOutput([{ type: "text", text: "one" }, "two", 3]), 'one\n\n"two"\n\n3');
});
