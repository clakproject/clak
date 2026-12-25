// The app opens panel.html#<tab> or, if already open, sends the same address in panel-tab.
// Only the tab stays in the address bar. Coming back to a tab leaves its page as it was.
export const tabs = [
  { id: "status", title: "Status", icon: "status" },
  { id: "programs", title: "Programs", icon: "apps" },
  { id: "log", title: "Log", icon: "log" },
  { id: "settings", title: "Settings", icon: "settings" },
] as const;

export type Tab = (typeof tabs)[number]["id"];
export type Show = (where: string) => void;

export function destination(where: string): { tab: Tab; place?: string } {
  const [id, ...rest] = where.split(":");
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return { tab: "status" };
  return rest.length ? { tab: tab.id, place: rest.join(":") } : { tab: tab.id };
}

export type StatusView = { page: "overview" } | { page: "history"; id: string } | { page: "call"; id: string; call: string };

export function statusView(place: string): StatusView {
  const [kind, id = "", call] = place.split(":");
  if (kind === "history" && id) return { page: "history", id };
  if (kind === "call" && call) return { page: "call", id, call };
  return { page: "overview" };
}

export type Filter = "all" | "apps" | "mcp" | "apis";
export type ProgramView = { page: "program"; id: string } | { page: "command"; id: string; name: string }
  | { page: "commands"; key: string; title?: string };

/// A program's key itself contains a colon ("app:<key>", "mcp:<id>", "api:<id>").
export function programView(place: string): ProgramView | Filter | undefined {
  const [kind, ...rest] = place.split(":");
  const id = rest.join(":");
  if (id) return kind === "commands" ? { page: "commands", key: id } : { page: "program", id };
  if (kind === "all" || kind === "apps" || kind === "mcp" || kind === "apis") return kind;
}
