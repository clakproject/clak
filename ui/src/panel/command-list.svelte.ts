import { untrack } from "svelte";
import type { CommandsReply } from "../lib/hub-data.ts";
import { hub } from "../lib/hub.svelte.ts";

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

  // Keep the rows in place until the details match the summary. Either may arrive
  // first. A late reply for an older version must not put its buttons back.
  const before = untrack(() => hub.replies.commands);
  let reply = $state.raw<CommandsReply>();
  const current = (list: CommandsReply) => list.version === summary?.version || (!summary && list.kind === "conn");
  $effect.pre(() => {
    const next = hub.replies.commands;
    if (!next || next === before || next.key !== program) return;
    // Older hubs can send a list without a version. It is still useful to read.
    if (current(next) || (hub.readonly && next.version === undefined)) reply = next;
  });
  return {
    get data() { return reply?.key === program ? reply : undefined; },
    get stale() { return !!reply && !current(reply); },
  };
}
