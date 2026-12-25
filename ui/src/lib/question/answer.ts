// A question of the hub's and its answer, for whoever shows it: the app's window and the page
// of clak-daemon. What a value must be is the hub's to say (clak-hub, elicitation.rs): here it
// only goes from the hub's form to what the controls hold, and back.
import { EFFECTS } from "../effects.ts";
import type { ConsentRequest, ConsentScope, FormField } from "../hub-data.ts";

/// The question as the hub writes it, without what each of the two adds.
export type QuestionData = Omit<ConsentRequest, "queue" | "shown" | "expires">;

export type Answer =
  | { allow: boolean; always: boolean; scope: ConsentScope; block: boolean }
  /// To a server's question: "accept" is also "Continue", once its page was opened.
  | { action: "accept" | "decline" | "open"; content?: Record<string, unknown> };

/// Why an answer didn't go (clak-hub, elicitation.rs, `Refused`): `error` for all of it, and
/// every field that is wrong.
export interface Refused {
  error: string;
  fields: { field: string; message: string }[];
}

/// What became of an answer: it went; the command waits for the user to finish in the browser; it
/// didn't go and the question comes back in sight, to ask from the start; or it didn't go and the
/// question stays.
export type Outcome = "done" | "waits" | "again" | Refused;

/// What the two buttons say. A page that waits is first opened, then confirmed.
export function labels(question: QuestionData, scope: ConsentScope, waiting: boolean): { yes: string; no: string } {
  if (waiting) return { yes: "Continue", no: "Cancel" };
  if (question.page) return { yes: "Open in browser", no: "Decline" };
  if (question.form?.fields.length) return { yes: "Send", no: "Decline" };
  if (question.kind === "confirm") return { yes: "Confirm", no: "Cancel" };
  if (question.kind === "change") return { yes: "Apply", no: "Cancel" };
  const far = { once: "Allow once", session: "Allow session", approve: "Approve" };
  return { yes: question.choices?.scopes.length ? far[scope] : "Allow", no: "Deny" };
}

/// The commands marked as destructive: by name, or a long list would hide them. Null without any.
export function destructive({ kind, tools }: QuestionData): string | null {
  const names = tools.filter((t) => t.effect === "destructive").map((t) => t.name);
  if (!names.length) return null;
  if (kind === "call") return EFFECTS.destructive.says;
  const more = names.length > 5 ? ` and ${names.length - 5} more` : "";
  return `Marked as destructive: ${names.slice(0, 5).join(", ")}${more}. ${names.length === 1 ? "It" : "They"} can delete or overwrite data.`;
}

// --- a server's form -------------------------------------------------------------------------

/// What a field's control holds: null while none of its options is chosen.
export type Value = string | boolean | string[] | null;

/// A field, what the user put in it, and what the hub said of that.
export interface Row {
  field: FormField;
  value: Value;
  error: string;
}

export const rowOf = (field: FormField): Row => ({ field, value: start(field), error: "" });

/// The server's default, as the control holds it.
function start(field: FormField): Value {
  const value = field.default;
  switch (field.kind) {
    case "boolean": return value === true;
    case "choice": return typeof value === "string" ? value : null;
    case "choices": return Array.isArray(value) ? value : [];
    // As text, for the hub too: a number of JavaScript would round it.
    case "number": return typeof value === "string" ? value : "";
    case "text": return typeof value !== "string" ? "" : field.format === "date-time" ? toLocal(value) : value;
  }
}

/// The form as the hub takes it: by name, without the fields left empty.
export function contentOf(rows: Row[]): Record<string, unknown> {
  return Object.fromEntries(rows.map((row) => [row.field.name, sent(row)]).filter(([, value]) => value !== undefined));
}

function sent({ field, value }: Row): unknown {
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.length ? value : undefined;
  if (!value) return undefined;
  if (field.kind !== "text" || field.format !== "date-time") return value;
  // The control shows neither the seconds nor the offset: a default that nobody changed goes back
  // as it came, or it could be another moment.
  return typeof field.default === "string" && value === toLocal(field.default) ? field.default : withOffset(value);
}

/// What is wrong with a field typed halfway ("1e", a date without its year): the control has no
/// value to send, and only the browser knows that it isn't empty. In the hub's words
/// (`Field::check`).
export function halfway({ title, ...field }: FormField): string {
  const what = field.kind === "number" ? "a number" : field.kind === "text" && field.format === "date" ? "a date (YYYY-MM-DD)" : "a date and time";
  return `“${title}” must be ${what}.`;
}

const two = (n: number): string => String(Math.floor(Math.abs(n))).padStart(2, "0");

/// A local date and time ("2026-11-16T10:30") as RFC 3339, with this computer's offset.
export function withOffset(local: string): string {
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) return local;
  const minutes = -date.getTimezoneOffset();
  const seconds = local.length === 16 ? ":00" : "";
  return `${local}${seconds}${minutes >= 0 ? "+" : "-"}${two(minutes / 60)}:${two(minutes % 60)}`;
}

/// RFC 3339 as the control shows it, in this computer's time.
export function toLocal(text: string): string {
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
