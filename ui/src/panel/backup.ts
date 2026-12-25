import type { BackupHeader, BackupItem } from "../lib/app-data.ts";
import type { Commands } from "../lib/backend.ts";
import { when } from "./settings-time.ts";

export type Edit = "on" | "folder" | "password";
export type Change = Parameters<Commands["backup_configure"]>[0];

export function changeFor(edit: Edit, folder: string, password: string, again: string): Change | string {
  const change: Change = {};
  if (edit !== "password") {
    if (!folder) return "Choose the folder the backups go to.";
    change.folder = folder;
  }
  if (edit !== "folder") {
    if (password.length < 8) return "The password must be at least 8 characters long.";
    if (password !== again) return "The two passwords aren't the same.";
    change.password = password;
  }
  if (edit === "on") change.enabled = true;
  return change;
}

export const canTick = (item: BackupItem) => ["ready", "secret", "warn"].includes(item.state);

/// After the user points to an application, respect their other choices where still possible.
export function afterLocate(chosen: Set<string>, items: BackupItem[], id: string): Set<string> {
  const next = new Set([...chosen].filter((c) => items.some((item) => item.id === c && canTick(item))));
  if (items.find((item) => item.id === id)?.chosen) next.add(id);
  return next;
}

export function from(header: BackupHeader): string {
  const systems: Record<string, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };
  const parts = [header.computer, systems[header.system] || header.system].filter(Boolean);
  return `${parts.length ? `From ${parts.join(", ")}, ` : ""}${when(header.created, true)}${header.clak ? ` · Clak ${header.clak}` : ""}`;
}
