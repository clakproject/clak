import type { AllowedApp, Api, Connector, HubState, Resource } from "../lib/hub-data.ts";
import type { Filter } from "./routes.ts";

export type Program = {
  id: string;
  kind: Exclude<Filter, "all">;
  url: string | null;
  connected: Resource[];
} & ({ app: AllowedApp } | { server: Connector } | { api: Api } | { resource: Resource });

/// A switch or menu can turn on a saved service. Use its configuration for the
/// choice, leaving out live connection state, errors and the number of tools.
export function serviceVersion(service: Api | Connector) {
  const { id, name, command, enabled, auth, since } = service;
  const target = "base_url" in service
    ? [service.base_url, service.auth_label, service.has_secret, service.endpoints]
    : [service.transport, service.url, service.launch, service.env, service.has_token];
  return JSON.stringify([id, since, name, command, enabled, auth, target]);
}

const bySince = <T extends { since: number }>(items: T[]) => [...items].sort((a, b) => a.since - b.since);

/// Each kind in the order it was added. Several openings can belong to one application.
/// Anything left is a program of its own. Clak's settings come after the list and don't count.
export function programsOf(state: HubState): Program[] {
  const left = new Set(bySince(state.resources).filter((r) => r.origin.kind !== "hub"));
  const take = (belongs: (resource: Resource) => boolean) => {
    const taken = [...left].filter(belongs);
    for (const resource of taken) left.delete(resource);
    return taken;
  };
  const entries: Program[] = [];
  for (const app of bySince(state.apps)) {
    const connected = take((r) => r.cache === `app:${app.key}`);
    entries.push({ kind: "apps", id: app.key, url: null, app, connected });
  }
  for (const server of bySince(state.connectors)) {
    const connected = take((r) => r.id === server.resource_id);
    entries.push({ kind: "mcp", id: server.id, url: server.transport === "stdio" ? null : server.url, server, connected });
  }
  for (const api of bySince(state.apis)) {
    const connected = take((r) => r.id === api.resource_id);
    entries.push({ kind: "apis", id: api.id, url: api.base_url, api, connected });
  }
  for (const resource of left) {
    const origin = resource.origin;
    const kind = origin.kind !== "connector" ? "apps" : origin.protocol === "rest" ? "apis" : "mcp";
    const url = origin.kind === "connector" ? origin.url || null : null;
    entries.push({ kind, id: resource.id, url, resource, connected: [resource] });
  }
  return entries;
}
