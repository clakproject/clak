// What the app itself says to its pages, besides the hub's data (hub-data.ts): as the Rust of
// clak-app writes it, named next to each type. The keys of what a page sends in a form are
// snake_case; a command's own arguments are camelCase, as Tauri wants them (backend.ts).
import type { AuthKind, HubState, LogLine } from "./hub-data.ts";

/// Where the hub is: in this app, in another process, nowhere (bridge.rs).
export type Mode = "local" | "remote" | "offline";

export interface Hello {
  mode: Mode;
  home: string;
  state: Partial<HubState>;
  log: LogLine[];
}

/// clak-hub, core.rs, `try_command`.
export type TryResult =
  | { ok: true; is_error: boolean; content: unknown; seconds: number }
  | { ok: false; message: string };

// --- the updates (updates.rs) ---------------------------------------------------------------

export interface UpdateStatus {
  newer: { version: string; url: string } | null;
  checked: number | null;
  error: string | null;
  checking: boolean;
}

export type UpdateProgress =
  | { version: string; downloaded: number; total: number | null }
  | { version: string; installing: true }
  | { error: string };

// --- the settings (agents.rs, commands.rs, config_file.rs) ------------------------------------

export type Preference =
  | "notifications" | "consent_sound" | "connection_sound" | "update_check" | "auto_update" | "server_icons" | "autostart";

export interface SettingsStatus {
  autostart: { state: "on" | "off" | "disabled" | "elsewhere"; registered: string | null; installed: boolean };
  notifications: boolean;
  consent_sound: boolean;
  connection_sound: boolean;
  update_check: boolean;
  auto_update: boolean;
  server_icons: boolean;
  update: UpdateStatus;
  home: string;
  version: string;
}

/// A row of Settings › Integration.
export interface AgentsRow {
  id: string;
  name: string;
  state: string;
  tone: "ok" | "warn" | "err" | "off";
  path: string;
  primary: string | null;
  remove: string | null;
  help: string | null;
  copy: boolean;
}

export interface AgentsStatus {
  cli: string | null;
  shim: string | null;
  shim_name: string;
  path: AgentsRow | null;
  skills: AgentsRow[];
  clients: AgentsRow[];
}

export interface ConfigExport {
  path: string;
  counts: { connectors: number; apis: number };
}

export type ConfigImport =
  | { kind: string; name: string; ok: true; added: boolean }
  | { kind: string; name: string; ok: false; message: string };

// --- the backup (backup.rs, and the crate clak-backup) ----------------------------------------

export interface BackupStatus {
  enabled: boolean;
  folder: string | null;
  keep: number;
  /// Whether one was chosen, never the password.
  password: boolean;
  last: { at: number; file: string | null; error: string | null } | null;
}

export interface BackupHeader {
  created: number;
  computer: string;
  system: string;
  clak: string;
}

export type BackupKind = "app" | "connector" | "api";

export interface BackupItem {
  id: string;
  kind: BackupKind;
  name: string;
  detail: string;
  state: "ready" | "secret" | "here" | "warn" | "blocked";
  message: string | null;
  chosen: boolean;
  /// Whether the user can point to where it is now.
  locate: boolean;
}

export interface BackupPlan {
  header: BackupHeader;
  /// Made on another system.
  foreign: boolean;
  counts: { connectors: number; apis: number; apps: number; commands: number };
  items: BackupItem[];
}

export interface BackupOutcome {
  id: string;
  kind: BackupKind;
  name: string;
  ok: boolean;
  message: string;
}

// --- MCP servers (editors.rs, and clak-discovery) ---------------------------------------------

/// A server found on this computer (clak-discovery, `Found::to_json`), and what it is called in
/// Clak if it is already there.
export type Found = {
  key: string;
  source: string;
  name: string;
  evidence: "profile" | "bundle" | "app" | "executable" | "verified";
  hint: string;
  problem: string | null;
  added: string | null;
} & ({ transport: "stdio"; program: string; args: string[]; env: string[] } | { transport: "http"; url: string; token: boolean });

