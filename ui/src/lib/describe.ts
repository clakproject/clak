// The sentences with which the windows describe the hub's state and its replies. Here, and not
// where they are shown, because more than one place says them.
//
// `now` is in milliseconds, as Date.now() and `hub.now`: always given, so that a sentence with a
// time in it follows the clock. The hub's times are in seconds.
import type {
  Api, Connector, Effect, Grant, HistoryReply, HubState, Origin, Outcome, Resource, Session, ToolDefinition, ToolsReply,
} from "./hub-data.ts";
import { file, plural, runtime } from "./names.ts";

const pad = (n: number): string => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const sessionTitle = (s: Session): string => s.label || s.name || "agent";
export const sessionOf = (state: HubState, grant: Grant): Session | undefined =>
  state.sessions.find((s) => s.id === grant.session_id);
/// The agent name of a permission, or "an agent" if it has already gone.
export const agentOf = (state: HubState, grant: Grant): string => {
  const session = sessionOf(state, grant);
  return session ? sessionTitle(session) : "an agent";
};
export const resourceOf = (state: HubState, id: string): Resource | undefined => state.resources.find((r) => r.id === id);

/// A program with a window of its own, which can be brought to the front: one connected
/// from a process. MCP servers, APIs and Clak's settings have none.
export const showable = (r: Resource | undefined): boolean => !!r && !r.origin.kind && (r.origin.pid ?? 0) > 0;

/// The MCP server or REST API behind a resource, for its icon: `mcp:<id>` or `api:<id>`.
export const iconSource = (state: HubState, resourceId: string): string | null => {
  const c = state.connectors.find((x) => x.resource_id === resourceId);
  if (c) return `mcp:${c.id}`;
  const a = state.apis.find((x) => x.resource_id === resourceId);
  return a ? `api:${a.id}` : null;
};

// --- time -----------------------------------------------------------------------------------

/// How many calendar days before `now` the moment fell: 0 today, 1 yesterday.
const daysBefore = (epoch: number, now: number): number => {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((midnight(new Date(now)) - midnight(new Date(epoch * 1000))) / 86400000);
};

/// "just now", "5 min ago", "3 hours ago", "yesterday", "4 days ago"; past a week the date:
/// "Oct 12", with the year if it isn't this one.
export const ago = (epoch: number, now: number): string => {
  const s = now / 1000 - epoch;
  if (s < 45) return "just now";
  if (s < 90) return "a minute ago";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 5400) return "an hour ago";
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const day = daysBefore(epoch, now);
  if (day <= 1) return "yesterday";
  if (day < 7) return `${day} days ago`;
  const at = new Date(epoch * 1000);
  const year = at.getFullYear() === new Date(now).getFullYear() ? "" : `, ${at.getFullYear()}`;
  return `${MONTHS[at.getMonth()]} ${at.getDate()}${year}`;
};

export const clock = (epoch: number): string => {
  const at = new Date(epoch * 1000);
  return `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
};

/// A history row: "14:32:05", "yesterday 09:10:00", "Oct 12 18:00:00".
export const when = (epoch: number, now: number): string => {
  const at = new Date(epoch * 1000);
  const day = daysBefore(epoch, now);
  if (day === 0) return clock(epoch);
  if (day === 1) return `yesterday ${clock(epoch)}`;
  return `${MONTHS[at.getMonth()]} ${at.getDate()} ${clock(epoch)}`;
};

export const duration = (s: number): string => {
  if (s < 1) return `${Math.round(s * 1000)} ms`;
  if (s < 60) return `${Math.round(s * 10) / 10} s`;
  return `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
};

// --- agents and programs --------------------------------------------------------------------

const signature = (s: Session): string => {
  if (s.signed === "valid") return s.signer ? `Signed by ${s.signer}` : "Signed";
  if (s.signed === "invalid") return "INVALID SIGNATURE";
  if (s.signed === "unsigned") return "Unsigned";
  return "Signature can't be verified";
};

export const sessionDetail = (s: Session, now: number): string => `${signature(s)} · connected ${ago(s.since, now)}`;

/// The agent's process, for who wants to check: on hover.
export const sessionProcess = (s: Session): string => (s.exe ? `${s.exe} (pid ${s.pid})` : `pid ${s.pid}`);

/// The program and what is open in it: nothing for the second when it says the same.
export const nameParts = (r: Resource | undefined, fallback = "?"): { app: string; what: string } => {
  if (!r) return { app: fallback, what: "" };
  const { app, title } = r.resource;
  return { app, what: app.toLowerCase() === title.toLowerCase() ? "" : title };
};

export const resourceTitle = (r: Resource): string => `${r.resource.app} — ${r.resource.title}`;

