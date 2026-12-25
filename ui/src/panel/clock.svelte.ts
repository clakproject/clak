import { untrack } from "svelte";
import { hub } from "../lib/hub.svelte.ts";
import type { Tab } from "./routes.ts";

// The footer always shows hub.now. Each page takes the time of the latest hub state,
// then ticks only while visible. Programs moves every 30 seconds, the others every 15.
export const clock = $state({ status: hub.now, programs: hub.now, settings: hub.now });

export function startClock(current: () => Tab | undefined) {
  $effect.pre(() => {
    void hub.state;
    void hub.mode;
    clock.status = clock.programs = clock.settings = untrack(() => hub.now);
  });

  $effect(() => {
    const short = setInterval(() => {
      hub.tick();
      const page = current();
      if (page === "status" || page === "settings") clock[page] = hub.now;
    }, 15000);
    const long = setInterval(() => {
      if (current() === "programs") clock.programs = Date.now();
    }, 30000);
    return () => {
      clearInterval(short);
      clearInterval(long);
    };
  });
}