export type ImportResult = { key: string; ok: true; name: string; message: string } | { key: string; ok: false; message: string };

export interface ConnectorDraft {
  target: { id: string; name: string; url: string; command: string | null; oauth: boolean; stdio: boolean } | null;
  name: string;
  command: string;
  url: string;
  can_choose: boolean;
  stdio: boolean;
  launch: string;
  env_names: string[];
  from_link: boolean;
  /// The link carried a token: it stays in the app.
  link_token: boolean;
  sign_in: boolean;
  /// From a link on an existing server: only its sign-in changes.
  restricted: boolean;
  had_credential: boolean;
  oauth: boolean;
  reauth: boolean;
  /// Milliseconds until the button lights up.
  armed_in: number;
}

export interface ConnectorForm {
  name: string;
  command: string;
  url: string;
  oauth: boolean;
  token: string;
  link_token: boolean;
  drop_token: boolean;
  reauth: boolean;
  client_id: string;
  client_secret: string;
  stdio: boolean;
  launch: string;
  env: string;
  drop_env: boolean;
}

/// Of an address, or of a program; only `problem` when the window is no longer valid.
export interface ConnectorCheck {
  problem: string | null;
  auto?: string | null;
  can_probe?: boolean;
  permissions_restart?: boolean;
  armed?: boolean;
  /// An address.
  host?: string | null;
  unencrypted?: boolean;
  needs_sign_in?: boolean;
  token_changes?: boolean;
  show_reauth?: boolean;
  keeps_token?: boolean;
  /// A program.
  missing?: boolean;
  program?: string | null;
  program_changes?: boolean;
  keeps_env?: boolean;
}

export interface ProbeResult {
  ok: boolean;
  message: string;
  sign_in: boolean;
}

// --- REST APIs (editors.rs, and clak-apis, model.rs) --------------------------------------------

export interface ApiAuth {
  kind: AuthKind;
  name: string | null;
  authorization_url: string | null;
  token_url: string | null;
  scope: string | null;
  client_id: string | null;
}

export type ParameterPlace = "path" | "query" | "header" | "body";
export type ParameterType = "string" | "integer" | "number" | "boolean" | "array" | "object";

export interface ApiParameter {
  name: string;
  in: ParameterPlace;
  type: ParameterType;
  required: boolean;
  description: string | null;
  default: string | null;
  choices: string[] | null;
  schema: Record<string, unknown> | null;
}

export interface ApiEndpoint {
  name: string;
  method: string;
  path: string;
  description: string | null;
  parameters: ApiParameter[];
  body: "json" | "form" | null;
  body_schema: Record<string, unknown> | null;
  body_required: boolean;
}

export interface ApiDraft {
  target: {
    id: string;
    name: string;
    command: string | null;
    base_url: string;
    auth: ApiAuth;
    source: string | null;
    endpoints: ApiEndpoint[];
  } | null;
  had_secret: boolean;
  sign_in: boolean;
}

export interface ApiForm {
  name: string;
  command: string;
  base_url: string;
  auth: { kind: AuthKind; name: string; authorization_url: string; token_url: string; scope: string; client_id: string };
  secret: string;
  drop_secret: boolean;
  client_secret: string;
  reauth: boolean;
  endpoints: ApiEndpoint[];
  source: string | null;
}

/// Only `problem` when the window is no longer valid.
export interface ApiCheck {
  problem: string | null;
  unencrypted?: boolean;
  auto?: string | null;
  needs_sign_in?: boolean;
  keeps_secret?: boolean;
  permissions_restart?: boolean;
  show_reauth?: boolean;
  has_client_secret?: boolean;
}

/// An OpenAPI document that was read.
export interface ApiImport {
  name: string;
  base_url: string | null;
  auth: ApiAuth;
  endpoints: ApiEndpoint[];
  skipped: string[];
  version: string;
}

export interface EndpointDraft {
  endpoint: ApiEndpoint | null;
  methods: string[];
  places: ParameterPlace[];
  types: ParameterType[];
}

export interface EndpointCheck {
  problem: string | null;
  auto: string;
}
