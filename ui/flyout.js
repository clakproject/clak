// The icon's box: each agent with the programs it may use under it, the waiting questions,
// a newer Clak if there is one, and two buttons. A click on an agent opens the panel on it, one on a program its history.
"use strict";

(async () => {
  const { invoke, listen, el } = Clak;
  const D = Describe;
  const $ = (x) => document.getElementById(x);
  let mode = "offline";
  let state = {};
  let update = null;

  document.querySelector("header").prepend(Icons.logo());

  const bySince = (a, b) => (a.since || 0) - (b.since || 0);
  const open = (tab) => invoke("open_panel", { tab });
  const revoke = (g) => invoke("hub_send", { message: { type: "revoke", grant_id: g.id } });

  /// A row that opens something, as a button: the whole row is the target.
  const clickable = (cls, onclick, label, ...children) =>
    el("button", { class: "plain hit " + cls, type: "button", title: label, "aria-label": label, onclick }, children);

  const program = (g, now) => {
    const r = D.resourceOf(state, g.resource_id);
    const title = r ? D.resourceTitle(r) : g.resource_id;
    return el("div", { class: "program wire" + (D.recent(g, now) ? " live" : ""), "data-id": g.id },
      clickable("program-open", () => open(`status:history:${g.id}`), `${title}: calls and statistics`,
        Kit.programTile(state, r, 24),
        el("span", { class: "lines" }, Kit.programName(r, g.resource_id),
          el("span", { class: "quiet ellipsis", title: D.grantDetail(g, now) },
            D.grantBrief(g, now), g.errors ? el("span", { class: "errors" }, ` · ${D.plural(g.errors, "error", "errors")}`) : null))),
      el("button", { class: "bare ends revoke", type: "button", title: `Ends the permission to use ${title}`, onclick: () => revoke(g) }, "Revoke"));
  };

  const agent = (s, now) => {
    const own = (state.grants || []).filter((g) => g.session_id === s.id).sort(bySince);
    const detail = [s.via === "mcp" ? "MCP" : "Command line", own.length ? D.plural(own.length, "program", "programs") : "no programs yet"].join(" · ");
    return el("div", { class: "card agent", "data-id": s.id },
      el("div", { class: "head" + (own.length ? " wired" : "") },
        clickable("agent-open", () => open("status"), `${D.sessionTitle(s)}: open in the panel`,
          Kit.agentTile(s, 28),
          el("span", { class: "lines" },
            el("strong", { class: "ellipsis" }, D.sessionTitle(s)),
            el("span", { class: "quiet ellipsis" }, detail)))),
      own.length ? el("div", { class: "wires" }, own.map((g) => program(g, now))) : null);
  };

  /// The window takes the height of the content: the body, plus what the list hides when it
  /// is taller than the window.
  const fit = () => {
    const hidden = $("content").scrollHeight - $("content").clientHeight;
    invoke("flyout_resize", { height: Math.ceil(document.body.offsetHeight + hidden) });
  };

  const render = () => {
    const sessions = [...(state.sessions || [])].sort(bySince);
    const pending = state.pending || [];
    const offline = mode === "offline" || state.offline;
    const now = Date.now();

    $("dot").className = "dot " + (offline ? "" : pending.length ? "pending" : (state.grants || []).length ? "linked" : "idle");
    $("headline").textContent = offline ? "Not running" : D.headline(state);
    const bypass = offline ? null : D.bypass(state, now);
    $("bypass").classList.toggle("hidden", !bypass);
    if (bypass) $("bypass").replaceChildren(el("span", { class: "lines" },
      el("span", { class: "title" }, `Permissions bypassed for ${bypass.who}`), el("span", { class: "quiet" }, `${bypass.left} · Open settings`)));

    Kit.replace($("pending"), ...pending.map((p) =>
      el("div", { class: "notice warn", "data-id": p.id },
        el("span", { class: "lines" }, el("span", { class: "title" }, p.title), el("span", { class: "quiet" }, "Waiting for your answer")),
        // Only the app hosting the hub shows the question.
        mode === "local" ? el("button", { type: "button", title: "Brings the permission window to the front", onclick: () => invoke("consent_front") }, "Answer") : null)));
    $("pending").classList.toggle("hidden", pending.length === 0);

    Kit.replace($("agents"), ...(sessions.length && !offline
      ? sessions.map((s) => agent(s, now))
      : [el("div", { class: "empty" }, offline ? "Agents can't reach your programs" : "No agent is connected")]));
    fit();
  };

  /// A newer Clak: the row opens Settings, where it installs.
  const renderUpdate = () => {
    const version = update?.newer?.version;
    Kit.replace($("update"), ...(version
      ? [clickable("update-row", () => open("settings:about"), `Clak ${version}: install from Settings`,
          Kit.tile("refresh", 28),
          el("span", { class: "lines" },
            el("span", { class: "title ellipsis" }, `Clak ${version} is available`),
            el("span", { class: "quiet ellipsis" }, "Install from Settings")))]
      : []));
    $("update").classList.toggle("hidden", !version);
    fit();
  };

  $("panel").addEventListener("click", () => open(null));
  $("bypass").addEventListener("click", () => open("settings:general"));
  $("quit").addEventListener("click", () => invoke("quit"));

  const hello = await invoke("hub_hello");
  mode = hello.mode;
  state = hello.state || {};
  render();
  update = await invoke("update_status");
  renderUpdate();
  listen("update", (u) => { update = u; renderUpdate(); });
  listen("hub-mode", (m) => { mode = m; render(); });
  listen("hub", (message) => { if (message.type === "state") { state = message; render(); } });
  // "2 minutes ago" moves on even when the hub is silent.
  listen("flyout-shown", render);
  new ResizeObserver(fit).observe(document.body);
})();
