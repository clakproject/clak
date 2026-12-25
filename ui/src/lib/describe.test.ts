import assert from "node:assert/strict";
import { test } from "node:test";
import * as D from "./describe.ts";
import type { Connector, HubState, Resource } from "./hub-data.ts";

const NOW = new Date(2026, 9, 14, 12, 0, 0).getTime(); // October 14th, at noon
const before = (seconds: number) => NOW / 1000 - seconds;
const HOUR = 3600, DAY = 24 * HOUR;

const state = (more: Partial<HubState> = {}): HubState => ({
  type: "state", offline: false, broker: null, sessions: [], resources: [], grants: [], blocks: [], pending: [],
  apps: [], connectors: [], apis: [], commands: [], commands_error: null, ...more,
});

test("how long ago, in words up to a week and then as a date", () => {
  const said = (seconds: number) => D.ago(before(seconds), NOW);
  assert.equal(said(-5), "just now");
  assert.equal(said(44), "just now");
  assert.equal(said(60), "a minute ago");
  assert.equal(said(5 * 60), "5 min ago");
  assert.equal(said(HOUR), "an hour ago");
  assert.equal(said(3 * HOUR), "3 hours ago");
  assert.equal(said(25 * HOUR), "yesterday");
  // By the calendar, not by the hours: two nights ago, less than 48 hours.
  assert.equal(said(37 * HOUR), "2 days ago");
  assert.equal(said(7 * DAY), "Oct 7");
  assert.equal(said(365 * DAY), "Oct 14, 2025");
});

test("a moment says its day unless it is today", () => {
  assert.equal(D.when(before(HOUR), NOW), "11:00:00");
  assert.equal(D.when(before(13 * HOUR), NOW), "yesterday 23:00:00");
  assert.equal(D.when(before(2 * DAY), NOW), "Oct 12 12:00:00");
});

test("who connected, according to the system", () => {
  assert.equal(D.origin({ kind: "hub" }, null), "Clak itself");
  assert.equal(D.origin({}, null), "unidentified process");
  assert.equal(D.origin({ exe: "/opt/notes", signed: "valid", signer: "Notes Inc." }, null), "notes, signed by Notes Inc.");
  assert.equal(D.origin({ exe: "/usr/bin/python3", signed: "unsigned", signer: null }, "Notes"), "python3 (Python), unsigned (/usr/bin/python3); claims to be “Notes”");
  assert.equal(D.origin({ exe: "/opt/notes", signed: "invalid" }, null), "notes, INVALID SIGNATURE (/opt/notes)");
  assert.equal(D.origin({ kind: "connector", url: "http://example.com/mcp", secure: false, loopback: false }, null), "MCP server, http://example.com/mcp, unencrypted");
  assert.equal(D.origin({ kind: "connector", transport: "stdio", command: "npx notes" }, null), "MCP server, local program: npx notes");
});

test("a bypass for one agent leaves out Clak's own settings", () => {
  const broker = { pid: 1, since: 0, ws_port: 1, control: "", can_ask: true, bypass_permissions: false };
  const one = D.bypass(state({ broker: { ...broker, bypass: { scope: "session", session_id: "s1", until: before(-90) } } }), NOW)!;
  const resource = (origin: object) => ({ origin }) as Resource;
  assert.equal(one.left, "2 min left");
  assert.equal(one.covers("s1", resource({})), true);
  assert.equal(one.covers("s2", resource({})), false);
  assert.equal(one.covers("s1", resource({ kind: "hub" })), false);
  const all = D.bypass(state({ broker: { ...broker, bypass: { scope: "all", session_id: null, until: null } } }), NOW)!;
  assert.deepEqual([all.who, all.left, all.covers("s2", resource({ kind: "hub" }))], ["all agents", "Until Clak quits", true]);
  assert.equal(D.bypass(state(), NOW), null);
});

test("a full log loses its calls first, while they are more than half", () => {
  assert.equal(D.logToDrop([{}, { call_id: "1" }, { call_id: "2" }]), 1);
  assert.equal(D.logToDrop([{}, { call_id: "1" }]), 0);
});

test("the most used commands and the ones that fail the most", () => {
  const stats = [
    { tool: "b", calls: 4, errors: 3, seconds: 2 }, { tool: "a", calls: 4, errors: 0, seconds: 1 },
    { tool: "c", calls: 1, errors: 1, seconds: 0.2 }, { tool: "never", calls: 0, errors: 0, seconds: 0 },
  ];
  assert.deepEqual(D.mostUsed(stats).map((u) => u.tool), ["a", "b", "c"]);
  assert.deepEqual(D.mostFailing(stats).map((u) => u.tool), ["c", "b"]);
  assert.equal(D.usageLine(stats[0]!), "4 times · 3 errors · 500 ms on average");
  assert.equal(D.failureLine(stats[0]!), "3 errors out of 4 (75%)");
});

test("a command is read from whatever schema its program wrote", () => {
  const t = D.tool({
    name: "append", digest: "definition:destructive", description: "\n Adds a line.\nMore.",
    input_schema: {
      required: ["line", 3],
      properties: { limit: { type: "integer", default: 5 }, line: { type: ["string", "null"], description: " what " }, mode: { enum: ["a", 1] }, odd: null },
    },
  });
  assert.equal(t.summary, "Adds a line.");
  assert.equal(t.digest, "definition:destructive");
  assert.deepEqual(t.parameters.map((p) => [p.name, p.type, p.required, p.default]),
    [["line", "string | null", true, ""], ["limit", "integer", false, "5"], ["mode", "choice", false, ""], ["odd", null, false, ""]]);
  assert.deepEqual(t.parameters[2]!.choices, ["a", "1"]);
  assert.equal(D.usage("notes", t), "clak notes append --line VALUE [--limit N] [--mode VALUE] [--odd VALUE]");
  assert.deepEqual(D.tool({ name: "bare", digest: "version", description: "", input_schema: {} }).parameters, []);
});

test("a connector in one line", () => {
  const c: Connector = {
    id: "c", name: "Notes", url: "https://example.com", transport: "http", launch: null, env: [], enabled: true, auth: "oauth", has_token: true,
    signin_host: "id.example.com", state: "active", error: null, cli: "notes", command: null, resource_id: "r", tools: 2, since: 0, active_since: before(300), icon: null,
  };
  assert.equal(D.connectorState(c, NOW), "Connected 5 min ago · 2 commands · signed in at id.example.com");
  assert.equal(D.connectorState({ ...c, transport: "stdio", state: "unreachable", tools: 0 }, NOW), "Local program");
  assert.equal(D.connectorState({ ...c, auth: "token", has_token: false, state: "connecting", tools: 0 }, NOW), "No token");
  assert.equal(D.connectorState({ ...c, enabled: false }, NOW), "Hidden from agents");
});

test("only http to another computer is unencrypted", () => {
  assert.equal(D.unencrypted("http://example.com/mcp"), true);
  for (const url of ["https://example.com", "http://localhost:80", "http://127.0.0.2", "http://[::1]:9", "npx notes"]) assert.equal(D.unencrypted(url), false);
});

test("the programs by who owns their address, the ones on this computer first", () => {
  const groups = D.byDomain(["https://b.example.com", null, "https://a.example.com", "https://x.co.uk", "https://y.x.co.uk", "http://10.0.0.1:80"], (url) => url, "On this computer");
  assert.deepEqual(groups.map((g) => [g.key, g.title, g.items.length]),
    [["local", "On this computer", 1], ["10.0.0.1", "10.0.0.1", 1], ["example.com", "example.com", 2], ["x.co.uk", "x.co.uk", 2]]);
});
