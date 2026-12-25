// The one door to the app: its commands and its events, each with its types. Tauri puts
// `window.__TAURI__` there before any script of a page (withGlobalTauri); the screenshots put
// docs/screenshots/demo.js in its place. No other file names it.
import type {
  AgentsStatus, ApiCheck, ApiDraft, ApiEndpoint, ApiForm, ApiImport, BackupHeader, BackupOutcome, BackupPlan,
  BackupStatus, ConfigExport, ConfigImport, ConnectorCheck, ConnectorDraft, ConnectorForm, EndpointCheck,
  EndpointDraft, Found, Hello, ImportResult, Mode, Preference, ProbeResult, SettingsStatus, TryResult,
  UpdateProgress, UpdateStatus,
} from "./app-data.ts";
import type { ConsentQueue, ConsentRequest, ConsentScope, HubMessage, HubRequest } from "./hub-data.ts";

/// The commands of `invoke_handler` (clak-app, main.rs): what each takes and what it answers.
/// One that fails rejects with a sentence for the user, empty when there is nothing to say.
export interface Commands {
  hub_hello: () => Hello;
  hub_send: (args: { message: HubRequest }) => null;
  program_try: (args: { resourceId: string; tool: string; digest: string; arguments: Record<string, unknown> }) => TryResult;
  program_suffix: (args: { resourceId: string; suffix: string }) => string;
  bring_to_front: (args: { id: string }) => null;
  app_launch: (args: { key: string }) => null;
  app_edit: (args: { key: string; label: string; command: string; exe: string | null }) => null;
  app_choose: (args: { exe: string }) => string | null;
  bypass_set: (args: { mode: "off" | "hour" | "until_quit"; sessionId?: string | null }) => null;

  consent_request: (args: { id: string }) => ConsentRequest | null;
  consent_answer: (args: { id: string; allow: boolean; always?: boolean; scope?: ConsentScope; block?: boolean }) => null;
  /// Rejects with a `Refused` (question/answer.ts): what is wrong, field by field.
  consent_fill: (args: { id: string; action: "accept" | "decline" | "cancel"; content?: Record<string, unknown> }) => null;
  consent_open: (args: { id: string }) => boolean;
  consent_command: (args: { id: string }) => null;
  consent_resize: (args: { id: string; height: number }) => null;
  consent_front: () => null;

  flyout_resize: (args: { height: number }) => null;
  open_panel: (args: { tab: string | null }) => null;
  quit: () => null;

  /// `data:` URLs; null for what has no icon of its own.
  app_icon: (args: { path: string; size: number }) => string | null;
  server_icon: (args: { source: string; size: number }) => string | null;

  prefs_set: (args: { name: Preference; value: boolean }) => null;
  settings_status: () => SettingsStatus;
  settings_open: (args: { target: "startup" | "notifications" | "home" }) => null;
  update_status: () => UpdateStatus;
  update_check_now: () => UpdateStatus;
  update_open: () => null;
  update_install: () => null;
  config_export: () => ConfigExport | null;
  config_import: () => ConfigImport[] | null;
  config_secrets_in_commands: () => string[];

  agents_status: () => AgentsStatus;
  agents_add: (args: { id: string }) => string | null;
  agents_remove: (args: { id: string }) => string | null;
  agents_snippet: (args: { id: string }) => string | null;
  agents_choose_shim: () => boolean;
  /// What to say below each row it touched, by the row's id.
  agents_repair: () => Record<string, string>;

  backup_status: () => BackupStatus;
  backup_configure: (args: { folder?: string; password?: string; keep?: number; enabled?: boolean }) => BackupStatus;
  backup_now: () => BackupStatus;
  backup_choose_folder: () => string | null;
  backup_restore_pick: () => { path: string; header: BackupHeader } | null;
  backup_restore_open: (args: { path: string; password: string }) => BackupPlan;
  backup_restore_locate: (args: { id: string }) => BackupPlan | null;
  backup_restore_apply: (args: { ids: string[] }) => BackupOutcome[];
  backup_restore_cancel: () => null;

