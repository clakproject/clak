import type { LogLine } from "../lib/hub-data.ts";

/// Keep the filter the user chose even when the last line bearing that name has gone.
export function choices(rows: LogLine[], field: "agent" | "program", chosen: string): string[] {
  const names = new Set(rows.map((row) => row[field]).filter((name): name is string => !!name));
  if (chosen) names.add(chosen);
  return [...names].sort((a, b) => a.localeCompare(b));
}

/// Windows selects whole rows. A range counts only visible rows, from the last ordinary
/// click or Ctrl-click. Ctrl keeps the previous selection, even its hidden rows.
export function pickRow(
  shown: LogLine[], row: LogLine, picked: Set<LogLine>, anchor: number, { ctrlKey, shiftKey }: Pick<MouseEvent, "ctrlKey" | "shiftKey">,
): number {
  const at = shown.indexOf(row);
  if (!ctrlKey) picked.clear();
  if (shiftKey && anchor >= 0) {
    for (const r of shown.slice(Math.min(anchor, at), Math.max(anchor, at) + 1)) picked.add(r);
    return anchor;
  }
  if (picked.has(row)) picked.delete(row);
  else picked.add(row);
  return at;
}
