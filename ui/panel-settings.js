// The Settings tab, in four parts: General (when the app starts, how it notifies, where the
// hub lives), Integration (how the agents reach Clak: panel-setup.js), Backup (panel-backup.js,
// and the configuration exported and imported) and About (the version and the updates).
// Only the panel of the app that runs the hub can change the permission bypass. The hub says
// to all windows whom it is for and until when.
"use strict";

(() => {
  const el = Clak.el;
  let page = null;
  let pivot = null;
  /// What Backup draws here, under the backup (which draws itself, keeping its fields).
  let transferring = null;
  /// The parts: General and About drawn here, Integration by Setup.
  const parts = {};
  let part = "general";
  let data = null;
  let state = Panel.state();
  let message = "";

  const refresh = async () => {
    try {
      data = await Clak.invoke("settings_status");
    } catch (e) {
      message = String(e);
    }
    transfer.secrets = await Clak.invoke("config_secrets_in_commands").catch(() => []);
    draw();
    Backup.refresh();
  };

  const open = (target) => Clak.invoke("settings_open", { target }).catch((e) => {
    message = String(e);
    draw();
  });

  const setAutostart = async (on) => {
    try {
      await Clak.invoke("prefs_set", { name: "autostart", value: on });
      message = "";
    } catch (e) {
      message = `Couldn't turn it ${on ? "on" : "off"}: ${e}`;
    }
    await refresh();
  };

  const setPreference = (name) => (on) => Clak.invoke("prefs_set", { name, value: on }).catch((e) => {
    message = String(e);
    refresh();
  });

  /// The bypass being turned on: { session, mode }, a session of "" for all agents. Null
  /// while its form is closed.
  let bypassDraft = null;
  let bypassBusy = false;
  let bypassError = "";
  /// The focus on the first control of the card: the form as it opens, the button once it closes.
  const focusBypass = () => page.querySelector(".permissions select, .permissions button")?.focus();
  const setBypass = async (args) => {
    bypassError = "";
    bypassBusy = true;
    draw();
    try {
      await Clak.invoke("bypass_set", args);
      bypassDraft = null;
    } catch (e) {
      bypassError = String(e);
    }
    bypassBusy = false;
    draw();
    // Its buttons, off while it waited, lost the focus: it comes back, unless it went elsewhere.
    if (document.activeElement === document.body) focusBypass();
  };

  const bypassField = (title, key, options) => {
    const select = el("select", { disabled: bypassBusy }, options.map(([value, text]) =>
      el("option", { value, selected: value === bypassDraft[key] }, text)));
    select.addEventListener("change", () => {
      bypassDraft[key] = select.value;
      draw();
    });
    return el("label", { class: "field" }, el("span", null, title), select);
  };

  const bypassForm = () => {
    const { session, mode } = bypassDraft;
    return [
      el("div", { class: "bypass-form" },
        bypassField("Who", "session", [["", "All agents"], ...(state.sessions || []).map((s) => [s.id, Describe.sessionTitle(s)])]),
        bypassField("How long", "mode", [["hour", "One hour"], ["until_quit", "Until Clak quits"]])),
      Kit.notice("warn", (session ? "Only do this if you trust this agent. Clak's settings still ask you."
        : "Only do this if you trust every local agent and program. Agents can add and run programs.") + " What was changed stays changed after the bypass ends.",
        el("div", { class: "actions" },
          el("button", { disabled: bypassBusy, onclick: () => { bypassDraft = null; bypassError = ""; draw(); focusBypass(); } }, "Cancel"),
          el("button", { class: "danger", disabled: bypassBusy, onclick: () => setBypass({ mode, sessionId: session || null }) }, "Turn on bypass"))),
    ];
  };

  const permissions = () => {
    const active = Describe.bypass(state);
    const readonly = Panel.ctx().readonly || !state.broker;
    if (active || readonly) bypassDraft = null;
    // The agent chosen is gone: never someone else, or everyone, in its place.
    if (bypassDraft?.session && !(state.sessions || []).some((s) => s.id === bypassDraft.session)) {
      bypassDraft = null;
      bypassError = "This agent is no longer connected.";
    }
    const only = readonly ? "Only the process that runs the hub can change this." : null;
    const button = readonly ? null
      : active ? el("button", { disabled: bypassBusy, onclick: () => setBypass({ mode: "off" }) }, "Turn off")
        : bypassDraft ? null
          : el("button", { onclick: () => { bypassDraft = { session: "", mode: "hour" }; bypassError = ""; draw(); focusBypass(); } }, "Turn on…");
    return el("div", { class: "card permissions", "data-id": "permissions" },
      active
        ? Kit.setting("shield", `Permissions bypassed for ${active.who}`,
          [active.until == null ? active.left : `Until ${when(active.until)} · ${active.left}`, only].filter(Boolean).join(". "), button)
        : Kit.setting("shield", "Bypass permissions",
          only || "Requests are approved without asking you, commands included. It ends by itself, after an hour or when Clak quits.", button),
      bypassDraft ? bypassForm() : null,
      active ? Kit.notice("warn", `Blocks and disabled commands still apply. Forms and sign-ins still need you.${active.all ? "" : " Programs that connect and Clak's settings still ask you."}`) : null,
      bypassError ? Kit.notice("err", bypassError) : null);
  };

  const startup = () => {
    const a = data.autostart;
    const disabled = a.state === "disabled";
    const line = Clak.mac
      ? disabled ? "Waiting for approval"
        : a.state === "elsewhere" ? `Another copy starts instead: ${a.registered}`
        : a.installed ? "In the menu bar, without the panel" : "In the menu bar, without the panel · this copy, not the one in /Applications"
      : disabled ? "Disabled in Task Manager › Startup apps"
        : a.state === "elsewhere" ? `Another copy starts instead: ${a.registered}`
        : a.installed ? "In the tray, without the panel" : "In the tray, without the panel · this copy, not the installed one";
    const on = a.state === "on" || (Clak.mac && disabled);
    const below = [
      !Clak.mac && disabled ? Kit.link("Open Startup apps", null, () => open("startup")) : null,
      !Clak.mac && message ? el("div", { class: "quiet danger" }, message) : null,
    ];
    return [
      el("div", { class: "card" },
        Kit.setting("power", Clak.mac ? "Open Clak when you log in" : "Open Clak when you sign in to Windows", line,
          Kit.toggle(on, Clak.mac ? "Open Clak when you log in" : "Open at sign-in", setAutostart), { below }),
        Clak.mac && disabled
          ? Kit.notice("warn", "Needs approval in Login Items", el("button", { onclick: () => open("startup") }, "Open Login Items"))
          : Clak.mac && message ? Kit.notice("warn", message) : null),
    ];
  };

  const alerts = () =>
    el("div", { class: "card group settings" },
      Kit.setting("bell", "Notifications", "Show program connections and changes to agent access.", Kit.toggle(data.notifications, "Notifications", setPreference("notifications"))),
      Kit.setting("speaker", "Sound for consent windows", null, Kit.toggle(data.consent_sound, "Sound for consent windows", setPreference("consent_sound"))),
      Kit.setting("speaker", "Sound when an agent connects", null, Kit.toggle(data.connection_sound, "Sound when an agent connects", setPreference("connection_sound"))),
      Clak.mac ? null : el("div", { class: "setting" }, Icons.icon("options", "lead"),
        Kit.link("Windows notification settings", null, () => open("notifications"), "If Windows notifications are off, tray alerts don't show")));

  const hub = () => {
    const broker = !state.offline && state.broker;
    const show = el("button", { onclick: () => open("home") }, Clak.mac ? "Show in Finder" : "Show in File Explorer");
    const rows = [Kit.setting("folder", "Folder", data.home, show, { mono: true, help: "CLAK_HOME moves it, for testing" })];
    if (broker) {
      rows.push(Kit.setting("program", "Programs connect at", `ws://127.0.0.1:${broker.ws_port}`, null, { mono: true }));
      rows.push(Kit.setting("agents", "Agents connect at", broker.control ?? "?", null, { mono: true }));
    }
    rows.push(Kit.setting("api", "Server icons", "Load website icons for your MCP servers and APIs.",
      Kit.toggle(data.server_icons, "Server icons", setPreference("server_icons"))));
    return el("div", { class: "card group settings" }, rows);
  };


  const download = () => Clak.invoke("update_open").catch((e) => {
    message = String(e);
    draw();
  });

  /// The update being installed: { version, downloaded, total }, { installing }, { error }.
  let progress = null;

  const install = () => {
    progress = { version: data.update?.newer?.version, downloaded: 0 };
    draw();
    // It returns only if the user said no, or on an error: otherwise Clak starts again.
    Clak.invoke("update_install").then(() => {
      if (progress && !progress.error) progress = null;
      draw();
    }, (e) => {
      progress = { error: String(e) };
      draw();
    });
  };

  const installing = () => {
    if (progress.error) return Kit.notice("warn", `Couldn't install the update: ${progress.error}`, el("button", { onclick: download }, "Download"));
    if (progress.installing) return Kit.notice("info", `Installing Clak ${progress.version}…`);
    const percent = progress.total ? Math.round((100 * progress.downloaded) / progress.total) : null;
    return Kit.notice("info", el("div", null, `Downloading Clak ${progress.version ?? ""}${percent === null ? "…" : `… ${percent}%`}`,
      Kit.meter(percent ?? 0)));
  };

  /// A moment: the time today, with the date any other day.
  const when = (seconds) => {
    const d = new Date(seconds * 1000);
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  };

  /// Why Check now could not look at all (Clak inside another app's package).
  let checkError = null;

  const checkNow = () => {
    checkError = null;
    data.update = { ...data.update, checking: true };
    draw();
    Clak.invoke("update_check_now").then((u) => { data.update = u; }, (e) => {
      checkError = String(e);
      data.update = { ...data.update, checking: false };
    }).finally(draw);
  };

  /// Clak, its version and where its updates stand, with Check now: as in Windows Update.
  const about = () => {
    const u = data.update || {};
    const error = u.checking ? null : checkError || u.error;
    const logo = Icons.logo();
    const line = u.checking ? "Checking for updates…"
      : u.newer && u.checked ? `Checked ${when(u.checked)}`
      : error ? "Couldn't check for updates"
      : u.checked ? `Up to date · checked ${when(u.checked)}`
      : null;
    const head = el("div", { class: "about" }, logo,
      el("div", { class: "lines" }, el("strong", null, `Clak ${data.version}`),
        line ? el("div", { class: "quiet" + (error ? " danger" : "") }, line) : null),
      el("div", { class: "actions" },
        u.checking ? el("span", { class: "spinner", "aria-label": "Checking" }) : null,
        el("button", { onclick: checkNow, disabled: u.checking }, "Check now")));
    let status = null;
    if (progress) status = installing();
    else if (u.newer) {
      status = Kit.notice("info", `Clak ${u.newer.version} is available`, el("div", { class: "actions" },
        el("button", { onclick: download }, "Download"),
        el("button", { class: "accent", onclick: install }, "Install and restart")));
    } else if (error) status = Kit.notice("warn", error);
    return el("div", { class: "card about-card" }, head, status);
  };

  const updates = () =>
    el("div", { class: "card group settings" },
      Kit.setting("refresh", "Check for updates automatically", "Every hour",
        Kit.toggle(data.update_check, "Check for updates automatically", setPreference("update_check"))),
      data.update_check
        ? Kit.setting("refresh", "Install updates automatically", "When no agent is connected",
          Kit.toggle(data.auto_update, "Install updates automatically", setPreference("auto_update")))
        : null);

  const PARTS = [["general", "General"], ["integration", "Integration"], ["backup", "Backup"], ["about", "About"]];

  const choose = (id) => {
    part = PARTS.some(([p]) => p === id) ? id : "general";
    for (const [id, button] of Object.entries(pivot)) {
      button.classList.toggle("selected", id === part);
      button.setAttribute("aria-selected", String(id === part));
      button.tabIndex = id === part ? 0 : -1;
    }
    for (const [id, node] of Object.entries(parts)) node.classList.toggle("hidden", id !== part);
    page.scrollTop = 0;
    if (part === "integration") Setup.refresh();
  };

  /// The export and the import of the configuration: what happened last, and the servers
  /// whose command line looks like it carries a key (they'd go in the file as they are).
  let transfer = { note: null, results: null, secrets: [] };

  const exportConfig = async () => {
    try {
      const done = await Clak.invoke("config_export");
      if (done) {
        const c = done.counts;
        transfer = { ...transfer, results: null, note: `Exported ${Clak.plural(c.connectors, "MCP server", "MCP servers")} and ${Clak.plural(c.apis, "API", "APIs")} to ${done.path}` };
      }
    } catch (e) {
      transfer = { ...transfer, results: null, note: String(e) };
    }
    draw();
  };

  const importConfig = async () => {
    try {
      const results = await Clak.invoke("config_import");
      if (results) transfer = { ...transfer, note: null, results };
    } catch (e) {
      transfer = { ...transfer, results: null, note: String(e) };
    }
    draw();
  };

  const configuration = () => {
    const results = transfer.results;
    const line = (r) => el("div", { class: r.ok ? "quiet" : "danger" },
      `${r.kind} “${r.name}”: ${r.ok ? (r.added ? "added" : "already here") : r.message}`);
    const below = [
      transfer.secrets.length
        ? el("div", { class: "caution-text" }, `The command line of ${transfer.secrets.join(", ")} looks like it carries a key: it goes in the file as it is.`)
        : null,
      transfer.note ? el("div", { class: "quiet selectable" }, transfer.note) : null,
      results ? el("div", { class: "transfer-results" }, results.length ? results.map(line) : el("div", { class: "quiet" }, "Nothing in that file.")) : null,
    ];
    return el("div", { class: "card group settings" },
      Kit.setting("file", "Transfer servers and APIs", "Share a configuration file without stored credentials or permissions.",
        [el("button", { onclick: importConfig, disabled: !!state.offline }, "Import…"), el("button", { onclick: exportConfig }, "Export…")],
        { help: "No token, key or sign-in goes in the file, and no permission: each server asks for what it needs, and each agent asks as usual", below }));
  };

  const draw = () => {
    if (!page || !data) return;
    Kit.replace(parts.general,
      Kit.section("Permissions"), permissions(),
      Kit.section("Startup"), startup(),
      Kit.section("Alerts"), alerts(),
      Kit.section("Hub"), hub());
    Kit.replace(transferring, Kit.section("Configuration file"), configuration());
    Kit.replace(parts.about, about(), updates());
  };

  Panel.tab({
    id: "settings",
    title: "Settings",
    icon: "settings",
    order: 70,
    mount(section) {
      page = section;
      pivot = Object.fromEntries(PARTS.map(([id, title]) =>
        [id, el("button", { role: "tab", onclick: () => choose(id) }, title)]));
      parts.general = el("div", { role: "tabpanel" });
      parts.integration = el("div", { role: "tabpanel" }, Setup.mount());
      transferring = el("div");
      parts.backup = el("div", { role: "tabpanel" },
        Kit.section("Backup", { help: "Everything you set up here, tokens and permissions included, in a file locked with your password" }),
        Backup.node(), transferring);
      parts.about = el("div", { role: "tabpanel" });
      const tabs = el("div", { class: Clak.mac ? "segmented" : "pivot", role: "tablist", "aria-label": "Settings" }, Object.values(pivot));
      for (const [id, button] of Object.entries(pivot)) {
        button.id = `settings-tab-${id}`;
        parts[id].id = `settings-${id}`;
        button.setAttribute("aria-controls", parts[id].id);
        parts[id].setAttribute("aria-labelledby", button.id);
      }
      tabs.addEventListener("keydown", (event) => {
        const ids = Object.keys(pivot);
        const here = ids.indexOf(part);
        const next = { ArrowRight: here + 1, ArrowLeft: here - 1, Home: 0, End: ids.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        choose(ids[(next + ids.length) % ids.length]);
        pivot[part].focus();
      });
      page.append(Kit.title("Settings", tabs), ...PARTS.map(([key]) => parts[key]));
      choose(part);
      window.addEventListener("focus", () => {
        if (page.classList.contains("hidden")) return;
        refresh();
        if (part === "integration") Setup.refresh();
      });
      Clak.listen("update", (update) => {
        if (!data) return;
        data.update = update;
        draw();
      });
      Clak.listen("update-progress", (p) => {
        progress = p;
        draw();
      });
      // The time a bypass has left goes by even if the hub is silent.
      setInterval(() => { if (Describe.bypass(state) && !page.classList.contains("hidden")) draw(); }, 15000);
      refresh();
    },
    shown() {
      refresh();
      if (part === "integration") Setup.refresh();
    },
    /// "settings:about", "settings:integration": a part of the tab.
    route(where) {
      choose(where);
    },
    render(s) {
      state = s;
      draw();
      Backup.draw();
    },
  });
})();