  /// The dialogs' window: as tall as `height`, shown; without one, only shown.
  editor_fit: (args: { height?: number }) => null;
  editor_stop: () => null;
  editor_close: () => null;

  connector_open: (args: { id: string | null; signIn: boolean; candidate?: string }) => null;
  connector_draft: () => ConnectorDraft | null;
  connector_check: (args: { form: ConnectorForm }) => ConnectorCheck;
  connector_probe: (args: { form: ConnectorForm }) => ProbeResult;
  connector_save: (args: { form: ConnectorForm }) => null;
  connector_enable: (args: { id: string; on: boolean }) => null;
  connector_retry: (args: { id: string }) => null;
  connector_remove: (args: { id: string }) => null;
  connector_import_list: () => Found[];
  connector_check_local: () => Found[];
  connector_import: (args: { keys: string[] }) => ImportResult[];

  api_open: (args: { id: string | null; signIn: boolean }) => null;
  api_draft: () => ApiDraft | null;
  api_check: (args: { form: ApiForm }) => ApiCheck;
  api_import: (args: { source: string }) => ApiImport;
  api_browse: () => string | null;
  api_save: (args: { form: ApiForm }) => null;
  api_enable: (args: { id: string; on: boolean }) => null;
  api_remove: (args: { id: string }) => null;

  endpoint_open: (args: { endpoint: ApiEndpoint | null; taken: string[]; tag: number }) => null;
  endpoint_draft: () => EndpointDraft | null;
  endpoint_check: (args: { endpoint: ApiEndpoint }) => EndpointCheck;
  endpoint_done: (args: { endpoint: ApiEndpoint }) => null;
}

/// The events every window hears.
export interface Events {
  hub: HubMessage;
  "hub-mode": Mode;
  /// The panel, already open, is asked for a tab ("status:history:<grant id>").
  "panel-tab": string;
  "flyout-shown": null;
  "consent-shown": string;
  "consent-queue": ConsentQueue;
  /// Turned on or off in Settings.
  "server-icons": boolean;
  update: UpdateStatus;
  "update-progress": UpdateProgress;
  backup: BackupStatus;
}

/// The ones sent to one window: heard with `listenHere`, so that no other takes them.
export interface WindowEvents {
  "connector-status": string;
  "api-status": string;
  "endpoint-result": { tag: number; endpoint: ApiEndpoint | null };
}

type Listen = (event: string, handler: (e: { payload: unknown }) => void) => Promise<() => void>;

declare global {
  interface Window {
    __TAURI__: {
      core: { invoke(command: string, args: object): Promise<unknown> };
      event: { listen: Listen };
      webviewWindow: { getCurrentWebviewWindow(): { listen: Listen } };
    };
  }
}

export function invoke<C extends keyof Commands>(command: C, ...[args]: Parameters<Commands[C]>): Promise<ReturnType<Commands[C]>> {
  return window.__TAURI__.core.invoke(command, args ?? {}) as Promise<ReturnType<Commands[C]>>;
}

/// The promise gives what stops listening.
export function listen<E extends keyof Events>(event: E, handler: (payload: Events[E]) => void): Promise<() => void> {
  return window.__TAURI__.event.listen(event, (e) => handler(e.payload as Events[E]));
}

export function listenHere<E extends keyof WindowEvents>(event: E, handler: (payload: WindowEvents[E]) => void): Promise<() => void> {
  return window.__TAURI__.webviewWindow.getCurrentWebviewWindow().listen(event, (e) => handler(e.payload as WindowEvents[E]));
}

/// What a failed command says, as text; empty when there is nothing to say.
export function errorText(error: unknown): string {
  return typeof error === "string" ? error : error instanceof Error ? error.message : String(error ?? "");
}
