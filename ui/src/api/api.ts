// The REST API's rows and sentences.
import { oneLine } from "../dialog/form.ts";
import type { ApiCheck, ApiDraft, ApiEndpoint, ApiForm, ApiImport } from "../lib/app-data.ts";
import type { AuthKind } from "../lib/hub-data.ts";

export const KINDS: [AuthKind, string][] = [
  ["none", "None"],
  ["bearer", "Bearer token"],
  ["header", "API key in a header"],
  ["query", "API key in the query"],
  ["basic", "Basic (user and password)"],
  ["oauth", "OAuth with browser sign-in"],
  ["oauth-app", "OAuth, app only (client credentials)"],
];

/// The left side of the window: the service, without its endpoints.
export type Service = Omit<ApiForm, "endpoints" | "source">;

type Described = Pick<ApiImport, "name" | "base_url" | "auth">;
const authOf = ({ auth }: Described): Service["auth"] => ({
  kind: KINDS.some(([kind]) => kind === auth.kind) ? auth.kind : "none",
  name: oneLine(auth.name || ""),
  authorization_url: oneLine(auth.authorization_url || ""),
  token_url: oneLine(auth.token_url || ""),
  scope: oneLine(auth.scope || ""),
  client_id: oneLine(auth.client_id || ""),
});

/// The one to edit, or an empty one.
export function serviceOf({ target, sign_in }: ApiDraft): Service {
  return {
    name: oneLine(target?.name ?? ""),
    command: oneLine(target?.command || ""),
    base_url: oneLine(target?.base_url ?? ""),
    auth: authOf(target ?? { name: "", base_url: null, auth: { kind: "none", name: null, authorization_url: null, token_url: null, scope: null, client_id: null } }),
    secret: "",
    drop_secret: false,
    client_secret: "",
    reauth: sign_in,
  };
}

/// A new service as a document describes it. The name and the address the user wrote stay, unless
/// they are those of the document `before`. What was typed to sign in stays with its address.
export function describedBy(doc: Described, service: Service, before?: Described): Service {
  const [name, url] = [service.name.trim(), service.base_url.trim()];
  const next: Service = {
    ...service,
    name: !name || name === before?.name ? oneLine(doc.name) : service.name,
    base_url: doc.base_url && (!url || url === before?.base_url) ? oneLine(doc.base_url) : service.base_url,
    auth: authOf(doc),
  };
  const moved = changesOrigin(url, next.base_url);
  if (moved) next.secret = "";
  if (moved || changesOrigin(service.auth.authorization_url, next.auth.authorization_url) || changesOrigin(service.auth.token_url, next.auth.token_url)) {
    next.client_secret = "";
  } else next.auth.client_id ||= service.auth.client_id;
  return next;
}

/// Like a stored secret, a typed one stays only with the same scheme, host and port.
/// With no address before, it wasn't meant for another one.
export function changesOrigin(before: string, after: string): boolean {
  if (!before || before === after) return false;
  try {
    const a = new URL(before.trim());
    const b = new URL(after.trim());
    return !a.host || a.protocol !== b.protocol || a.host !== b.host;
  } catch {
    return true;
  }
}

/// A row: the endpoint (the hub's JSON) and whether it becomes a command. `id` stays with the row.
export interface Row {
  id: number;
  endpoint: ApiEndpoint;
  include: boolean;
}

let last = 0;
export const row = (endpoint: ApiEndpoint, include: boolean): Row => ({ id: ++last, endpoint, include });

/// `filter`: trimmed and in lower case.
export function matches({ endpoint: e }: Row, filter: string): boolean {
  return !filter || e.path.toLowerCase().includes(filter) || e.name.toLowerCase().includes(filter)
    || e.method.toLowerCase() === filter || (e.description || "").toLowerCase().includes(filter);
}

/// What a row says on hover.
export function tip(e: ApiEndpoint): string {
  const lines = [`${e.method} ${e.path}`];
  if (e.description) lines.push(e.description);
  for (const p of e.parameters || []) lines.push(`--${p.name}  ${p.type} in ${p.in}${p.required ? ", required" : ""}`);
  const whole = e.body === "json" && !(e.parameters || []).some((p) => p.in === "body");
  if (whole) lines.push(`--body  JSON${e.body_required ? ", required" : ""}`);
  return lines.join("\n");
}

/// The rows after an existing API's document is read again: the chosen endpoints stay chosen,
/// the new ones are offered turned off, and those written by hand stay.
export function reread(rows: Row[], endpoints: ApiEndpoint[]): Row[] {
  const chosen = new Set(rows.filter((r) => r.include).map((r) => r.endpoint.name));
  const imported = new Set(endpoints.map((e) => e.name));
  const manual = rows.filter((r) => !imported.has(r.endpoint.name));
  return [...endpoints.map((e) => row(e, chosen.has(e.name))), ...manual];
}

export function saveLabel(adding: boolean, kind: AuthKind, check: Partial<ApiCheck>): string {
  const unencrypted = check.unencrypted ? ", unencrypted" : "";
  const signIn = kind === "oauth-app" ? "Get a token" : "Sign in";
  if (adding) return check.needs_sign_in ? `${signIn} and add${unencrypted}` : `Add${unencrypted}`;
  return check.needs_sign_in ? `${signIn} and save` : "Save";
}
