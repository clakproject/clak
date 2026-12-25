import assert from "node:assert/strict";
import { test } from "node:test";
import type { HubState, LogLine } from "../lib/hub-data.ts";
import { progress } from "./first-run.ts";

const empty: HubState = {
  type: "state", offline: false, broker: null, sessions: [], resources: [], grants: [], blocks: [], pending: [],
  apps: [], connectors: [], apis: [], commands: [], commands_error: null,
};
const line: LogLine = { ts: 1, text: "Connected", kind: "info" };

test("only a new local hub needs first steps, and Clak's settings don't count as a program", () => {
  const withSettings = { ...empty, resources: [{ origin: { kind: "hub" } }] } as HubState;
  assert.deepEqual(progress(null, withSettings, []), { agent: false, program: false, call: false });
  for (const key of ["apps", "connectors", "apis", "commands"]) {
    assert.equal(progress(null, { ...empty, [key]: [{}] }, []), "over");
  }
  assert.equal(progress("over", empty, []), "over");
});

test("connections that came and went in the log still count when a program is added", () => {
  const first = progress(null, empty, [{ ...line, session_id: "s" }]);
  assert.deepEqual(first, { agent: true, program: false, call: false });
  const next = progress(first, { ...empty, resources: [{ origin: {} }] } as HubState, []);
  assert.deepEqual(next, { agent: true, program: true, call: false });
  assert.equal(progress(next, empty, [{ ...line, call_id: "c" }]), "over");
  assert.equal(progress(next, { ...empty, grants: [{ calls: 1 }] } as HubState, []), "over");
});
