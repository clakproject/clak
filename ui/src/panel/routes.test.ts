import assert from "node:assert/strict";
import { test } from "node:test";
import { destination, programView, statusView } from "./routes.ts";

test("the address of a tab and the place in it are separate", () => {
  assert.deepEqual(destination("status:history:g1"), { tab: "status", place: "history:g1" });
  assert.deepEqual(destination("programs:commands:app:abc"), { tab: "programs", place: "commands:app:abc" });
  assert.deepEqual(destination("settings:integration"), { tab: "settings", place: "integration" });
  assert.deepEqual(destination("settings:"), { tab: "settings", place: "" });
  assert.deepEqual(destination("log"), { tab: "log" });
  for (const address of ["", "unknown:history:g1"]) assert.deepEqual(destination(address), { tab: "status" });
});

test("permissions from the tray, calls from the log and incomplete addresses", () => {
  assert.deepEqual(statusView("history:g1"), { page: "history", id: "g1" });
  assert.deepEqual(statusView("call:g1:c1"), { page: "call", id: "g1", call: "c1" });
  for (const place of ["history:", "call:g1", "other"]) assert.deepEqual(statusView(place), { page: "overview" });
});

test("the program and its commands keep the whole key", () => {
  assert.deepEqual(programView("commands:mcp:one:two"), { page: "commands", key: "mcp:one:two" });
  assert.deepEqual(programView("program:app:abc"), { page: "program", id: "app:abc" });
  for (const filter of ["all", "apps", "mcp", "apis"]) assert.equal(programView(filter), filter);
  assert.equal(programView("other"), undefined);
});
