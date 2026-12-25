import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormField } from "../hub-data.ts";
import { contentOf, destructive, halfway, labels, rowOf, toLocal, withOffset, type QuestionData } from "./answer.ts";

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
    { ...about, name: "number", kind: "number", integer: false, minimum: null, maximum: null, default: "0.5" },
    { ...about, name: "id", kind: "number", integer: true, minimum: null, maximum: null, default: "9007199254740993" },
    { ...about, name: "boolean", kind: "boolean", default: true },
    { ...about, name: "choice", kind: "choice", options, default: "b" },
    { ...about, name: "choices", kind: "choices", options, min_items: null, max_items: null, default: ["a", "b"] },
  ];
  assert.deepEqual(contentOf(fields.map(rowOf)), { text: "x", number: "0.5", id: "9007199254740993", boolean: true, choice: "b", choices: ["a", "b"] });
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

test("a date and time that nobody changed goes back as it came", () => {
  // The hour that comes twice when summer time ends, and what the control doesn't show.
  for (const value of ["2026-10-25T01:15:00Z", "2026-02-01T22:33:44.567Z", "2026-11-16T10:30:00+09:00"]) {
    const row = rowOf({ ...about, ...text, name: "when", format: "date-time", default: value });
    assert.deepEqual(contentOf([row]), { when: value });
    assert.deepEqual(contentOf([{ ...row, value: "2027-01-02T03:04" }]), { when: withOffset("2027-01-02T03:04") });
  }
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

test("the destructive commands are told by name, up to five", () => {
  const tool = (name: string, effect: "destructive" | "read-only" | null = "destructive") => ({ name, effect, description: "", note: null, changes: [], parameters: [] });
  const say = (kind: QuestionData["kind"], ...tools: QuestionData["tools"]) => destructive({ ...question, kind, tools });
  assert.equal(say("app", tool("a", null), tool("b", "read-only")), null);
  assert.equal(say("call", tool("wipe")), "Marked as destructive: it can delete or overwrite data.");
  assert.equal(say("app", tool("wipe"), tool("list", null)), "Marked as destructive: wipe. It can delete or overwrite data.");
  assert.equal(say("app", ..."abcdefg".split("").map((n) => tool(n))), "Marked as destructive: a, b, c, d, e and 2 more. They can delete or overwrite data.");
});

test("a field typed halfway is wrong in the hub's words", () => {
  const field = { ...about, ...text, name: "x", title: "Day" };
  assert.equal(halfway({ ...about, title: "Age", name: "x", kind: "number", integer: true, minimum: null, maximum: null }), "“Age” must be a number.");
  assert.equal(halfway({ ...field, format: "date" }), "“Day” must be a date (YYYY-MM-DD).");
  assert.equal(halfway({ ...field, format: "date-time" }), "“Day” must be a date and time.");
});
