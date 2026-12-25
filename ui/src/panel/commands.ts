// Approval always names the version the user saw. The program's own claims about effects
// do not grant any permission.
import type { CommandState, KeptCommand } from "../lib/hub-data.ts";

export const states = {
  off: { icon: "deny", label: "Disabled", help: "Disabled: agents can't run it, nor see it" },
  ask: { icon: "ask", label: "Ask every time", help: "Ask every time: each call asks you" },
  approved: { icon: "approve", label: "Always approved", help: "Always approved: it runs without asking, as it is, for every agent you let use the program. If it changes, it asks again" },
} as const;

export const effective = (c: KeptCommand): CommandState => c.status === "approved" || c.status === "off" ? c.status : "ask";
export const toReview = (c: KeptCommand) => c.status === "changed" || c.status === "new";

/// Review first, missing last. Within each set, the program's order. Until the user leaves
/// the page the rows stay in place, even when they change state. New commands go at the end.
export class CommandOrder {
  #positions?: Map<string, number>;

  ordered(commands: KeptCommand[]) {
    const rank = (c: KeptCommand) => c.missing_since ? 2 : toReview(c) ? 0 : 1;
    const list = [...commands];
    if (!this.#positions) {
      list.sort((a, b) => rank(a) - rank(b));
      this.#positions = new Map();
    }
    const at = this.#positions;
    for (const c of list) if (!at.has(c.name)) at.set(c.name, at.size);
    return list.sort((a, b) => at.get(a.name)! - at.get(b.name)!);
  }
}

export const together = {
  all: { label: "Approve all…", none: "Every enabled command is approved" },
  "read-only": { label: "Approve read-only…", none: "No read-only command left to approve" },
};
export type Together = keyof typeof together;

/// Also those set to ask every time. A disabled command stays disabled.
export const toApprove = (offered: KeptCommand[], which: Together) =>
  offered.filter((c) => effective(c) === "ask" && (which === "all" || c.effect === "read-only"));

/// Keep the button's identity and the exact list sent to the hub together. A change to
/// any name or digest starts a new choice, even when the count stays the same.
export function approvalFor(list: KeptCommand[]) {
  const commands = list.map(({ name, digest }) => ({ name, digest }));
  return { commands, version: JSON.stringify(commands) };
}
