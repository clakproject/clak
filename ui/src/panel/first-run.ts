// What was done stays done, even once the agent has gone. A first look at a hub already
// set up, a click on Hide and three finished steps all mean the same thing.
import type { HubState, LogLine } from "../lib/hub-data.ts";

export type Steps = { agent: boolean; program: boolean; call: boolean };
export type Progress = Steps | "over";
const STORE = "clak.first-run";

export function progress(previous: Progress | null, state: HubState, log: LogLine[]): Progress {
  if (previous === "over") return previous;
  const hasProgram = !!(state.apps.length || state.connectors.length || state.apis.length
    || state.resources.some((r) => r.origin.kind !== "hub"));
  if (!previous && (hasProgram || state.commands.length)) return "over";
  const agent = !!previous?.agent || !!state.sessions.length || log.some((l) => l.session_id);
  const program = !!previous?.program || hasProgram;
  const call = !!previous?.call || state.grants.some((g) => g.calls > 0) || log.some((l) => l.call_id);
  return agent && program && call ? "over" : { agent, program, call };
}

// Keep the steps for the life of the panel even when storage is unavailable.
let kept: Progress | null = null;
export function previousSteps(): Progress | null {
  if (!kept) {
    try { kept = JSON.parse(localStorage.getItem(STORE) ?? "null"); } catch { /* a first look */ }
  }
  return kept;
}

export function remember(steps: Progress) {
  if (JSON.stringify(steps) === JSON.stringify(kept)) return;
  kept = steps;
  try { localStorage.setItem(STORE, JSON.stringify(steps)); } catch { /* only for now */ }
}
