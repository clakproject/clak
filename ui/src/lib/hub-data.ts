// What the hub says, as it arrives: the snake_case names are the ones the Rust writes. Next to
// each type, where it is written; whoever changes one changes the other. Times are seconds since
// the epoch.

/// What a command does, as its program declares it (clak-wire, effect.rs).
export type Effect = "read-only" | "destructive";

/// How a call ended (clak-hub, core.rs, `outcome`).
export type Outcome = "ok" | "error" | "timeout" | "closed" | "interrupted";

/// Whether an executable's signature holds (clak-platform).
export type Signed = "valid" | "invalid" | "unsigned" | "unknown";

/// A label and its value, already in words.
export interface Line {
  label: string;
  value: string;
}

// --- the state (clak-hub, core.rs, `snapshot`) --------------------------------------------

export interface HubState {
  type: "state";
  /// No hub: every list is empty and `broker` is null (clak-app, bridge.rs).
  offline: boolean;
  broker: Broker | null;
  sessions: Session[];
  resources: Resource[];
  grants: Grant[];
  blocks: Block[];
  pending: Pending[];
  apps: AllowedApp[];
  connectors: Connector[];
  apis: Api[];
  commands: ProgramCommands[];
  /// Why what the user decides about commands can't be saved.
  commands_error: string | null;
}

export interface Broker {
  pid: number;
  since: number;
  ws_port: number;
  control: string;
  can_ask: boolean;
  bypass_permissions: boolean;
  bypass: { scope: "session" | "all"; session_id: string | null; until: number | null } | null;
}

/// An agent.
export interface Session {
  id: string;
  label: string;
  name: string;
  exe: string | null;
  pid: number;
  signed: Signed;
  signer: string | null;
  cwd: string | null;
  via: "cli" | "mcp";
  since: number;
}

/// A connected program.
export interface Resource {
  id: string;
  /// What agents type; `base` without the "-2" or the user's `suffix`.
  name: string;
  base: string;
  suffix: string | null;
  resource: { app: string; title: string; instance_id: string; publisher: string | null };
  origin: Origin;
  key: string | null;
  status: string | null;
  since: number;
  tools: string[];
  /// This connection's definitions. Older hubs send only the names.
  tools_version?: number;
  effects: Record<string, Effect>;
  /// Its commands as Clak keeps them: `app:<key>`, `mcp:<id>`, `api:<id>`.
  cache: string | null;
  health: Health | null;
}

/// Who connected, according to the operating system: Clak itself, a service the hub reaches, or
/// a process.
export type Origin = { kind: "hub" } | ConnectorOrigin | ProcessOrigin;

/// clak-connectors, live.rs, and clak-apis, model.rs, `origin`.
export interface ConnectorOrigin {
  kind: "connector";
  protocol?: "rest";
  transport?: "stdio" | "app";
  /// With `transport` stdio.
  program?: string;
  command?: string;
  /// Over the network.
  url?: string;
  host?: string;
  secure?: boolean;
  loopback?: boolean;
}

/// clak-platform, `attest_loopback`: empty when the process can't be told.
export interface ProcessOrigin {
  kind?: undefined;
  pid?: number;
  exe?: string;
  signed?: Signed;
  signer?: string | null;
  team?: string | null;
}

export interface Health {
  calls: number;
  errors: number;
  average: number;
  last_at: number;
  last_outcome: Outcome;
}

/// An agent's permission to use a program.
export interface Grant {
  id: string;
  resource_id: string;
  session_id: string;
  since: number;
  /// The commands allowed for the session.
  tools: string[];
  calls: number;
  errors: number;
  /// The calls over, `calls` counts also those in progress.
  finished: number;
  last_call: number | null;
}

export interface Block {
  id: string;
  /// Null once the agent has gone, or before it ever connected.
  session_id: string | null;
  agent: string;
  pid: number;
  program: string;
  since: number;
}

export interface Pending {
  id: string;
  kind: ConsentKind;
  title: string;
}

