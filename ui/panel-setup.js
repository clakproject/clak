// How the agents reach Clak, in Settings › Integration: the command line on the PATH, the
// skill that teaches how to use clak, the MCP clients that host the shim. The rules and the
// actions live in agents.rs (clak-setup): here only the rows, the buttons and what happened
// below each one. It is re-read on every opening and when the window comes back to the
// foreground: other programs change those files too.
"use strict";

const Setup = (() => {
  const el = Clak.el;
  let page = null;
  let body = null;
  let data = null;
  /// The last thing that happened to a row: "Copied", the client's note, or the error as it is.
  const messages = {};
  const busy = new Set();

  const refresh = async () => {
    try {
      data = await Clak.invoke("agents_status");
    } catch (e) {
      data = data || { path: null, skills: [], clients: [] };
      messages.path = String(e);
    }
    draw();
  };

  const run = async (command, id) => {
    if (busy.has(id)) return;
    busy.add(id);
    delete messages[id];
    draw();
    try {
      messages[id] = await Clak.invoke(command, { id });
    } catch (e) {
      messages[id] = String(e);
    }
    busy.delete(id);
    await refresh();
  };

  const copy = async (id, done) => {
    const text = await Clak.invoke("agents_snippet", { id }).catch(() => null);
    if (!text) return;
    await Kit.copy(text);
    messages[id] = done || "Copied";
    draw();
  };

  const message = (id) => (messages[id] ? el("div", { class: "message" }, messages[id]) : null);

  /// The buttons of a row. What is out of date stands out; a first install doesn't shout,
  /// or every agent the user doesn't have would.
  const buttons = (row) => {
    const working = busy.has(row.id);
    return [
      working ? el("span", { class: "spinner", "aria-label": "Working" }) : null,
      row.primary ? el("button", { class: row.tone === "off" ? "" : "accent", disabled: working,
        title: row.id === "path" ? row.help : undefined, onclick: () => run("agents_add", row.id) }, row.primary) : null,
      row.remove ? el("button", { class: "bare ends", disabled: working, onclick: () => run("agents_remove", row.id) }, row.remove) : null,
    ];
  };

  const stateOf = (row) => el("span", { title: row.help }, Kit.badge(row.state, row.tone));

  const row = (r, glyph, copyable) =>
    el("div", { class: "setup", "data-id": r.id }, Kit.tile(glyph, 36),
      el("div", { class: "lines" },
        el("div", { class: "name" }, el("strong", null, r.name), stateOf(r)),
        el("div", { class: "mono quiet ellipsis selectable", title: r.path }, r.path),
        message(r.id)),
      el("div", { class: "actions" }, buttons(r),
        copyable && r.copy ? Kit.iconButton("copy", "Copy the entry, to add it by hand", () => copy(r.id)) : null));

  /// The command line: `clak`, where it is, and whether it is on the PATH.
  const commandLine = () => {
    const p = data.path;
    const cli = data.cli;
    const missing = Clak.mac ? "clak not found next to this app" : "Can't find clak.exe next to this app.";
    return el("div", { class: "setup cli", "data-id": "path" }, Kit.tile("terminal", 36),
      el("div", { class: "lines" },
        el("div", { class: "name" }, el("strong", { class: "mono" }, "clak"), p ? stateOf(p) : null),
        el("div", { class: "mono quiet ellipsis selectable", title: cli || "" }, cli || missing),
        message("path")),
      el("div", { class: "actions" }, p ? buttons(p) : null,
        cli ? Kit.iconButton("copy", "Copy the path", () => copy("path", "Path copied")) : null));
  };

  const group = (rows) => el("div", { class: "card group rows" }, rows);

  const chooseShim = async () => {
    try {
      if (await Clak.invoke("agents_choose_shim")) await refresh();
    } catch (e) {
      messages.shim = String(e);
      draw();
    }
  };

  const draw = () => {
    if (!page || !data) return;
    const skills = data.skills || [];
    const shimLine = el("div", { class: "mono quiet ellipsis selectable shim", title: data.shim || "" },
      data.shim ? `Shim: ${data.shim}` : `Shim not found (${data.shim_name})`);
    const headButton = (glyph, text, onclick, help) => el("button", { class: "small", title: help, onclick }, Icons.icon(glyph), text);
    const copySkill = skills.length || (!Clak.mac && data.cli)
      ? headButton("copy", "Copy the instructions", () => copy(skills[0]?.id || "skill:", "Copied"),
        "For agents without skills: paste it into their instructions file")
      : null;
    const clientsRight = [
      Clak.mac ? null : headButton("file", "Choose the shim…", chooseShim),
      headButton("refresh", "Check again", refresh),
    ];
    Kit.replace(body,
      Kit.section("Command line", { help: "For agents with a shell: Claude Code, Codex, Gemini CLI…" }),
      group([commandLine()]),
      Kit.section("Skills", { help: "Teach each coding agent on this computer to use clak", right: copySkill }),
      skills.length
        ? group(skills.map((s) => row(s, "skill", false)))
        : Clak.mac ? Kit.empty("skill", "No skills available", "Check that the clak executable is next to this app.") : null,
      Kit.section("MCP clients", {
        help: "For agents without a shell: an MCP server with three fixed tools (programs, commands, run). A changed file is backed up as .clak-bak.",
        right: clientsRight,
      }),
      messages.shim ? el("div", { class: "message" }, messages.shim) : null,
      group((data.clients || []).map((c) => row(c, "client", true))),
      shimLine);
  };

  return {
    /// The section, for Settings: drawn once mounted, re-read with refresh.
    mount() {
      page = el("div");
      body = el("div");
      page.append(body);
      // On the Mac there is no installer: whatever pointed at a copy that is gone moves to
      // this one, and it stays written below the rows it touched.
      if (Clak.mac) {
        Clak.invoke("agents_repair").then((done) => {
          if (done && Object.keys(done).length) {
            Object.assign(messages, done);
            refresh();
          }
        }).catch(() => {});
      }
      refresh();
      return page;
    },
    refresh,
  };
})();
