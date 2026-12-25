import assert from "node:assert/strict";
import { test } from "node:test";
import type { Found } from "../lib/app-data.ts";
import { choose, distinct, entries, locationOf, markAdded, target } from "./discovery.ts";

const address = (key: string, evidence: Found["evidence"], url: string): Found => ({
  key, source: "Client", name: key, evidence, transport: "http", url, token: evidence === "profile", added: null, hint: "", problem: null,
});

test("copies of an extension give one row without losing another source at the same address", () => {
  const extension = address("one", "bundle", "https://example.test/mcp");
  const other = address("two", "profile", "https://example.test/mcp");
  assert.deepEqual(distinct([extension, other, { ...extension }]), [extension, other]);
  assert.deepEqual(distinct([]), []);
});

test("a local MCP reply replaces a guess, and leaves the matching profile in place", () => {
  const app = address("app", "app", "http://localhost:9000");
  const profile = address("known", "profile", "http://localhost:9000/");
  const reply = address("reply", "verified", "http://localhost:9000/");
  const extra = address("extra", "verified", "http://localhost:9100/");
  assert.deepEqual(entries([app], [reply]), [reply]);
  assert.deepEqual(entries([app, profile], [reply, extra]), [extra, profile]);
  assert.deepEqual(entries([app, profile], []), [app, profile]);
});

test("one source of credentials per target, even under a different name", () => {
  const a = address("one", "profile", "https://example.test");
  const b = address("two", "bundle", "https://example.test/");
  const c = address("three", "profile", "https://example.test/mcp");
  const found = [a, b, c];
  const chosen = new Set([a.key, c.key]);
  choose(chosen, found, b, true);
  assert.deepEqual([...chosen], [c.key, b.key]);
  choose(chosen, found, c, false);
  assert.deepEqual([...chosen], [b.key]);
  markAdded(found, new Map([[b.key, { key: b.key, ok: true, name: "Saved", message: "" }]]));
  assert.deepEqual(found.map((f) => f.added), ["Saved", "Saved", null]);
});

test("a launch uses the program and arguments, not its variables", () => {
  const f: Found = {
    key: "a", source: "Client", evidence: "profile", added: null, name: "Test", hint: "", problem: null,
    transport: "stdio", program: "test server", args: ["--name", "", "a'b"], env: ["TOKEN"],
  };
  assert.equal(target(f), target({ ...f, env: [] }));
  assert.notEqual(target(f), target({ ...f, args: [] }));
  assert.equal(locationOf(f), '"test server" --name "" "a\'b"');
});