/// An application the user allowed (permissions.rs).
export interface AllowedApp {
  key: string;
  exe: string;
  name: string;
  signer: string | null;
  since: number;
  /// The user's own name and command for it.
  label: string | null;
  command: string | null;
}

/// clak-connectors, live.rs, `phase`.
export type Phase = "active" | "connecting" | "unreachable" | "token rejected" | "sign-in required" | "off";

/// An MCP server (clak-connectors, hub.rs, `compose`).
export interface Connector {
  id: string;
  name: string;
  url: string;
  transport: "http" | "stdio" | "app";
  /// The command line, with `transport` stdio.
  launch: string | null;
  /// The names of its environment variables.
  env: string[];
  enabled: boolean;
  auth: "oauth" | "token";
  has_token: boolean;
  signin_host: string | null;
  state: Phase;
  error: string | null;
  /// What agents type now; `command` is the user's own.
  cli: string | null;
  command: string | null;
  resource_id: string | null;
  tools: number;
  since: number;
  active_since: number | null;
  icon: string | null;
}

/// clak-apis, model.rs, `AuthKind`.
export type AuthKind = "none" | "bearer" | "header" | "query" | "basic" | "oauth" | "oauth-app";

/// A REST API (clak-apis, hub.rs, `compose`).
export interface Api {
  id: string;
  name: string;
  base_url: string;
  enabled: boolean;
  auth: AuthKind;
  auth_label: string;
  has_secret: boolean;
  state: "active" | "sign-in required" | "off";
  signin_host: string | null;
  cli: string | null;
  command: string | null;
  resource_id: string | null;
  endpoints: number;
  source: string | null;
  since: number;
}

/// How many commands a program has, by what the user decided (commands.rs, `summary`).
export interface ProgramCommands {
  key: string;
  kind: "app" | "mcp" | "api";
  label: string;
  commands: number;
  approved: number;
  off: number;
  asking: number;
  to_review: number;
  version: string;
}

// --- the log (clak-hub, log.rs, `to_json`) --------------------------------------------------

/// What isn't known is left out.
export interface LogLine {
  ts: number;
  text: string;
  kind: "info" | "warn" | "err";
  session_id?: string;
  agent?: string;
  resource_id?: string;
  program?: string;
  grant_id?: string;
  call_id?: string;
}

// --- what is asked, and the replies ---------------------------------------------------------

/// What `hub_send` takes (clak-hub, control_channel.rs, `panel_message`). What gives (approving,
/// lifting a block) works only from the panel of the app hosting the hub.
export type HubRequest = {
  /// Of the commands on screen, for what the user decides about them.
  version?: string;
} & (
  | { type: "revoke"; grant_id: string }
  | { type: "forget_session"; session_id: string }
  | { type: "forget_app"; key: string }
  | { type: "unblock"; id: string }
  | { type: "command_state"; key: string; name: string; state: CommandState; digest: string | null }
  | { type: "approve_all"; key: string; commands: { name: string; digest: string | null }[] }
  | { type: "reset_commands"; key: string }
  | { type: "forget_missing"; key: string }
  | { type: "commands"; key: string }
  | { type: "describe"; resource_id: string }
  | { type: "history"; grant_id: string }
  | { type: "call"; grant_id: string; call_id: string });

/// What answers `commands`, `describe`, `history` and `call`.
export type HubReply = CommandsReply | ToolsReply | HistoryReply | CallReply;

/// Every `hub` event. The state is as the hub sends it: hub.svelte.ts completes it.
export type HubMessage = Partial<HubState> & { type: "state" } | { type: "log"; items: LogLine[] } | HubReply;

export type CommandState = "approved" | "ask" | "off";

/// clak-hub, commands.rs, `panel`. Without `label` and the rest when Clak keeps nothing there.
export interface CommandsReply {
  type: "commands";
  key: string;
  kind?: "app" | "mcp" | "api" | "conn";
  label?: string;
  first_seen?: number;
  /// The one of `ProgramCommands`: another there, and these have changed.
  version?: string;
  commands: KeptCommand[];
}

