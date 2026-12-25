// The hub as a window sees it: its state, its log and its replies, brought up to date by its
// events. The windows derive what they show from here; none keeps a copy.
import type { Mode } from "./app-data.ts";
import { invoke, listen } from "./backend.ts";
import { logToDrop } from "./describe.ts";
import type { CallReply, CommandsReply, HistoryReply, HubRequest, HubState, LogLine, ToolsReply } from "./hub-data.ts";

const NOTHING: HubState = {
  type: "state", offline: false, broker: null, sessions: [], resources: [], grants: [], blocks: [], pending: [],
  apps: [], connectors: [], apis: [], commands: [], commands_error: null,
};
/// The hub keeps as many (clak-app, bridge.rs).
const BACKLOG = 500;

class Hub {
  mode = $state<Mode>("offline");
  /// Always whole: what the hub didn't send (there is none, or it is another version) is empty.
  state = $state.raw<HubState>(NOTHING);
  /// Oldest first.
  log = $state.raw<LogLine[]>([]);
  /// Clearing the Log tab leaves the backlog for the first steps. After a clear the two
  /// lists can drop different lines (calls lose their place first when they outnumber the rest).
  #sinceClear = $state.raw<LogLine[]>();

  get visibleLog(): LogLine[] {
    return this.#sinceClear ?? this.log;
  }

  clearLog(): void {
    this.#sinceClear = [];
  }

  /// The last reply to each question asked with `send`: compare its id with the one wanted.
  replies = $state.raw<{ commands?: CommandsReply; tools?: ToolsReply; history?: HistoryReply; call?: CallReply }>({});
  /// The time for the sentences of describe.ts, in milliseconds. It moves with every state, and
  /// with `tick`.
  now = $state(Date.now());

  /// Another process runs the hub, or none does: most of it can only be looked at.
  readonly = $derived(this.mode !== "local");

  /// Once per window, before it is drawn.
  async start(): Promise<void> {
    const hello = await invoke("hub_hello");
    this.mode = hello.mode;
    this.log = hello.log;
    this.#take(hello.state);
    void listen("hub-mode", (mode) => {
      this.mode = mode;
      this.tick();
    });
    void listen("hub", (m) => {
      if (m.type === "state") this.#take(m);
      else if (m.type === "log") {
        this.log = append(this.log, m.items);
        if (this.#sinceClear) this.#sinceClear = append(this.#sinceClear, m.items);
      } else this.replies = { ...this.replies, [m.type]: m };
    });
  }

  /// What the panel asks the hub: the answers to questions arrive in `replies`.
  send(message: HubRequest): void {
    void invoke("hub_send", { message });
  }

  /// "5 min ago" moves on even when the hub is silent.
  tick(): void {
    this.now = Date.now();
  }

  #take(state: Partial<HubState>): void {
    this.state = { ...NOTHING, ...state };
    this.tick();
  }
}

function append(before: LogLine[], items: LogLine[]): LogLine[] {
  const log = [...before, ...items];
  while (log.length > BACKLOG) log.splice(logToDrop(log), 1);
  return log;
}

export const hub = new Hub();
