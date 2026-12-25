import { untrack } from "svelte";
import { hub } from "../lib/hub.svelte.ts";

/// Each visit asks anew. A late reply for another page doesn't interrupt what's on
/// screen. On the next state or clock tick the hub's latest answer is checked again.
export function replyFor<T>(read: () => T | undefined, matches: (reply: T) => boolean, refresh: () => void) {
  const before = read();
  const latest = $derived(read());
  let reply = $state.raw<T>();
  $effect.pre(() => {
    void hub.state;
    void hub.mode;
    refresh();
    reply = untrack(read);
  });
  $effect.pre(() => {
    if (latest && matches(latest)) reply = latest;
  });
  return () => reply && reply !== before && matches(reply) ? reply : undefined;
}
