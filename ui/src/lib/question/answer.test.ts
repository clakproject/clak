import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormField } from "../hub-data.ts";
import { contentOf, labels, rowOf, toLocal, withOffset, type QuestionData } from "./answer.ts";

const about = { title: "T", description: null, required: false, default: null };
const text = { kind: "text", min_length: null, max_length: 100, pattern: null, format: null } as const;
const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
const question: QuestionData = {
  id: "q1", kind: "use", title: "T", question: "Q?", who: [], what: [], tools: [], warning: null, note: "",
  arguments: [], choices: null, form: null, page: null,
};

test("the server's defaults go back as they came", () => {
  const fields: FormField[] = [
    { ...about, ...text, name: "text", default: "x" },
    { ...about, name: "number", kind: "number", integer: false, minimum: null, maximum: null, default: 0.5 },
    { ...about, name: "zero", kind: "number", integer: true, minimum: null, maximum: null, default: 0 },
    { ...about, name: "boolean", kind: "boolean", default: true },
    { ...about, name: "choice", kind: "choice", options, default: "b" },
    { ...about, name: "choices", kind: "choices", options, min_items: null, max_items: null, default: ["a", "b"] },
  ];
  assert.deepEqual(contentOf(fields.map(rowOf)), { text: "x", number: 0.5, zero: 0, boolean: true, choice: "b", choices: ["a", "b"] });
});

test("an empty field is left out, but a box says no", () => {
  const fields: FormField[] = [
    { ...about, ...text, name: "text" },
    { ...about, name: "number", kind: "number", integer: true, minimum: null, maximum: null },
    { ...about, name: "boolean", kind: "boolean" },
    { ...about, name: "choice", kind: "choice", options },
    { ...about, name: "choices", kind: "choices", options, min_items: null, max_items: null },
  ];
  assert.deepEqual(contentOf(fields.map(rowOf)), { boolean: false });
});

test("what the user typed goes as it is: the hub says whether it fits", () => {
  const email = rowOf({ ...about, ...text, name: "email", required: true, format: "email" });
  assert.deepEqual(contentOf([{ ...email, value: " no " }]), { email: " no " });
});

test("a field may have any name", () => {
  const content = contentOf(["__proto__", "constructor"].map((name) => rowOf({ ...about, ...text, name, default: "x" })));
  assert.deepEqual(Object.keys(content), ["__proto__", "constructor"]);
  assert.equal(JSON.stringify(content), '{"__proto__":"x","constructor":"x"}');
});

test("a local date and time goes with this computer's offset, and is the same moment", () => {
  const sent = withOffset("2026-11-16T10:30");
  assert.match(sent, /^2026-11-16T10:30:00[+-]\d\d:\d\d$/);
  assert.equal(new Date(sent).getTime(), new Date("2026-11-16T10:30").getTime());
  assert.match(withOffset("2026-11-16T10:30:15"), /^2026-11-16T10:30:15[+-]/);
  assert.equal(toLocal(sent), "2026-11-16T10:30");
  assert.equal(withOffset("later"), "later");
  assert.equal(toLocal("later"), "");
});

test("the buttons say what they do", () => {
  const field: FormField = { ...about, ...text, name: "text" };
  const page = { url: "https://a.b/", before: "https://", host: "a.b", after: "/", wait: true, warnings: [] };
  const scopes = [{ value: "once" as const, label: "This call only" }, { value: "approve" as const, label: "Every agent" }];
  const say = (more: Partial<QuestionData>, scope: "once" | "session" | "approve" = "once", waiting = false) =>
    Object.values(labels({ ...question, ...more }, scope, waiting)).join("/");
  assert.equal(say({}), "Allow/Deny");
  assert.equal(say({ kind: "change" }), "Apply/Cancel");
  assert.equal(say({ kind: "confirm", form: { fields: [] } }), "Confirm/Cancel");
  assert.equal(say({ kind: "confirm", form: { fields: [field] } }), "Send/Decline");
  assert.equal(say({ kind: "confirm", page }), "Open in browser/Decline");
  assert.equal(say({ kind: "confirm", page }, "once", true), "Continue/Cancel");
  const call = { kind: "call" as const, choices: { scopes, always: null, block: null } };
  assert.equal(say(call), "Allow once/Deny");
  assert.equal(say(call, "session"), "Allow session/Deny");
  assert.equal(say(call, "approve"), "Approve/Deny");
});
