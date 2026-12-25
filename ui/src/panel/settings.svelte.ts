import { tick } from "svelte";
import type { BackupStatus, Preference, SettingsStatus, UpdateProgress } from "../lib/app-data.ts";
import { invoke, listen } from "../lib/backend.ts";
import { clock } from "./clock.svelte.ts";

/// What the app says about itself. Refresh on opening Settings and on returning to the
/// window: Login Items and Task Manager can change things behind our back.
class Settings {
  data = $state<SettingsStatus | null>(null);
  message = $state("");
  progress = $state.raw<UpdateProgress | null>(null);
  secrets = $state.raw<string[]>([]);
  backup = $state.raw<BackupStatus | null>(null);
  backupError = $state("");

  start() {
    void listen("backup", (status) => this.backup = status);
    void listen("update", (update) => {
      if (this.data) this.data.update = update;
    });
    void listen("update-progress", (progress) => this.progress = progress);
    void this.refresh();
  }

  async refresh() {
    try {
      this.data = await invoke("settings_status");
    } catch (e) {
      this.message = String(e);
    }
    clock.settings = Date.now();
    await tick();
    this.secrets = await invoke("config_secrets_in_commands").catch(() => []) ?? [];
    await tick();
    try {
      this.backup = await invoke("backup_status");
    } catch (e) {
      this.backupError = String(e);
    }
  }

  async open(target: "startup" | "notifications" | "home") {
    try {
      await invoke("settings_open", { target });
    } catch (e) {
      this.message = String(e);
    }
  }

  async set(name: Preference, value: boolean) {
    try {
      await invoke("prefs_set", { name, value });
      if (name === "autostart") {
        this.message = "";
        await this.refresh();
      }
    } catch (e) {
      this.message = name === "autostart" ? `Couldn't turn it ${value ? "on" : "off"}: ${e}` : String(e);
      await this.refresh();
      throw e; // The switch goes back.
    }
  }
}

export const settings = new Settings();
