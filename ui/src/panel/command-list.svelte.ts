import { hub } from "../lib/hub.svelte.ts";
import { clock } from "./clock.svelte.ts";
import { replyFor } from "./reply.svelte.ts";

/// The connected program and the review page both ask for a fresh list on entry, then
/// again when the summary (including the commands' version) changes.
export function commandList(key: () => string | undefined, review = false) {
  let asked: string | undefined;
  $effect(() => {
    const program = key();
    if (!program) return;
    const seen = JSON.stringify([program, hub.state.commands.find((p) => p.key === program) ?? null]);
    if (asked === seen) return;
    asked = seen;
    hub.send({ type: "commands", key: program });
  });
  return replyFor(() => hub.replies.commands, (reply) => reply.key === key(), () => {
    void clock.programs;
    if (!review) void hub.replies.commands;
  });
}
