import assert from "node:assert/strict";
import { test } from "node:test";
import type { HubState } from "../lib/hub-data.ts";
import { programsOf } from "./programs.ts";

test("programs count each saved entry and the remaining resources once, in age order within each kind", () => {
  const state = {
    apps: [{ key: "recent", since: 2 }, { key: "old", since: 1 }],
    connectors: [{ id: "c", resource_id: "r1", transport: "stdio" }],
    apis: [{ id: "a", resource_id: "r2", base_url: "https://example.test" }],
    resources: [
      { id: "own", origin: { kind: "hub" }, since: 1 },
      { id: "later", cache: "app:old", origin: {}, since: 6 },
      { id: "earlier", cache: "app:old", origin: {}, since: 3 },
      { id: "r1", origin: { kind: "connector" }, since: 2 },
      { id: "r2", origin: { kind: "connector", protocol: "rest" }, since: 4 },
      { id: "loose", origin: { kind: "connector", url: "https://other.test" }, since: 7 },
      { id: "app", origin: {}, since: 5 },
      { id: "api", origin: { kind: "connector", protocol: "rest" }, since: 8 },
    ],
  } as HubState;
  assert.deepEqual(programsOf(state).map((p) => [p.kind, p.id, p.url, p.connected.map((r) => r.id)]), [
    ["apps", "old", null, ["earlier", "later"]], ["apps", "recent", null, []], ["mcp", "c", null, ["r1"]],
    ["apis", "a", "https://example.test", ["r2"]], ["apps", "app", null, ["app"]],
    ["mcp", "loose", "https://other.test", ["loose"]], ["apis", "api", null, ["api"]],
  ]);
});
