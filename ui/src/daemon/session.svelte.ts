// What the page knows of the hub, and what it asks the server: the login, the state every two
// seconds, the answers, what is taken away, the commands. Page.svelte draws it.
import { SvelteMap } from "svelte/reactivity";
import type { CommandsReply } from "../lib/hub-data.ts";
import type { Answer, Outcome } from "../lib/question/answer.ts";
import { PATIENCE, post, read, type PageQuestion, type PageState, type Refusal } from "./server.ts";

const OVER = "The session is over: log in again.";
const NOT_SENT = "The answer didn't go through.";
const NO_HUB = "The hub doesn't answer: is clak-daemon still running?";

export class Session {
  /// Null until the first reply.
  view = $state<"login" | "hub" | null>(null);
  /// Kept behind the login when the session ends: what the user typed in a question stays.
  hub = $state.raw<PageState | null>(null);
  /// When `hub` was asked for, as `performance.now()` counts: the seconds left are from then.
  asked = $state(0);
  notice = $state("");
  /// Why there is a login to do.
  wrong = $state("");
  entering = $state(false);
  /// The programs whose commands are open; null until they are read.
  readonly reviewing = new SvelteMap<string, CommandsReply | null>();

  #timer: ReturnType<typeof setTimeout> | undefined;
  /// The request for the state still without a reply.
  #polling: AbortController | undefined;

  #end(why = ""): void {
    this.stop();
    this.reviewing.clear();
    this.notice = "";
    this.wrong = why;
    this.view = "login";
  }

  stop(): void {
    clearTimeout(this.#timer);
    this.#polling?.abort();
  }

  /// Asks for the state, now and then every two seconds. A request still going is given up: only
  /// the last one's reply is news.
  async refresh(): Promise<void> {
    this.stop();
    const polling = (this.#polling = new AbortController());
    const late = setTimeout(() => polling.abort("late"), PATIENCE);
    const asked = performance.now();
    try {
      const response = await fetch("/api/state", { credentials: "same-origin", signal: polling.signal });
      // Already at the login, it keeps what it says.
      if (response.status === 401) return this.view === "login" ? undefined : this.#end();
      if (!response.ok) throw new Error(String(response.status));
      this.hub = (await response.json()) as PageState;
      this.asked = asked;
      this.view = "hub";
      for (const { key, version } of this.hub.commands) {
        const open = this.reviewing.get(key);
        if (open && open.version !== version) void this.commands(key);
      }
    } catch {
      // Another one took its place, or the session is over.
      if (polling.signal.aborted && polling.signal.reason !== "late") return;
      this.notice = NO_HUB;
    } finally {
      clearTimeout(late);
    }
    this.#timer = setTimeout(() => void this.refresh(), 2000);
  }

  /// One at a time: the reply of another one, after a logout, would bring its session.
  async login(password: string): Promise<void> {
    if (this.entering) return;
    this.entering = true;
    const response = await post("login", { password });
    if (response?.ok) await this.refresh();
    else this.#end(response ? ((await read<Refusal>(response))?.error ?? "It didn't work.") : NO_HUB);
    this.entering = false;
  }

  async logout(): Promise<void> {
    const response = await post("logout");
    if (!response?.ok) {
      this.notice = "The logout didn't go through: you may still be logged in.";
      return;
    }
    this.hub = null;
    this.#end();
  }

  async answer(question: PageQuestion, answer: Answer): Promise<Outcome> {
    // Not sent, or not taken: the question stays, to answer again.
    const stays: Outcome = { error: "", fields: [] };
    const response = await post("answer", { id: question.id, ...answer });
    if (!this.hub) return stays;
    if (response?.status === 401) {
      this.#end(OVER);
      return "again";
    }
    if (response?.ok) {
      const reply = await read<{ waits?: boolean }>(response);
      if (!reply) return stays;
      if (reply.waits) return "waits";
      this.notice = `${became(answer)}: ${question.title}`;
      void this.refresh();
      return "done";
    }
    const { error = NOT_SENT, fields = [] } = (await read<Refusal>(response)) ?? {};
    // The server's question says itself what is wrong.
    if (response?.status === 400 && "action" in answer) return { error, fields };
    this.notice = error;
    void this.refresh();
    return stays;
  }

  async takeAway(kind: "grant" | "block" | "agent" | "app", id: string, what: string): Promise<void> {
    const response = await post("revoke", { kind, id });
    if (!this.hub) return;
    if (response?.status === 401) return this.#end(OVER);
    this.notice = response?.ok ? `${kind === "block" ? "Unblocked" : "Taken away"}: ${what}` : "It couldn't be done.";
    await this.refresh();
  }

  open(key: string): void {
    this.reviewing.set(key, null);
    void this.commands(key);
  }

  close(key: string): void {
    this.reviewing.delete(key);
    void this.refresh();
  }

  /// A program's commands, read, or decided and read again. A decision names the version it is
  /// about: on another one the hub takes only what takes away.
  async commands(key: string, what?: object): Promise<void> {
    const response = await post("commands", { key, ...(what && { ...what, version: this.reviewing.get(key)?.version }) });
    if (!this.hub) return;
    if (response?.status === 401) return this.#end(OVER);
    const reply = response?.ok ? await read<CommandsReply & { refused?: true }>(response) : null;
    // The user may have closed it meanwhile.
    if (this.reviewing.has(key)) {
      if (reply) this.reviewing.set(key, reply);
      else this.reviewing.delete(key);
    }
    if (!reply) this.notice = "The commands couldn't be read.";
    else if (reply.refused) this.notice = "The commands changed meanwhile: nothing was decided.";
    await this.refresh();
  }
}

const became = (answer: Answer): string =>
  "action" in answer ? (answer.action === "decline" ? "Declined" : "Answered") : answer.block ? "Blocked" : answer.allow ? "Allowed" : "Denied";
