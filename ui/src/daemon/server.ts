// What the page and clak-daemon say to each other (crates/clak-daemon/src/web.rs).
import type { AllowedApp, Block, ProgramCommands, Session } from "../lib/hub-data.ts";
import type { QuestionData } from "../lib/question/answer.ts";

/// `GET /api/state`. Times are seconds since the epoch, by the server's clock: `now`. A
/// question's isn't one: it says how many seconds it has `left`.
export interface PageState {
  now: number;
  questions: PageQuestion[];
  /// Agent and program by name; null for one that has gone meanwhile.
  grants: { id: string; agent: string | null; program: string | null; since: number; tools: string[]; calls: number }[];
  blocks: Pick<Block, "id" | "agent" | "program" | "since">[];
  commands: ProgramCommands[];
  agents: Pick<Session, "id" | "label" | "exe" | "cwd" | "via" | "since">[];
  apps: AllowedApp[];
}

export type PageQuestion = QuestionData & {
  /// Its page was opened, and the command waits for the user to finish there.
  opened: boolean;
  left: number;
};

/// How long a request may take: the network can drop one without a word.
export const PATIENCE = 15_000;

/// Null without a reply. Only what this page itself sends carries the header: the server refuses
/// the rest.
export const post = (path: "login" | "logout" | "answer" | "revoke" | "commands", body: object = {}): Promise<Response | null> =>
  fetch(`/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-clak": "1" },
    body: JSON.stringify(body),
    credentials: "same-origin",
    signal: AbortSignal.timeout(PATIENCE),
  }).catch(() => null);

/// The body of a reply; null if it can't be read.
export const read = <T>(response: Response | null): Promise<T | null> =>
  response ? (response.json() as Promise<T>).catch(() => null) : Promise.resolve(null);

/// Why something was refused: for a form, at which fields.
export interface Refusal {
  error?: string;
  fields?: { field: string; message: string }[];
}