export interface KeptCommand {
  name: string;
  digest: string | null;
  state: CommandState;
  status: "approved" | "changed" | "new" | "ask" | "off";
  description: string | null;
  input_schema: unknown;
  effect: Effect | null;
  approved: { at: number; how: string } | null;
  changes: Line[];
  first_seen: number;
  missing_since: number | null;
}

/// clak-hub, core.rs, `panel_tools`.
export interface ToolsReply {
  type: "tools";
  resource_id: string | null;
  found: boolean;
  instructions?: string | null;
  tools_version?: number;
  tools: ToolDefinition[];
}

/// A command as its program declares it (clak-hub, wire.rs, `ToolDef`).
export interface ToolDefinition {
  name: string;
  /// Supplied by the hub with the live definition, independent of stored approvals.
  digest: string;
  description: string;
  /// A JSON schema: whatever the program wrote.
  input_schema: Record<string, unknown>;
  effect?: Effect;
}

/// clak-hub, core.rs, `panel_history`: the calls, most recent first.
export interface HistoryReply {
  type: "history";
  grant_id: string | null;
  found: boolean;
  limit?: number;
  calls: { id: string; tool: string; at: number; seconds: number; outcome: Outcome; detail: boolean }[];
  stats: { tool: string; calls: number; errors: number; seconds: number }[];
}

/// clak-hub, core.rs, `panel_call`: one call in full.
export type CallReply =
  | {
      type: "call";
      grant_id: string;
      call_id: string;
      found: true;
      tool: string;
      at: number;
      seconds: number;
      outcome: Outcome;
      /// Whether the hub still has what was sent and what came back.
      kept: boolean;
      arguments: unknown;
      result: { is_error: boolean; content: unknown } | null;
    }
  /// `remote`: the hub is in another process, which never sends a call in full.
  | { type: "call"; grant_id: string | null; call_id: string | null; found: false; remote?: true };

// --- a question (clak-hub, consent.rs, `to_json`) ---------------------------------------------

export type ConsentKind = "session" | "call" | "use" | "app" | "confirm" | "change";

export interface ConsentRequest {
  id: string;
  kind: ConsentKind;
  title: string;
  question: string;
  who: Line[];
  what: Line[];
  tools: ConsentTool[];
  warning: string | null;
  note: string;
  /// What the agent sends, secrets masked: only in a command's question.
  arguments: Line[];
  choices: {
    scopes: { value: ConsentScope; label: string }[];
    always: string | null;
    block: string | null;
  } | null;
  form: { fields: FormField[] } | null;
  page: { url: string; before: string; host: string; after: string; wait: boolean; warnings: string[] } | null;
  /// From the app that shows it (clak-app, prompt.rs, `request`).
  queue: ConsentQueue;
  shown: boolean;
  /// The seconds left to answer, when it was read.
  left: number;
}

export type ConsentScope = "once" | "session" | "approve";

export interface ConsentQueue {
  id: string;
  position: number;
  total: number;
}

export interface ConsentTool {
  name: string;
  description: string;
  effect: Effect | null;
  /// "new", "changed": why it asks.
  note: string | null;
  /// What changed since the user approved it.
  changes: Line[];
  parameters: Line[];
}

/// A field of a server's form (clak-hub, elicitation.rs).
export type FormField = {
  name: string;
  title: string;
  description: string | null;
  required: boolean;
  default: unknown;
} & (
  | { kind: "text"; min_length: number | null; max_length: number; pattern: string | null; format: string | null }
  | { kind: "number"; integer: boolean; minimum: number | null; maximum: number | null }
  | { kind: "boolean" }
  | { kind: "choice"; options: { value: string; label: string }[] }
  | { kind: "choices"; options: { value: string; label: string }[]; min_items: number | null; max_items: number | null }
);
