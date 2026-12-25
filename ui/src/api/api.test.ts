import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiDraft, ApiEndpoint, ApiImport } from "../lib/app-data.ts";
import { changesOrigin, describedBy, matches, reread, row, saveLabel, serviceOf, tip } from "./api.ts";

const endpoint = (name: string, more: Partial<ApiEndpoint> = {}): ApiEndpoint => ({
  name, method: "GET", path: `/${name}`, description: null, parameters: [], body: null, body_schema: null,
  body_required: false, ...more,
});

test("an import may keep credentials on the same origin, including the default port", () => {
  const first = "https://example.test/first";
  assert.equal(changesOrigin(first, "https://EXAMPLE.test:443/second?query"), false);
  assert.equal(changesOrigin("", ""), false);
  assert.equal(changesOrigin("http://[::1]:8080/a", "http://[::1]:8080/b"), false);
  for (const other of [
    "https://other.example.test", "https://example.test:444", "http://example.test",
    "blob:https://example.test/id", "invalid",
  ]) {
    assert.equal(changesOrigin(first, other), true, other);
    assert.equal(changesOrigin(other, first), true, other);
  }
  assert.equal(changesOrigin(first, ""), true);
  assert.equal(changesOrigin("", first), false, "typed before any address");
});

const doc = (name: string, base_url: string, auth: Partial<ApiImport["auth"]> = {}) => ({
  name, base_url, auth: { kind: "bearer", name: null, authorization_url: null, token_url: null, scope: null, client_id: null, ...auth } as ApiImport["auth"],
});
const empty = () => serviceOf({ target: null, sign_in: false } as unknown as ApiDraft);

test("a document fills a new service, and another one writes over it but not over the user", () => {
  const a = doc("A", "https://a.test/v1");
  const first = describedBy(a, empty());
  assert.deepEqual([first.name, first.base_url, first.auth.kind], ["A", "https://a.test/v1", "bearer"]);
  const next = describedBy(doc("B", "https://b.test"), first, a);
  assert.deepEqual([next.name, next.base_url], ["B", "https://b.test"]);
  const mine = describedBy(doc("B", "https://b.test"), { ...first, name: "Mine", base_url: "https://mine.test" }, a);
  assert.deepEqual([mine.name, mine.base_url], ["Mine", "https://mine.test"]);
});

test("what was typed to sign in stays with its address", () => {
  const a = doc("A", "https://a.test/v1", { kind: "oauth-app", token_url: "https://id.test/token" });
  const typed = describedBy(a, empty());
  Object.assign(typed, { secret: "s", client_secret: "c" });
  typed.auth.client_id = "me";
  const kept = (d: ReturnType<typeof doc>) => { const s = describedBy(d, typed, a); return [s.secret, s.auth.client_id, s.client_secret]; };
  assert.deepEqual(kept(doc("A", "https://a.test/v2", { token_url: "https://id.test/other" })), ["s", "me", "c"]);
  assert.deepEqual(kept(doc("B", "https://b.test", { token_url: "https://id.test/token" })), ["", "", ""]);
  assert.deepEqual(kept(doc("A", "https://a.test/v1", { token_url: "https://other.test/token" })), ["s", "", ""]);
  assert.deepEqual(kept(doc("A", "https://a.test/v1", { token_url: "https://other.test/token", client_id: "new" })), ["s", "new", ""]);
  // Before any address it wasn't meant for another one.
  assert.equal(describedBy(a, { ...empty(), secret: "s" }).secret, "s");
});

test("the filter looks at the method, the path, the name and the description", () => {
  const r = row(endpoint("list_pets", { description: "Every animal" }), true);
  for (const filter of ["", "pets", "get", "/list", "animal"]) assert.ok(matches(r, filter), filter);
  assert.equal(matches(r, "ge"), false);
});

test("a row's tip lists what the command takes", () => {
  const whole = endpoint("add", { method: "POST", body: "json", body_required: true, description: "Adds one" });
  assert.equal(tip(whole), "POST /add\nAdds one\n--body  JSON, required");
  const named = endpoint("add", {
    body: "json",
    parameters: [{ name: "id", in: "body", type: "string", required: true, description: null, default: null, choices: null, schema: null }],
  });
  assert.equal(tip(named), "GET /add\n--id  string in body, required");
});

test("reading again keeps the choices and what was written by hand", () => {
  const before = [row(endpoint("a"), true), row(endpoint("b"), false), row(endpoint("mine"), false)];
  const after = reread(before, [endpoint("a"), endpoint("b"), endpoint("c")]);
  assert.deepEqual(after.map((r) => [r.endpoint.name, r.include]), [["a", true], ["b", false], ["c", false], ["mine", false]]);
  assert.equal(after[3], before[2]);
  assert.equal(new Set([...before, ...after].map((r) => r.id)).size, 6);
});

test("the button says what saving does", () => {
  assert.equal(saveLabel(true, "none", {}), "Add");
  assert.equal(saveLabel(true, "oauth", { needs_sign_in: true, unencrypted: true }), "Sign in and add, unencrypted");
  assert.equal(saveLabel(false, "oauth-app", { needs_sign_in: true }), "Get a token and save");
  assert.equal(saveLabel(false, "bearer", { unencrypted: true }), "Save");
});
