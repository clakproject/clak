// The real icons of programs and agents, read from their executable by the app, and of MCP
// servers, REST APIs and Clak itself. Asked once per icon and size, for as long as the window
// lives; a tile shows its symbol until its icon arrives.
import { SvelteMap } from "svelte/reactivity";
import { invoke, listen } from "./backend.ts";

/// `mcp:<id>`, `api:<id>`, `clak`: the app's (server_icon.rs), not a path.
const SERVER = /^(mcp|api):|^clak$/;
/// A server's icon is often a full square: rounded like the app icons around it.
export const isSite = (source: string): boolean => SERVER.test(source) && source !== "clak";

const asked = new Map<string, Promise<void>>();
const icons = new SvelteMap<string, string | null>();
let serverIcons = $state(0);

function ask(key: string, source: string, size: number): void {
  const reply = SERVER.test(source) ? invoke("server_icon", { source, size }) : invoke("app_icon", { path: source, size });
  const done: Promise<void> = reply.catch(() => null).then((icon) => {
    // Asked again meanwhile: that answer counts.
    if (asked.get(key) === done) icons.set(key, icon);
  });
  asked.set(key, done);
}

/// The icon of `source` at `size` px, as a `data:` URL: null until it arrives, and for what has
/// none of its own. Read in a template or in `$derived`, it is there once it has arrived.
export function appIcon(source: string | null | undefined, size: number): string | null {
  if (!source) return null;
  if (SERVER.test(source)) void serverIcons;
  const pixels = Math.ceil(size * (window.devicePixelRatio || 1));
  const key = `${pixels}|${source}`;
  if (!asked.has(key)) ask(key, source, pixels);
  return icons.get(key) ?? null;
}

// Turned on or off in Settings: discard even outstanding requests. Only tiles still on
// the page ask again. Others wait until they're shown (e.g. after changing a filter).
void listen("server-icons", () => {
  for (const key of asked.keys()) {
    const at = key.indexOf("|");
    const source = key.slice(at + 1);
    if (!SERVER.test(source)) continue;
    asked.delete(key);
    icons.delete(key);
  }
  serverIcons++;
});