/// Who connected, according to the operating system and not to the program.
export const origin = (o: Origin, publisher: string | null): string => {
  let text: string;
  if (o.kind === "hub") text = "Clak itself";
  else if (o.kind === "connector" && o.transport === "stdio") text = `MCP server, local program: ${o.command}`;
  else if (o.kind === "connector")
    text = `${o.protocol === "rest" ? "REST API" : "MCP server"}, ${o.url}${o.secure === false && o.loopback === false ? ", unencrypted" : ""}`;
  else if (!o.exe) text = "unidentified process";
  else {
    const runs = runtime(o.exe);
    const exe = runs ? `${file(o.exe)} (${runs})` : file(o.exe);
    if (o.signed === "valid" && o.signer) text = `${exe}, signed by ${o.signer}`;
    else if (o.signed === "invalid") text = `${exe}, INVALID SIGNATURE (${o.exe})`;
    else text = `${exe}, unsigned (${o.exe})`;
  }
  return publisher ? `${text}; claims to be “${publisher}”` : text;
};

/// "23 calls · last 3 min ago", or "Not used yet".
export const grantBrief = (g: Grant, now: number): string =>
  g.calls === 0 ? "Not used yet" : `${plural(g.calls, "call", "calls")} · last ${ago(g.last_call ?? g.since, now)}`;

/// A command in the last few moments: its wire lights up.
export const recent = (g: Grant, now: number): boolean => g.last_call !== null && now / 1000 - g.last_call < 45;

export const grantDetail = (g: Grant, now: number): string => {
  const run = plural(g.calls, "command run", "commands run") + (g.errors > 0 ? `, ${plural(g.errors, "error", "errors")}` : "");
  return `${g.calls === 0 ? "no commands yet" : `${run}, last ${ago(g.last_call ?? g.since, now)}`} · allowed ${ago(g.since, now)}`;
};

/// Which line a full log loses: the oldest, but the oldest call while calls are more than
/// half. The hub does the same (log.rs), so that calls don't push out the permissions.
export const logToDrop = (lines: { call_id?: string }[]): number =>
  lines.filter((l) => l.call_id).length * 2 > lines.length ? lines.findIndex((l) => l.call_id) : 0;

/// Who is using a program: "Claude Code · repo, Codex", or "No agent is using it".
export const users = (state: HubState, resourceId: string, none = "No agent is using it"): string =>
  state.grants.filter((g) => g.resource_id === resourceId).map((g) => agentOf(state, g)).join(", ") || none;

export interface Bypass {
  all: boolean;
  until: number | null;
  who: string;
  left: string;
  /// Whether it covers a session in a program. For one agent, Clak's own settings still ask.
  covers(sessionId: string, resource: Resource | undefined): boolean;
}

/// The permission bypass in force, or null: whose requests skip the questions, and how long it
/// still lasts.
export const bypass = (state: HubState, now: number): Bypass | null => {
  const b = state.broker?.bypass;
  if (!b) return null;
  const all = b.scope === "all";
  const session = all ? undefined : state.sessions.find((s) => s.id === b.session_id);
  const minutes = b.until === null ? null : Math.ceil((b.until - now / 1000) / 60);
  return {
    all,
    until: b.until,
    who: all ? "all agents" : session ? sessionTitle(session) : "one agent",
    left: minutes === null ? "Until Clak quits" : minutes > 1 ? `${minutes} min left` : "Less than a minute left",
    covers: (sessionId, resource) => all || (sessionId === b.session_id && resource?.origin.kind !== "hub"),
  };
};

export const headline = (state: HubState): string =>
  [
    plural(state.sessions.length, "agent", "agents"),
    // As the panel's Status: Clak's own settings are always there, they don't count.
    plural(state.resources.filter((r) => r.origin.kind !== "hub").length, "program", "programs"),
    plural(state.grants.length, "permission", "permissions"),
  ].join(" · ");

// --- a permission's history -----------------------------------------------------------------

/// The program's fault: an error, no reply in time, closed halfway.
export const failed = (o: Outcome): boolean => o === "error" || o === "timeout" || o === "closed";

/// The outcome of a call, in words.
export const outcome = (o: Outcome): string =>
  ({ ok: "done", error: "error", timeout: "no answer in time", closed: "closed during the command", interrupted: "the agent didn't wait" })[o] ?? o;

/// How a command has been used.
export type Usage = HistoryReply["stats"][number];

export const errorRate = (u: Usage): number => (u.calls === 0 ? 0 : u.errors / u.calls);
const averageSeconds = (u: Usage): number => (u.calls === 0 ? 0 : u.seconds / u.calls);
const byName = (a: Usage, b: Usage): number => (a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : 0);

/// The most used commands; on a tie, those with fewer errors.
export const mostUsed = (stats: Usage[], count = 5): Usage[] =>
  stats.filter((u) => u.calls > 0).sort((a, b) => b.calls - a.calls || a.errors - b.errors || byName(a, b)).slice(0, count);

