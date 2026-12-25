// A program's commands as Clak keeps them, and what the user decided about each: off, asking
// every time, or always approved (it runs, as it is, for every agent the user lets use the
// program). One row per command: its name, which opens what it does and what changed since
// it was approved, and the three states to choose from. Shared by the panel's pages; the hub
// answers `commands` with the list.
//
// Approving, or turning a command back on, is only for the app hosting the hub
// (`canApprove`): on the channel any process could ask, an agent included.
//
// What a command does ("Read-only", "Destructive") is a mark Clak doesn't check (Clak.effectMark):
// nothing is approved because of it unless the user says so.
"use strict";

const Commands = (() => {
  const { el } = Clak;
  const D = Describe;

  /// The three states, as the hub names them: the icon, what the row says to a screen reader
  /// and on hover.
  const STATES = [
    ["off", "deny", "Disabled", "Disabled: agents can't run it, nor see it"],
    ["ask", "ask", "Ask every time", "Ask every time: each call asks you"],
    ["approved", "approve", "Always approved", "Always approved: it runs without asking, as it is, for every agent you let use the program. If it changes, it asks again"],
  ];

  /// What needs the user, next to the name: the rest is said by the state chosen.
  const NOTE = { changed: ["Changed", "warn"], new: ["New", "accent"] };

  /// The rows opened by hand, and the order the page was first drawn in: a command whose
  /// state changes stays where it is.
  const opened = new Set();
  let order = { key: null, names: [] };
  /// The commands listed to approve together, waiting for the user's yes: "all", "read-only"
  /// or null.
  let approving = null;

  const lines = (items) =>
    el("dl", { class: "facts changes" }, items.flatMap((l) => [el("dt", null, l.label), el("dd", { class: "selectable" }, l.value)]));

  const approvedLine = (c, now) => {
    if (!c.approved) return null;
    const how = { question: "from a question", panel: "here", connect: "when it connected", restored: "from a backup", inherited: "from the previous version" }[c.approved.how] || "";
    // Approved once but asking now (or changed since): when it was, not that it is.
    const word = c.status === "approved" ? "Approved" : "Last approved";
    return el("div", { class: "quiet" }, `${word} ${D.ago(c.approved.at, now)} ${how}`.trim());
  };

  /// What a command does now: one that is new, or changed since it was approved, asks.
  const effective = (c) => (c.status === "approved" ? "approved" : c.status === "off" ? "off" : "ask");

  /// The state in force of one command, as an icon with its name, for a list where it can't be changed.
  /// Nothing for a command Clak doesn't keep.
  const mark = (c) => {
    if (!c || c.missing_since) return null;
    const [state, glyph, label, help] = STATES.find(([s]) => s === effective(c));
    return el("span", { class: `decided ${state}`, role: "img", "aria-label": label, title: help }, Icons.icon(glyph));
  };

  /// Under a list with marks of what the commands do: whose word it is.
  const effectNote = (list) =>
    list.some((c) => c.effect) ? el("div", { class: "quiet effect-note" }, "Read-only and destructive come from the program, or from a REST API's HTTP method. Clak doesn't check.") : null;

  /// The way to a program's commands from its row in the list, also while it is off or
  /// closed: how many run without asking, how many wait for a review.
  const link = (state, key) => {
    const kept = (state.commands || []).find((p) => p.key === key);
    if (!kept) return null;
    return el("button", { class: "link", title: "Which commands run without asking", onclick: () => Panel.show(`programs:commands:${key}`) },
      kept.to_review ? `${D.plural(kept.to_review, "command", "commands")} to review` : `${D.plural(kept.approved, "approved command", "approved commands")}`);
  };

  /// The three states, the one in force chosen. Approving names the version on screen: one
  /// that changed meanwhile isn't approved.
  const selector = (c, key, options) => {
    const { send, canApprove } = options;
    const now = effective(c);
    return el("div", { class: "segmented states", role: "radiogroup", "aria-label": `${c.name}: what agents may do` },
      STATES.map(([state, glyph, label, help]) => {
        const chosen = state === now;
        // Choosing "ask" again settles one that changed: it asks by the user's choice.
        const same = chosen && !(state === "ask" && c.status === "changed");
        const locked = state !== "off" && !canApprove;
        const title = locked ? `${label}: only in the Clak app where the hub runs`
          : state === "approved" && c.status === "changed" ? "Approve the change: it runs without asking, as it is now"
            : help;
        return el("button", {
          class: state + (chosen ? " on" : ""), type: "button", role: "radio", "aria-checked": String(chosen), "aria-label": label, title,
          disabled: locked && !chosen,
          onclick: () => !same && !locked && send({ type: "command_state", key, name: c.name, state, digest: c.digest }),
        }, Icons.icon(glyph));
      }));
  };

  /// One command: its name, which opens what it does, and its state.
  const row = (c, key, options) => {
    const id = `${key}/${c.name}`;
    const open = opened.has(id);
    const note = c.missing_since ? ["No longer offered", "off"] : NOTE[c.status];
    const changes = c.changes || [];
    const head = el("button", { class: "plain command-name", type: "button", "aria-expanded": String(open), title: "What it does" },
      Icons.icon("chevron", "command-chevron"),
      el("span", { class: "mono strong ellipsis" }, c.name),
      note ? Kit.badge(note[0], note[1]) : null,
      Clak.effectMark(c.effect));
    // The version as an attribute too: another one redraws the row even when it reads the same,
    // or its buttons would go on naming the old one.
    const node = el("div", { class: "command-row" + (open ? " open" : ""), "data-id": `command:${c.name}`, "data-version": c.digest },
      el("div", { class: "command-head" }, head, c.missing_since ? null : selector(c, key, options)),
      el("div", { class: "command-more" },
        c.description ? el("div", { class: "quiet selectable" }, c.description) : el("div", { class: "quiet" }, "No description"),
        c.effect ? el("div", { class: "quiet" }, Clak.effectSays(c.effect)) : null,
        changes.length ? [el("div", { class: "caption" }, "What changed"), lines(changes)] : null,
        approvedLine(c, options.now)));
    // Opening doesn't redraw: the list stays where it is.
    head.addEventListener("click", () => {
      const opening = !opened.has(id);
      if (opening) opened.add(id);
      else opened.delete(id);
      node.classList.toggle("open", opening);
      head.setAttribute("aria-expanded", String(opening));
    });
    return node;
  };

  /// The commands in the order the page opened with: those to review first, then as the
  /// program lists them. New ones go last; the page is asked again when it opens.
  const ordered = (key, list) => {
    if (order.key !== key) {
      const rank = (c) => (c.missing_since ? 2 : c.status === "changed" || c.status === "new" ? 0 : 1);
      order = { key, names: list.map((c, i) => [rank(c), i, c.name]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]) };
    }
    const at = new Map(order.names.map((name, i) => [name, i]));
    for (const c of list) if (!at.has(c.name)) at.set(c.name, order.names.push(c.name) - 1);
    return [...list].sort((a, b) => at.get(a.name) - at.get(b.name));
  };

  /// What each button approves together: also the commands set to ask every time, since the
  /// user sees their names first. A turned off one stays off.
  const TOGETHER = {
    all: { label: "Approve all…", none: "Every enabled command is approved", takes: () => true },
    "read-only": { label: "Approve read-only…", none: "No read-only command left to approve", takes: (c) => c.effect === "read-only" },
  };
  const toApprove = (offered, which) => offered.filter((c) => effective(c) === "ask" && TOGETHER[which].takes(c));

  const named = (list) => list.map((c) => ({ name: c.name, digest: c.digest }));

  /// The focus, after an action on all the commands: on the first of them. The button used may
  /// go, and the one that takes its place could undo what was just done.
  const toCommands = () => document.querySelector(".commands-review .command-name")?.focus({ preventScroll: true });

  /// The names, before the yes. It approves the versions listed here.
  const question = (list, key, { send, redraw }) => {
    const which = approving;
    const close = () => {
      approving = null;
      redraw();
      document.getElementById(`approve-${which}`)?.focus();
    };
    const approve = () => {
      approving = null;
      send({ type: "approve_all", key, commands: named(list) });
      redraw();
      toCommands();
    };
    const destructive = list.filter((c) => c.effect === "destructive");
    const others = list.filter((c) => c.effect !== "destructive");
    const names = (commands) => el("div", { class: "tags" }, commands.map((c) => Kit.tag(c.name, { mono: true })));
    return el("div", { class: "card approve-question", "data-id": `approve:${which}` },
      which === "read-only" ? el("div", null, "Marked as read-only: they should change nothing. Clak doesn't check it.") : null,
      others.length ? names(others) : null,
      destructive.length ? [el("div", { class: "danger" }, "Marked as destructive: they can delete or overwrite data."), names(destructive)] : null,
      el("div", { class: "quiet" }, "Once approved, they run without asking for every agent you let use the program, also those set to ask every time. One that changes asks again."),
      el("div", { class: "buttons" }, el("button", { onclick: close }, "Cancel"),
        el("button", { class: "accent", onclick: approve }, `Approve ${D.plural(list.length, "command", "commands")}`)));
  };

  /// The page's content: the counts and the actions for all, then each command.
  const page = (data, options) => {
    if (!data) {
      order = { key: null, names: [] };
      approving = null;
      return [el("div", { class: "quiet" }, "Loading…")];
    }
    const { send, canApprove } = options;
    const act = (message) => {
      send(message);
      toCommands();
    };
    const key = data.key;
    const list = ordered(key, data.commands || []);
    const offered = list.filter((c) => !c.missing_since);
    const count = (state) => offered.filter((c) => effective(c) === state).length;
    const review = offered.filter((c) => c.status === "new" || c.status === "changed");
    const approved = count("approved");
    const missing = list.length - offered.length;
    const listed = approving && canApprove ? toApprove(offered, approving) : [];
    if (!listed.length) approving = null;
    // Always there, so that they are found: without anything to approve, they say why.
    const together = (which) => {
      const { label, none } = TOGETHER[which];
      const some = toApprove(offered, which).length > 0;
      return el("button", {
        id: `approve-${which}`, disabled: !canApprove || !some, "aria-expanded": String(approving === which),
        title: !canApprove ? "Only in the Clak app where the hub runs" : some ? "Shows which ones first" : none,
        onclick: () => {
          approving = which;
          options.redraw();
          document.querySelector(".approve-question button")?.focus();
        },
      }, label);
    };
    const actions = [
      canApprove && review.length
        ? el("button", { class: "accent", title: "The new and changed commands shown here, as they are", onclick: () => act({ type: "approve_all", key, commands: named(review) }) }, "Approve the new and changed")
        : null,
      together("all"),
      together("read-only"),
      approved ? el("button", { title: "Every approved command asks again", onclick: () => act({ type: "reset_commands", key }) }, "Reset approvals") : null,
      missing ? el("button", { onclick: () => act({ type: "forget_missing", key }) }, "Forget the ones no longer offered") : null,
    ].filter(Boolean);
    const counts = [`${approved} approved`, count("ask") ? `${count("ask")} asking` : null, count("off") ? `${count("off")} disabled` : null,
      review.length ? `${review.length} to review` : null].filter(Boolean);
    return [
      el("div", { class: "commands-summary" },
        el("div", { class: "quiet" }, `${D.plural(offered.length, "command", "commands")} · ${counts.join(" · ")}`),
        effectNote(offered),
        el("div", { class: "buttons" }, actions)),
      approving ? question(listed, key, options) : null,
      list.length
        ? el("div", { class: "card group commands-review" }, list.map((c) => row(c, key, options)))
        : el("div", { class: "quiet" }, "No commands seen yet"),
    ];
  };

  /// The programs with commands to review, from the hub's state.
  const toReview = (state) => (state.commands || []).filter((p) => p.to_review > 0);

  return { page, toReview, mark, effectNote, link };
})();
