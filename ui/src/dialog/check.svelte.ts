// The app's check of a dialog's form, asked again as the user writes.
import { errorText } from "../lib/backend.ts";
import { latest } from "./latest.ts";

export class Check<Answer extends { problem: string | null }> {
  /// The last answer. While a newer one is awaited its `problem` is gone (undefined: nothing
  /// can be saved) and the rest stays.
  result = $state.raw<Partial<Answer>>({});
  #turn = latest();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #ask: () => Promise<Answer>;
  #pause: number;

  /// `pause`: how long the writing has to stop for before the app is asked.
  constructor(ask: () => Promise<Answer>, pause = 0) {
    this.#ask = ask;
    this.#pause = pause;
  }

  async refresh(): Promise<void> {
    clearTimeout(this.#timer);
    const current = this.#turn.next();
    const answer = await this.#ask().catch((e) => ({ problem: errorText(e) }) as Partial<Answer>);
    if (current()) this.result = answer;
  }

  /// The form changed. `also`: what else of the last answer no longer holds.
  change(also?: Partial<Answer>): void {
    this.#turn.skip();
    this.result = { ...this.result, problem: undefined, ...also };
    clearTimeout(this.#timer);
    if (this.#pause) this.#timer = setTimeout(() => void this.refresh(), this.#pause);
    else void this.refresh();
  }

  /// The form is another one: nothing of the last answer holds.
  forget(): void {
    this.result = {};
  }
}