/// The commands that fail most in proportion; on a tie, those with more errors. Only those with errors.
export const mostFailing = (stats: Usage[], count = 5): Usage[] =>
  stats.filter((u) => u.errors > 0).sort((a, b) => errorRate(b) - errorRate(a) || b.errors - a.errors || byName(a, b)).slice(0, count);

/// "12 times · 1 error · 0.4 s on average".
export const usageLine = (u: Usage): string =>
  [u.calls === 1 ? "once" : `${u.calls} times`, u.errors === 0 ? null : plural(u.errors, "error", "errors"), `${duration(averageSeconds(u))} on average`]
    .filter(Boolean).join(" · ");

/// "3 errors out of 4 (75%)".
export const failureLine = (u: Usage): string => `${plural(u.errors, "error", "errors")} out of ${u.calls} (${Math.round(errorRate(u) * 100)}%)`;

// --- a program and its commands -------------------------------------------------------------

export interface Parameter {
  name: string;
  type: string | null;
  required: boolean;
  description: string;
  choices: string[];
  default: string;
}

/// A command, read from the schema its program wrote.
export interface Tool {
  name: string;
  digest: string;
  description: string;
  effect: Effect | null;
  /// The first line of the description: for the list.
  summary: string;
  parameters: Parameter[];
  schema: string;
}

const text = (v: unknown): string | null => (typeof v === "string" ? v : null);
const written = (v: unknown): string => text(v) ?? JSON.stringify(v);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const parameter = (name: string, schema: unknown, required: boolean): Parameter => {
  const p = isObject(schema) ? schema : {};
  const choices = Array.isArray(p.enum) ? p.enum : null;
  return {
    name,
    type: Array.isArray(p.type) ? p.type.filter((x) => typeof x === "string").join(" | ") : text(p.type) ?? (choices ? "choice" : null),
    required,
    description: text(p.description)?.trim() ?? "",
    choices: (choices ?? []).map(written),
    default: p.default === undefined ? "" : written(p.default),
  };
};

export const tool = (t: ToolDefinition): Tool => {
  const schema = isObject(t.input_schema) ? t.input_schema : null;
  const required = Array.isArray(schema?.required) ? schema.required : [];
  const properties = isObject(schema?.properties) ? schema.properties : {};
  const description = text(t.description)?.trim() ?? "";
  const first = description.split("\n").map((l) => l.trim()).find((l) => l) ?? "";
  return {
    name: t.name,
    digest: t.digest,
    description,
    effect: t.effect ?? null,
    summary: first.length <= 200 ? first : first.slice(0, 199) + "…",
    parameters: Object.entries(properties)
      .map(([name, p]) => parameter(name, p, required.includes(name)))
      .sort((a, b) => Number(b.required) - Number(a.required)),
    schema: schema ? JSON.stringify(schema, null, 2) : "",
  };
};

/// The commands of a `tools` reply.
export const tools = (m: ToolsReply): Tool[] => m.tools.map(tool);

const PLACEHOLDERS: Record<string, string> = { string: "TEXT", integer: "N", number: "NUMBER", boolean: "", object: "JSON", array: "JSON" };

/// How the command line runs it: `clak notes append --line TEXT [--limit N]`.
export const usage = (program: string, t: Tool): string =>
  [`clak ${program} ${t.name}`, ...t.parameters.map((p) => {
    const flag = `--${p.name} ${PLACEHOLDERS[p.type ?? ""] ?? "VALUE"}`.trimEnd();
    return p.required ? flag : `[${flag}]`;
  })].join(" ");

const TYPES: Record<string, string> = { string: "text", integer: "integer", number: "number", boolean: "yes/no", object: "JSON object", array: "JSON list" };

/// The type of a parameter, in words.
export const parameterType = (p: Parameter): string => (p.type === null ? "any" : TYPES[p.type] ?? p.type);

// --- connectors and APIs --------------------------------------------------------------------

/// The color of a connector's dot.
export const connectorKind = (c: Connector): "ok" | "warn" | "err" | "off" => {
  if (!c.enabled) return "off";
  if (c.state === "active") return "ok";
  if (c.state === "token rejected" || c.state === "sign-in required") return "err";
  return "warn";
};

const sentence = (parts: string[]): string => parts.join(" · ").replace(/^./, (c) => c.toUpperCase());

export const connectorState = (c: Connector, now: number): string => {
  if (!c.enabled) return "Hidden from agents";
  if (c.state === "unreachable" && c.transport === "stdio") {
    return c.tools ? plural(c.tools, "saved command", "saved commands") : "Local program";
  }
  const parts = c.state === "active" && c.active_since !== null ? [`Connected ${ago(c.active_since, now)}`] : [];
  if (c.state === "active" || c.tools > 0) parts.push(plural(c.tools, "command", "commands"));
  if (c.transport === "stdio") parts.push(c.env.length ? plural(c.env.length, "environment variable", "environment variables") : "local program");
  else if (c.auth === "oauth") parts.push(c.has_token ? `signed in${c.signin_host ? ` at ${c.signin_host}` : ""}` : "not signed in");
  else parts.push(c.has_token ? "with token" : "no token");
  return sentence(parts);
};

