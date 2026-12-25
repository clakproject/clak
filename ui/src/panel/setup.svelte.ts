import { SvelteSet } from "svelte/reactivity";
import type { AgentsStatus } from "../lib/app-data.ts";
import { invoke } from "../lib/backend.ts";
import { copy } from "../lib/clipboard.ts";
import { mac } from "../lib/platform.ts";

/// Integration is read when the panel opens, even if Settings is not yet visible.
/// A note belongs to its row and outlives a refresh of the list.
class Setup {
  data = $state.raw<(Partial<AgentsStatus> & Pick<AgentsStatus, "skills" | "clients">) | null>(null);
  messages = $state<Record<string, string | null>>({});
  busy = new SvelteSet<string>();

  start() {
    // On the Mac there's no installer to repair links to a copy that's gone.
    if (mac) {
      void invoke("agents_repair").then((done) => {
        if (done && Object.keys(done).length) {
          Object.assign(this.messages, done);
          void this.refresh();
        }
      }).catch(() => {});
    }
    void this.refresh();
  }

  async refresh() {
    try {
      this.data = await invoke("agents_status");
    } catch (e) {
      this.data ??= { skills: [], clients: [] };
      this.messages.path = String(e);
    }
  }

  async run(command: "agents_add" | "agents_remove", id: string) {
    if (this.busy.has(id)) return;
    this.busy.add(id);
    delete this.messages[id];
    try {
      this.messages[id] = await invoke(command, { id });
    } catch (e) {
      this.messages[id] = String(e);
    }
    this.busy.delete(id);
    await this.refresh();
  }

  async copy(id: string, done = "Copied") {
    const text = await invoke("agents_snippet", { id }).catch(() => null);
    if (!text) return;
    await copy(text);
    this.messages[id] = done;
  }

  async chooseShim() {
    try {
      if (await invoke("agents_choose_shim")) await this.refresh();
    } catch (e) {
      this.messages.shim = String(e);
    }
  }
}

export const setup = new Setup();
