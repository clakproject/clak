// The Status tab: the hub, what waits for the user, and the agents with the programs each one
// uses. A click on a permission opens its history, and from there one call in full; both are
// asked of the hub only there (`history`, `call`).
//
// At the bottom of the navigation, the hub box: whether it is there, and since when.
"use strict";

(() => {
  const el = Clak.el;
  const D = Describe;

  let page = null;
  let footer = null;
  let state = Panel.state();
  let ctx = Panel.ctx();
  /// Where we are: the overview, a permission's history, one of its calls.
  let view = { page: "overview" };
  let waiting = null; // where the icon's box asked to go, until the hub answers
  let history = null; // the last `history` reply, read
  let call = null; // the last `call` reply: one call in full
  let askedCall = null;
  let asked = null; // what the hub has already been asked for

  const running = () => !!state && !state.offline && !!state.broker;
  const hosting = () => ctx.mode === "local";

  const go = (next) => {
    if (next.page === "history") history = asked = null;
    if (next.page === "call") askedCall = null;
    view = next;
    Clak.enter(page, { rise: Clak.mac ? 6 : 12 });
    draw();
    page.scrollTop = 0;
  };

  const byAge = (list) => [...(list || [])].sort((a, b) => a.since - b.since);

  const toOverview = () => go({ page: "overview" });

  // --- the overview -------------------------------------------------------------

  const brokerLine = (now) => {
    const b = state.broker;
    return `Started ${D.ago(b.since, now)}` + (b.can_ask || b.bypass ? "" : " · no new permissions") + (hosting() ? "" : " · separate process");
  };

  /// What runs without asking besides the approved commands: those allowed for the session.
  const scopeOf = (g) =>
    D.bypass(state)?.covers(g.session_id, D.resourceOf(state, g.resource_id)) ? "permissions bypassed" :
      (g.tools || []).length ? `${D.plural(g.tools.length, "command", "commands")} allowed for the session` : "approved commands only";

  /// A program the user blocked for an agent: refused without a question until lifted
  /// here, or until the agent exits.
  const blockRow = (b, now) =>
    el("div", { class: "grant wire blocked", "data-id": b.id },
      el("span", { class: "row-body" }, Kit.tile("deny", 24),
        el("span", { class: "lines" }, el("strong", { class: "ellipsis" }, b.program),
          el("span", { class: "quiet ellipsis" }, `Blocked ${D.ago(b.since, now)}${b.session_id ? "" : ` for ${b.agent} (pid ${b.pid})`}`))),
      // Only the app hosting the hub lifts a block: on the channel an agent could too.
      hosting() && !ctx.readonly
        ? el("button", { class: "small bare", title: "The agent may ask again", onclick: () => Panel.send({ type: "unblock", id: b.id }) }, "Unblock")
        : null);

  const grantRow = (g, now) => {
    const r = D.resourceOf(state, g.resource_id);
    const title = r ? D.resourceTitle(r) : g.resource_id;
    // The whole row opens the history: no arrow, that would sit between it and its buttons.
    const row = el("button", { class: "click-row", title: "Calls and statistics", "aria-label": title, onclick: () => go({ page: "history", id: g.id }) },
      el("span", { class: "row-body" }, Kit.programTile(state, r, 24),
        el("span", { class: "lines" }, Kit.programName(r, g.resource_id),
          el("span", { class: "quiet", title: D.grantDetail(g, now) }, `${D.grantBrief(g, now)} · ${scopeOf(g)}`)),
        g.errors > 0 ? Kit.badge(D.plural(g.errors, "error", "errors"), "err") : null));
    return el("div", { class: "grant wire" + (D.recent(g, now) ? " live" : ""), "data-id": g.id }, row,
      D.showable(r) ? Kit.iconButton("show", `Brings ${title} to the front`, (e) => Kit.bringToFront(e.currentTarget, r.id)) : null,
      el("button", { class: "small bare ends", title: `Ends the permission to use ${title}`, onclick: () => Panel.send({ type: "revoke", grant_id: g.id }) }, "Revoke"));
  };

  /// An agent and, wired to it, the programs it may use and those it may not.
  const agentCard = (s, now) => {
    const grants = byAge((state.grants || []).filter((g) => g.session_id === s.id));
    const blocks = (state.blocks || []).filter((b) => b.session_id === s.id);
    const linked = grants.length + blocks.length > 0;
    return el("div", { class: "card agent", "data-id": s.id },
      el("div", { class: "head" + (linked ? " wired" : "") }, Kit.agentTile(s, 36),
        el("div", { class: "lines" },
          el("div", { class: "name" }, el("strong", { class: "big" }, D.sessionTitle(s)), Kit.tag(s.via === "mcp" ? "MCP" : "CLI")),
          el("div", { class: "quiet", title: D.sessionProcess(s) }, D.sessionDetail(s, now)),
          s.cwd ? el("div", { class: "folder quiet", title: s.cwd }, Kit.icon("folder"), el("span", { class: "mono ellipsis" }, s.cwd)) : null,
          linked ? null : el("div", { class: "quiet" }, "No programs in use")),
        el("button", { class: "small bare ends", title: "Ends all its permissions", onclick: () => Panel.send({ type: "forget_session", session_id: s.id }) }, "Disconnect")),
      linked ? el("div", { class: "wires" }, grants.map((g) => grantRow(g, now)), blocks.map((b) => blockRow(b, now))) : null);
  };

  /// One thing that waits for the user: a mark, what it is, and the button that settles it.
  const need = (tone, id, title, detail, button) =>
    el("div", { class: "need", "data-id": `need:${id}` }, Kit.icon(tone === "accent" ? "info" : tone, tone),
      el("div", { class: "lines" }, el("strong", null, title), detail ? el("div", { class: "quiet" }, detail) : null), button || null);

  const bypassNeed = (now) => {
    const bypass = D.bypass(state, now);
    if (!bypass) return null;
    return need("warn", "bypass", `Permissions are bypassed for ${bypass.who}`,
      `${bypass.left}. ${bypass.all ? "Agents and programs connect, enabled commands run and settings change without a question." : "Its enabled commands run without a question. Clak's settings still ask."}`,
      hosting() ? el("button", { class: "small", onclick: () => Clak.invoke("bypass_set", { mode: "off" }).catch(() => {}) }, "Turn off") : null);
  };

  const needs = (now) => [
    ...(state.pending || []).map((p) => need("accent", p.id, p.title, hosting() ? "Waiting for your answer" : "Answer in the Clak permission window",
      hosting() ? el("button", { class: "small", title: "Brings the permission window to the front", onclick: () => Clak.invoke("consent_front") }, "Answer") : null)),
    ...D.attention(state).map((n) => need("err", n.id, n.name, `${n.problem.charAt(0).toUpperCase()}${n.problem.slice(1)}`, ctx.readonly ? null
      : el("button", { class: "small", onclick: () => Clak.invoke(n.kind === "mcp" ? "connector_open" : "api_open", { id: n.id, signIn: n.signIn }).catch(() => {}) },
        n.signIn ? "Sign in…" : "Edit…"))),
    state.commands_error
      ? need("err", "commands-error", "What you decide about commands can't be saved", `It would be lost when Clak starts again: ${state.commands_error}`)
      : null,
    ...Commands.toReview(state).map((p) => need("warn", `review:${p.key}`, p.label, `${D.plural(p.to_review, "command", "commands")} new or changed: agents ask you each time`,
      el("button", { class: "small", onclick: () => Panel.show(`programs:commands:${p.key}`) }, "Review"))),
    bypassNeed(now),
  ].filter(Boolean);

  const overview = (now) => {
    if (!running()) {
      return [Kit.title("Status"), Kit.offline()];
    }
    const sessions = byAge(state.sessions);
    const loose = (state.blocks || []).filter((b) => !b.session_id);
    const waiting = needs(now);
    // Only the hub here says what this user has done so far.
    const firstRun = hosting() ? FirstRun.card(state, draw) : null;
    return [
      Kit.title("Status", el("span", { class: "quiet" }, brokerLine(now))),
      waiting.length ? el("div", { class: "card group needs", role: "status", "aria-label": "Needs you" }, waiting) : null,
      firstRun,
      sessions.length || !firstRun ? Kit.section("Agents", { count: sessions.length || undefined }) : null,
      sessions.length ? sessions.map((s) => agentCard(s, now)) : firstRun ? null : Kit.empty("agents", "No agents connected", "An agent shows up here the first time it runs clak.",
        el("button", { onclick: () => Panel.show("settings:integration") }, "Set up an agent")),
      // Blocked before they ever connected: no card of their own.
      loose.length ? el("div", { class: "card loose" }, loose.map((b) => blockRow(b, now))) : null,
    ];
  };

  // --- a permission's history --------------------------------------------------------

  const stat = (value, label, wrong) =>
    el("div", { class: "stat" }, el("div", { class: "value" + (wrong ? " err" : "") }, String(value)), el("div", { class: "quiet" }, label));

  const bars = (list, failing) => {
    const top = Math.max(1, ...list.map((u) => u.calls));
    return list.map((u) =>
      el("div", { class: "usage" + (failing ? " failing" : "") },
        el("div", { class: "line" }, el("span", { class: "mono strong ellipsis" }, u.tool), el("span", { class: "quiet" }, failing ? D.failureLine(u) : D.usageLine(u))),
        el("div", { class: "meter" }, el("span", { style: `width:${Math.max(2, Math.round((failing ? u.errorRate : u.calls / top) * 100))}%` }))));
  };

  const toneOf = (c) => (c.failed ? "err" : c.outcome === "ok" ? "ok" : "warn");

  /// A history row: the latest calls open their detail, what was sent and what came back.
  const callRow = (c, now) => {
    const kind = toneOf(c);
    const open = () => go({ page: "call", id: view.id, call: c.id });
    return el("tr", c.detail ? { class: "click", tabindex: "0", title: "What was sent and what came back", onclick: open, onkeydown: (e) => (e.key === "Enter" || e.key === " ") && open() } : null,
      el("td", { class: "tone " + kind }, Kit.icon(kind === "warn" ? "minus" : kind)),
      el("td", { class: "quiet-text" }, D.when(c.at, now)), el("td", { class: "mono" }, c.tool),
      el("td", { class: "quiet-text right" }, D.duration(c.seconds)), el("td", { class: c.failed ? "danger" : "quiet-text" }, D.outcome(c.outcome)),
      el("td", { class: "chevron" }, c.detail ? Kit.icon("chevron") : null));
  };

  // --- one call: what the agent sent, what came back ----------------------------------

  /// Pretty JSON if the text is JSON, otherwise null.
  const asJson = (text) => {
    const t = String(text).trim();
    if (!/^[[{]/.test(t)) return null;
    try {
      return JSON.stringify(JSON.parse(t), null, 2);
    } catch {
      return null;
    }
  };

  /// A block of text to read, with its copy button: code and JSON in monospace.
  const block = (text, mono) =>
    el("div", { class: "payload" + (mono ? " mono" : "") },
      el("pre", { class: "selectable" }, text),
      Kit.iconButton("copy", "Copy", () => Kit.copy(text)));

  /// An argument's value: short texts inline, long ones and code in a block, the rest as JSON.
  const argumentValue = (v) => {
    if (typeof v === "string") {
      const json = asJson(v);
      if (json) return block(json, true);
      return v.includes("\n") || v.length > 80 ? block(v, true) : el("span", { class: "selectable value" }, v);
    }
    if (v === null || typeof v !== "object") return el("span", { class: "mono selectable value" }, String(v));
    return block(JSON.stringify(v, null, 2), true);
  };

  const sent = (args) => {
    const entries = args && typeof args === "object" ? Object.entries(args) : [];
    if (!entries.length) return Kit.empty(null, "No arguments");
    return el("div", { class: "card group args" }, entries.map(([name, v]) =>
      el("div", { class: "arg" }, el("div", { class: "mono arg-name" }, name), argumentValue(v))));
  };

  /// The reply as MCP shapes it: a list of contents, texts read as text (or JSON), media by size.
  const reply = (result) => {
    const content = result?.content;
    const items = Array.isArray(content) ? content : content == null ? [] : [content];
    if (!items.length) return Kit.empty(null, "Empty reply");
    return items.map((item) => {
      if (typeof item === "string") return block(asJson(item) || item, !!asJson(item));
      if (item?.type === "text") {
        const json = asJson(item.text);
        return block(json || item.text, !!json);
      }
      if (item?.type === "image" || item?.type === "audio") {
        return el("div", { class: "payload media quiet" }, Kit.icon("program"),
          `${item.type === "image" ? "Image" : "Audio"} · ${item.mimeType || "unknown type"} · ${item.data || ""}`);
      }
      return block(JSON.stringify(item, null, 2), true);
    });
  };

  const callPage = (now) => {
    const g = (state.grants || []).find((x) => x.id === view.id);
    const r = g ? D.resourceOf(state, g.resource_id) : null;
    const title = r ? D.resourceTitle(r) : view.title || "Permission";
    const key = `${view.id}|${view.call}`;
    if (askedCall !== key) {
      askedCall = key;
      call = null;
      Panel.send({ type: "call", grant_id: view.id, call_id: view.call });
    }
    const c = call && call.call_id === view.call ? call : null;
    const toHistory = () => go({ page: "history", id: view.id });
    const head = Clak.mac ? Kit.crumbs([[title, toHistory]], c?.tool || "Call", true) : Kit.crumbs([["Status", toOverview], [title, toHistory]], c?.tool || "Call", true);
    if (!c) return [...head, el("div", { class: "quiet status" }, "Loading…")];
    if (!c.found) {
      return [...head, Kit.bar("info", c.remote
        ? "What was sent and received is shown only when the hub runs inside this app."
        : "This call is no longer in the history.")];
    }
    const failed = c.outcome === "error" || c.outcome === "timeout" || c.outcome === "closed";
    const kind = toneOf({ failed, outcome: c.outcome });
    return [
      ...head,
      el("div", { class: "card hero call-hero" },
        Kit.icon(kind === "warn" ? "minus" : kind, `outcome tone ${kind}`),
        el("div", { class: "lines" },
          el("div", null, el("strong", { class: failed ? "danger" : "" }, D.outcome(c.outcome).replace(/^./, (x) => x.toUpperCase())), el("span", { class: "quiet" }, ` · ${D.duration(c.seconds)}`)),
          el("div", { class: "quiet" }, `${D.when(c.at, now)} · ${D.ago(c.at, now)}${g ? ` · by ${D.agentOf(state, g)}` : ""}`))),
      c.kept ? null : Kit.bar("info", "Only the latest calls keep what was sent and received."),
      c.kept ? Kit.section("Sent by the agent") : null,
      c.kept ? sent(c.arguments) : null,
      c.kept ? Kit.section(failed ? "Error" : "Reply") : null,
      c.kept ? el("div", { class: "reply" + (c.result?.is_error ? " failed" : "") }, reply(c.result)) : null,
    ];
  };

  const historyPage = (now) => {
    const g = (state.grants || []).find((x) => x.id === view.id);
    // The history is requested when the view opens, and again on every new call.
    if (g) {
      const key = `${g.calls}|${g.finished}|${g.errors}`;
      if (asked !== key) {
        asked = key;
        Panel.send({ type: "history", grant_id: g.id });
      }
    }
    const r = g ? D.resourceOf(state, g.resource_id) : null;
    if (r) view.title = D.resourceTitle(r);
    if (g) view.agent = D.agentOf(state, g);
    const data = history?.grantId === view.id ? history : null;
    const calls = data?.calls || [];
    const usage = data?.usage || [];
    const timed = usage.reduce((n, u) => n + u.calls, 0);
    const spent = usage.reduce((n, u) => n + u.seconds, 0);
    const mostUsed = data ? data.mostUsed() : [];
    const mostFailing = data ? data.mostFailing() : [];
    const status = !g ? "" : !data ? "Loading…" : calls.length === 0 ? "No calls yet" : "";
    return [
      ...Kit.crumbs([["Status", toOverview]], view.title || "Permission"),
      el("div", { class: "card hero" }, Kit.programTile(state, r, 48),
        el("div", { class: "lines" }, el("div", null, "Used by ", el("strong", null, view.agent || "")), el("div", { class: "quiet" }, g ? D.grantDetail(g, now) : "")),
        el("div", { class: "actions" },
          r ? el("button", { title: "Where it comes from, and its commands", onclick: () => Panel.show(`programs:program:${r.id}`) }, "Open program") : null,
          g ? el("button", { class: "danger", title: "Ends this permission", onclick: () => Panel.send({ type: "revoke", grant_id: g.id }) }, "Revoke") : null)),
      g ? null : Kit.bar("info", "Permission ended"),
      g ? el("div", { class: "card stats" },
        stat(g.calls, g.calls === 1 ? "call" : "calls"),
        stat(g.errors, g.errors === 1 ? "error" : "errors", g.errors > 0),
        stat(timed === 0 ? "–" : D.duration(spent / timed), "on average")) : null,
      status ? el("div", { class: "quiet status" }, status) : null,
      data && usage.some((u) => u.calls > 0)
        ? el("div", { class: "columns" },
          el("div", null, Kit.section("Most used"), el("div", { class: "card" }, bars(mostUsed, false))),
          el("div", null, Kit.section("Most errors"),
            el("div", { class: "card" }, mostFailing.length ? bars(mostFailing, true) : el("div", { class: "no-errors" }, Kit.icon("ok"), el("span", null, "No errors")))))
        : null,
      calls.length ? Kit.section("Calls", { count: calls.length }) : null,
      calls.length
        ? el("div", { class: "card group" }, el("table", { class: "calls" },
          el("thead", null, el("tr", null, el("th"), el("th", null, "When"), el("th", null, "Command"), el("th", { class: "right" }, "Time"), el("th", null, "Outcome"), el("th"))),
          el("tbody", null, calls.map((c) => callRow(c, now)))))
        : null,
      data && data.limit > 0 && calls.length >= data.limit ? el("div", { class: "quiet" }, `Last ${data.limit} · counts cover all`) : null,
      g && (g.tools || []).length
        ? el("details", { class: "expander" }, el("summary", null, `Commands allowed for the session (${g.tools.length})`),
          el("div", { class: "tags" }, g.tools.map((t) => Kit.tag(t, { mono: true }))))
        : null,
    ];
  };

  // --- the drawing -----------------------------------------------------------------

  const drawFooter = () => {
    const on = running();
    const bypass = on ? D.bypass(state) : null;
    footer.classList.toggle("bypass", !!bypass);
    footer.title = bypass ? `Permissions bypassed for ${bypass.who} · ${bypass.left} · Open settings` : on ? `Hub settings · PID ${state.broker.pid}` : "Hub settings";
    Kit.replace(footer, bypass ? Kit.icon("warn") : el("span", { class: "dot " + (on ? "ok" : "err") }),
      el("div", { class: "lines" }, el("strong", null, bypass ? "Bypass on" : on ? "Hub running" : "Hub not running"),
        bypass ? el("span", { class: "quiet ellipsis" }, bypass.who.replace(/^./, (c) => c.toUpperCase())) : null,
        el("span", { class: "quiet ellipsis" }, bypass ? bypass.left : on ? (hosting() ? "On this computer" : "In a separate process") : "Reopen to start it")));
    // Always last: the navigation items are added before it.
    if (footer.parentNode && footer !== footer.parentNode.lastElementChild) footer.parentNode.append(footer);
  };

  const draw = () => {
    if (!page) return;
    const now = Date.now();
    if (!running() && view.page !== "overview") view = { page: "overview" }; // without a hub there is nothing to look at
    const content =
      view.page === "history" ? historyPage(now) : view.page === "call" ? callPage(now) : overview(now);
    Kit.replace(page, content);
    drawFooter();
  };

  Panel.tab({
    id: "status",
    title: "Status",
    icon: "status",
    order: 10,
    count: (s) => (s.pending || []).length,
    accent: true,
    mount(section) {
      page = section;
      footer = el("button", { class: "hub-footer", onclick: () => Panel.show("settings:general") });
      document.getElementById("nav").append(footer);
      // Time passes even if the hub is silent: "5 min ago" is updated here.
      setInterval(() => !page.classList.contains("hidden") ? draw() : drawFooter(), 15000);
    },
    home() {
      if (view.page !== "overview") toOverview();
    },
    /// "history:<grant id>", from the icon's box; "call:<grant id>:<call id>", from the log.
    /// Before the hub's first state it waits for it, otherwise draw() would go back to the
    /// overview.
    route(where) {
      const [kind, id, call] = where.split(":");
      const next = kind === "history" && id ? { page: "history", id }
        : kind === "call" && call ? { page: "call", id, call }
          : { page: "overview" };
      if (running()) go(next);
      else waiting = next;
    },
    render(s, c) {
      state = s;
      ctx = c;
      if (waiting && running()) {
        const next = waiting;
        waiting = null;
        go(next);
        return;
      }
      draw();
    },
    message(m) {
      if (m.type === "call") {
        call = m;
        if (view.page === "call" && view.call === m.call_id) draw();
      } else if (m.type === "history") {
        history = D.history(m);
        if (view.id === history.grantId) draw();
      }
    },
  });
})();