/// How a connected program has been answering the agents, in one line: "15 commands · 2
/// failed · 0.4 s on average · last 3 min ago", and whether the last one failed. Null if it
/// hasn't run a command yet, or isn't connected.
export const health = (state: HubState, resourceId: string, now: number): { text: string; failed: boolean } | null => {
  const h = resourceOf(state, resourceId)?.health;
  if (!h) return null;
  const wrong = failed(h.last_outcome);
  const parts = [plural(h.calls, "command", "commands")];
  if (h.errors) parts.push(`${h.errors} failed`);
  parts.push(`${duration(h.average)} on average`, `last ${ago(h.last_at, now)}${wrong ? `, ${outcome(h.last_outcome)}` : ""}`);
  return { text: parts.join(" · "), failed: wrong };
};

export interface Attention {
  kind: "mcp" | "api";
  id: string;
  name: string;
  signIn: boolean;
  problem: string;
}

/// The MCP servers and APIs turned on that need the user: a sign-in expired, a token refused.
export const attention = (state: HubState): Attention[] => {
  const of = (kind: Attention["kind"], items: (Connector | Api)[]) =>
    items.filter((i) => i.enabled && (i.state === "sign-in required" || i.state === "token rejected")).map((i) => ({
      kind, id: i.id, name: i.name, signIn: i.state === "sign-in required",
      problem: i.state === "sign-in required" ? "its sign-in has expired" : "it no longer accepts its token",
    }));
  return [...of("mcp", state.connectors), ...of("api", state.apis)];
};

/// An API in one line: how many endpoints, how it signs in, and whether the secret is there.
export const apiState = (a: Api): string => {
  if (!a.enabled) return "Hidden from agents";
  const parts = [plural(a.endpoints, "endpoint", "endpoints")];
  if (a.auth === "none") parts.push("no authentication");
  else if (a.auth === "oauth" || a.auth === "oauth-app")
    parts.push(a.state === "sign-in required" || !a.has_secret ? "not signed in" : `signed in at ${a.signin_host}`);
  else parts.push(`${a.auth_label}${a.has_secret ? "" : ", not set"}`);
  if (a.source) parts.push("from OpenAPI");
  return sentence(parts);
};

const parsed = (url: string | null): URL | null => {
  try {
    return url ? new URL(url) : null;
  } catch {
    return null;
  }
};

/// An `http` address to another computer: token and data travel in the clear.
export const unencrypted = (url: string | null): boolean => {
  const u = parsed(url);
  if (!u) return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  return u.protocol === "http:" && !(host === "localhost" || host === "::1" || /^127\./.test(host));
};

/// The suffixes under which each name is someone else's, as `co.uk`: the domain is one
/// label more. The common ones; a rarer one makes a group a little wider, nothing worse.
const TWO_LEVEL = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "ltd.uk", "plc.uk",
  "com.au", "net.au", "org.au", "edu.au", "gov.au", "co.nz", "org.nz",
  "co.jp", "ne.jp", "or.jp", "ac.jp", "co.kr", "or.kr", "com.cn", "net.cn", "org.cn",
  "com.hk", "com.tw", "com.sg", "co.in", "net.in", "org.in", "co.id", "co.th", "com.my",
  "com.br", "net.br", "org.br", "com.ar", "com.mx", "com.co", "com.tr", "co.za", "co.il", "com.ua",
]);

/// The domain an address belongs to, as its owner registered it: `storage.googleapis.com`
/// and `bigquery.googleapis.com` are both `googleapis.com`. An IP address or a name
/// without dots (`localhost`) is itself. Nothing for what isn't an address.
export const domain = (url: string | null): string | null => {
  const host = parsed(url)?.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return null;
  if (host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host) || !host.includes(".")) return host.replace(/^\[|\]$/g, "");
  const labels = host.split(".");
  return labels.slice(labels.length > 2 && TWO_LEVEL.has(labels.slice(-2).join(".")) ? -3 : -2).join(".");
};

/// `items` by the domain of their address (`urlOf`): what has no address (a program on this
/// computer) first, under the title `local`, then the domains in alphabetical order. Each group
/// keeps the order of `items`.
export const byDomain = <T>(items: T[], urlOf: (item: T) => string | null, local: string): { key: string; title: string; items: T[] }[] => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = domain(urlOf(item)) ?? "";
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, group]) => ({ key: key || "local", title: key || local, items: group }));
};
