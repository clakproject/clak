import { untrack } from "svelte";

/// The hub's latest answer to what a page asks for, from this visit on. The one on screen stays
/// until there is another for the same thing: `matches` says which are.
export function replyFor<T>(read: () => T | undefined, matches: (reply: T) => boolean): () => T | undefined {
  const before = untrack(read);
  let reply = $state.raw<T>();
  $effect.pre(() => {
    const next = read();
    if (next && next !== before && matches(next)) reply = next;
  });
  return () => (reply && matches(reply) ? reply : undefined);
}
