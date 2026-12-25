import type { Found, ImportResult } from "../lib/app-data.ts";

/// Several profiles can have the very same extension. The key includes its source,
/// command and credentials. Only that key, never the address alone, identifies a duplicate.
export function distinct(found: Found[]): Found[] {
  return [...new Map(found.map((f) => [f.key, f])).values()];
}

/// Two clients may have the same server with different credentials.
export function target(f: Found): string {
  if (f.transport === "stdio") return JSON.stringify([f.program, ...f.args]);
  try { return new URL(f.url).href; } catch { return f.url; }
}

/// An MCP reply replaces the guess from an installed app. Keep the profile that supplies
/// credentials, even when the same address answered the local check.
export function entries(found: Found[], local: Found[] | null): Found[] {
  if (!local?.length) return found;
  const confirmed = new Set(local.map(target));
  const base = found.filter((f) => f.evidence !== "app" || !confirmed.has(target(f)));
  const known = new Set(base.map(target));
  return [...local.filter((f) => !known.has(target(f))), ...base];
}

export function choose(chosen: Set<string>, found: Found[], item: Found, checked: boolean) {
  if (checked) {
    for (const other of found) if (target(other) === target(item)) chosen.delete(other.key);
    chosen.add(item.key);
  } else chosen.delete(item.key);
}

/// A successful import settles every row that points to the same server.
export function markAdded(found: Found[], results: Map<string, ImportResult>) {
  const added = new Map<string, string>();
  for (const f of found) {
    const result = results.get(f.key);
    if (result?.ok) added.set(target(f), result.name || f.name);
  }
  for (const f of found) f.added = added.get(target(f)) ?? f.added;
}

export function locationOf(f: Found): string {
  return f.transport === "stdio"
    ? [f.program, ...f.args].map((s) => !s || /[\s"']/.test(s) ? JSON.stringify(s) : s).join(" ")
    : f.url;
}
