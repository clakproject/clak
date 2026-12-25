// What a command does, as its program declares it or, for a REST API, as its HTTP method
// suggests: the mark next to its name, and the sentence. Clak checks neither.
import type { Effect } from "./hub-data.ts";

export const EFFECTS: Record<Effect, { label: string; tone?: "err"; says: string }> = {
  "read-only": { label: "Read-only", says: "Marked as read-only: it should change nothing." },
  destructive: { label: "Destructive", tone: "err", says: "Marked as destructive: it can delete or overwrite data." },
};
