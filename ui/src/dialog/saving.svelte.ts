// The saving of a server or an API: with OAuth it waits for the sign-in, whose steps the app says.
import { errorText, invoke, listenHere } from "../lib/backend.ts";

export class Saving {
  busy = $state(false);
  /// The sign-in is under way, and its step.
  signing = $state(false);
  step = $state("");
  error = $state("");

  /// Once per window: `steps` is the event with the steps.
  start(steps: "api-status" | "connector-status"): void {
    void listenHere(steps, (text) => {
      if (this.signing) this.step = text;
    });
  }

  /// Once saved the window closes by itself. If it wasn't, `error` says why.
  async run(save: () => Promise<unknown>, signIn: boolean): Promise<void> {
    this.error = "";
    this.step = "Starting…";
    this.signing = signIn;
    this.busy = true;
    try {
      await save();
    } catch (e) {
      this.error = errorText(e);
      this.busy = this.signing = false;
    }
  }

  /// The first click stops what is under way (`also`: something else than the saving); the window
  /// stays.
  cancel(also = false): void {
    void invoke(this.busy || also ? "editor_stop" : "editor_close");
  }
}
