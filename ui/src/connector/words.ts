// What the MCP server's dialog says, by what it is doing.
import type { ConnectorCheck, ConnectorDraft } from "../lib/app-data.ts";

export function heading(draft: Pick<ConnectorDraft, "target" | "restricted">, oauth: boolean): string {
  if (!draft.target) return "Add an MCP server";
  const { name } = draft.target;
  if (!draft.restricted) return `Edit “${name}”`;
  return oauth ? `Sign in to “${name}”` : `Token for “${name}”`;
}

export function saveLabel(
  draft: Pick<ConnectorDraft, "target" | "restricted">,
  check: Partial<ConnectorCheck>,
  stdio: boolean,
  hasToken: boolean,
): string {
  const { target, restricted } = draft;
  if (stdio) return check.missing ? "Save and retry" : target ? "Save" : "Add server";
  const unencrypted = check.unencrypted ? ", unencrypted" : "";
  if (!target) return check.needs_sign_in ? `Sign in and add${unencrypted}` : `Add${unencrypted}`;
  if (check.needs_sign_in) return restricted ? "Sign in" : "Sign in and save";
  if (!restricted) return "Save";
  return hasToken ? "Update the token" : "Remove the token";
}
