// The first steps, in Status until each has been done once: an agent, a program, a command.
// What was done stays ticked after the agent has gone, so it is remembered on this computer,
// as is the user's choice to hide them. Whoever already has programs when Clak first looks
// never sees them.
"use strict";

const FirstRun = (() => {
  const { el } = Clak;
  const STORE = "clak.first-run";
  const PROMPT = "Use clak to see which programs are connected. Then run one command that only reads, and show me the result.";

  /// { agent, program, call }: the steps done so far; "over" once hidden or all done; null
  /// before the first look.
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(STORE)); } catch { /* a first look */ }

  const keep = (next) => {
    if (JSON.stringify(next) === JSON.stringify(kept)) return;
    kept = next;
    try { localStorage.setItem(STORE, JSON.stringify(kept)); } catch { /* only for now */ }
  };

  const some = (list, test = () => true) => (list || []).some(test);

  const hasProgram = (state) =>
    some(state.apps) || some(state.connectors) || some(state.apis) || some(state.resources, (r) => r.origin?.kind !== "hub");

  /// Brings the steps up to date with the hub. The log has what came and went before the
  /// panel opened.
  const look = (state) => {
    if (kept === "over") return;
    if (!kept && (hasProgram(state) || some(state.commands))) return keep("over");
    const log = Panel.log();
    const done = {
      agent: !!kept?.agent || some(state.sessions) || some(log, (line) => line.session_id),
      program: !!kept?.program || hasProgram(state),
      call: !!kept?.call || some(state.grants, (g) => g.calls > 0) || some(log, (line) => line.call_id),
    };
    keep(done.agent && done.program && done.call ? "over" : done);
  };

  const step = (number, done, title, detail, button) =>
    el("li", { class: "step" + (done ? " done" : ""), "data-id": `step:${number}`, "aria-label": done ? `${title}: done` : null },
      done ? Icons.icon("ok", "mark") : el("span", { class: "mark", "aria-hidden": "true" }, String(number)),
      el("div", { class: "lines" },
        el("strong", null, title),
        done ? null : detail),
      done ? null : button);

  /// The steps, or null when there is nothing left to show. `redraw` after hiding them.
  const card = (state, redraw) => {
    look(state);
    if (kept === "over") return null;
    const hide = () => {
      keep("over");
      redraw();
    };
    const text = (line) => el("div", { class: "quiet" }, line);
    return [
      Kit.section("Get started", { right: el("button", { class: "small bare", title: "Don't show these steps again", onclick: hide }, "Hide") }),
      el("ol", { class: "card group steps" },
        step(1, kept.agent, "Connect an agent", text("Install the clak skill, or add Clak to an MCP client. The agent shows up here the first time it uses clak."),
          el("button", { onclick: () => Panel.show("settings:integration") }, "Integration")),
        step(2, kept.program, "Connect a program", text("Open an application that has a Clak extension, or add an MCP server or a REST API."),
          el("button", { onclick: () => Panel.show("programs") }, "Programs")),
        step(3, kept.call, "Try a command", [text("Give this to your agent. Clak asks you before the command runs."),
          el("div", { class: "code" }, el("span", { class: "selectable" }, PROMPT), Kit.iconButton("copy", "Copy", () => Kit.copy(PROMPT)))])),
    ];
  };

  return { card };
})();
