import { hub } from "../lib/hub.svelte.ts";
import { clock } from "./clock.svelte.ts";
import { replyFor } from "./reply.svelte.ts";

/// The connected program and the review page both ask for a fresh list on entry, then
/// again when the summary (including the commands' version) changes.
export function commandList(key: () => string | undefined) {
  const program = $derived(key());
  const summary = $derived(hub.state.commands.find((p) => p.key === program));
  let asked: string | undefined;
  $effect(() => {
    if (!program) return;
    const seen = JSON.stringify([program, summary]);
    if (asked === seen) return;
    asked = seen;
    hub.send({ type: "commands", key: program });
  });
  return replyFor(() => hub.replies.commands, (reply) => reply.key === program, () => void clock.programs);
}
