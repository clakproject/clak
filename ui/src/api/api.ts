// The REST API's rows and sentences.
import type { ApiCheck, ApiEndpoint } from "../lib/app-data.ts";
import type { AuthKind } from "../lib/hub-data.ts";

/// Like a stored secret, a typed one stays only with the same scheme, host and port.
/// An import can leave a field alone, including an empty OAuth address.
export function changesOrigin(before: string, after: string): boolean {
  if (before === after) return false;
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
