// What the app tells the window of a question besides the question itself (clak-app, prompt.rs):
// that it came in sight, and its place among the others.
import { listen } from "../lib/backend.ts";
import type { ConsentQueue } from "../lib/hub-data.ts";

export class QuestionWindow {
  /// When it last came in sight. The windows wait hidden for their turn: null until then.
  seen = $state<number | null>(null);
  queue = $state.raw<ConsentQueue | null>(null);

  /// Listened to before the question is asked for: it can come in sight meanwhile.
  static async of(id: string): Promise<QuestionWindow> {
    const view = new QuestionWindow();
    await Promise.all([
      listen("consent-shown", (shown) => {
        if (shown === id) view.seen = Date.now();
      }),
      listen("consent-queue", (queue) => {
        if (queue?.id === id) view.queue = queue;
      }),
    ]);
    return view;
  }
}
