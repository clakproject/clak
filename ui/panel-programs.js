// The Programs tab: everything agents can use, in one list. The applications the user allowed
// once, remembered by executable; the MCP servers and the REST APIs, added in the app's dialogs
// (editors.rs); and what is connected without being any of them. A row says whether its program
// is connected, and then opens its page (panel-program-page.js).
//
// An agent's permission to use a program is never kept here: it ends with the agent's process.
"use strict";

(() => {
  const { el, invoke } = Clak;
  const D = Describe;
  const E = Editors;

  const VAULT = Clak.mac ? "stay in your keychain" : "stay encrypted for your Windows user";
  /// The filter: what each choice is called, what it says on top and when it has nothing.
  const FILTERS = {
    all: { title: "All", intro: `Everything agents can use. Tokens, keys and sign-ins ${VAULT}.`,
      empty: ["apps", "No programs yet", "Open an application that has a Clak extension, or add an MCP server or a REST API."] },
    apps: { title: "Applications", intro: "These applications can reconnect to Clak. Forget one and it asks for permission next time.",
      empty: ["apps", "No trusted applications", "Open an application that has a Clak extension: the first time it connects, Clak asks you."] },
    mcp: { title: "MCP servers", intro: `Agents see each server as a connected program. Tokens and sign-ins ${VAULT}.`,
      empty: ["mcp", "No MCP servers yet", "Use Add to find servers on this computer or to enter a command or address."] },
    apis: { title: "APIs", intro: `Agents see each API as a program, with a command per endpoint. Keys and tokens ${VAULT}.`,
      empty: ["api", "No REST APIs yet", "Load an OpenAPI document or add the endpoints you need."] },
  };

  let page = null;
  let list = null; // the list with what goes on top of it, hidden while a program's page shows
  let add = null;
  const choices = {}; // the filter's buttons: { button, count } by id
  let select = null; // marks one of them
  let intro = null;
  let discovery = null;
  let rows = null;
  let state = Panel.state();
  let ctx = Panel.ctx();
  let filter = "all";
  let scrolled = 0; // where the list was when a program's page opened
  /// The application being edited, in its card: { key, name, label, command, exe, was, error }.
  let draft = null;

  const run = (cmd, args) => invoke(cmd, args).catch((e) => console.warn(cmd, E.message(e)));

  // --- a row ------------------------------------------------------------------------

  /// One connected program: what `text` says of it, which agents use it (their folders on
  /// hover), and the way to its page.
  const opening = (r, text) => {
    const users = D.users(state, r.id, "");
    const agents = (state.grants || []).filter((g) => g.resource_id === r.id).map((g) => D.sessionOf(state, g)?.name).filter(Boolean);
    return el("button", { class: "plain opening", title: `${D.resourceTitle(r)}: origin and commands`, onclick: () => Panel.show(`programs:program:${r.id}`) },
      el("span", { class: "dot ok" }), el("span", { class: "ellipsis" }, text),
      users ? el("span", { class: "users", title: `Used by ${users}` }, Icons.icon("people"), el("span", { class: "ellipsis" }, [...new Set(agents)].join(", "))) : null,
      Icons.icon("chevron", "chevron"));
  };

  /// The card of a program, whatever its kind. `id` its icon and its commands ("app:<key>",
  /// "mcp:<id>", "api:<id>"); `command` what agents type; `where` its path or address;
  /// `connected` its resources, each with what to say of it; `idle` [tone, text] when there are
  /// none; `more` a last line; `bars` what needs the user.
  const card = ({ id, key, tile, name, command, badge, tags, where, connected, idle, more, off, actions, bars, editor }) => {
    const link = Commands.link(state, id);
    return el("div", { class: "card ed-card" + (off ? " off" : ""), "data-id": key },
      el("div", { class: "row-body top" }, tile,
        el("div", { class: "lines" },
          el("div", { class: "ed-title" }, el("strong", { class: "ed-name" }, name), badge,
            Kit.tag(`clak ${command}`, { mono: true, help: "What agents type" }), tags),
          el("div", { class: "mono quiet ellipsis selectable", title: where }, where),
          connected.length
            ? connected.map(([r, text]) => {
              const health = D.health(state, r.id, Date.now());
              return [opening(r, text),
                health ? el("div", { class: "quiet health" + (health.failed ? " caution-text" : ""), title: "Since the agents' permissions began" }, health.text) : null];
            }).flat()
            : el("div", { class: "quiet idle" }, el("span", { class: `dot ${idle[0]}` }), el("span", null, idle[1])),
          more || link ? el("div", { class: "ed-more quiet" }, more ? el("span", null, more) : null, link) : null),
        actions ? el("div", { class: "ed-actions" }, actions) : null),
      bars?.length ? el("div", { class: "ed-bars" }, bars) : null,
      editor);
  };

  const unencrypted = (what) => {
    const notice = Kit.notice("warn", "Unencrypted (http)");
    notice.title = `${what} and all data travel in clear text`;
    return notice;
  };

  const enabledSwitch = (item, command) => {
    const toggle = Kit.toggle(item.enabled, "Enabled", (on) => run(command, { id: item.id, on }));
    toggle.title = "Off: hidden from agents, stays saved";
    return toggle;
  };

  // --- the applications ---------------------------------------------------------------

  const shown = (app) => app.label || app.name;

  /// Starts the application; if it can't, the button shows a warning for a moment, with the
  /// reason on hover.
  const launch = (app, button) =>
    invoke("app_launch", { key: app.key }).catch((e) => {
      button.replaceChildren(Icons.icon("warn"));
      button.title = `Couldn't open: ${e}`;
      setTimeout(() => { button.replaceChildren(Icons.icon("play")); button.title = `Open ${shown(app)}`; }, 3000);
    });

  const edit = (app) => {
    draft = { key: app.key, name: app.name, label: app.label || "", command: app.command || "", exe: app.exe, was: app.exe, error: null };
    draw();
    const editor = rows.querySelector(".app-editor");
    editor?.scrollIntoView({ block: "nearest" });
    editor?.querySelector("input")?.focus();
  };

  const closeEditor = () => {
    draft = null;
    draw();
  };

  const chooseExe = async () => {
    try {
      const exe = await invoke("app_choose", { exe: draft.exe });
      if (exe && draft) { draft.exe = exe; draft.error = null; draw(); }
    } catch (e) {
      if (draft) { draft.error = String(e); draw(); }
    }
  };

  const save = async () => {
    try {
      await invoke("app_edit", { key: draft.key, label: draft.label, command: draft.command, exe: draft.exe === draft.was ? null : draft.exe });
      closeEditor();
    } catch (e) {
      if (draft) { draft.error = String(e); draw(); }
    }
  };

  /// The editor, in the card it edits. What is typed is kept as an attribute too, so that a
  /// redraw of the list (a program connecting) finds it unchanged and leaves it alone.
  const editor = () => {
    const name = el("input", { type: "text", placeholder: draft.name, "aria-label": "Name", value: draft.label, maxlength: "64" });
    const command = el("input", { type: "text", class: "mono", placeholder: E.cliFrom(draft.label.trim() || draft.name), "aria-label": "Command", value: draft.command, maxlength: "24", spellcheck: "false" });
    name.addEventListener("input", () => {
      draft.label = name.value;
      name.setAttribute("value", name.value);
      command.setAttribute("placeholder", E.cliFrom(name.value.trim() || draft.name));
    });
    command.addEventListener("input", () => {
      draft.command = command.value;
      command.setAttribute("value", command.value);
    });
    const moved = draft.exe !== draft.was;
    return el("div", { class: "inline-editor app-editor", "data-id": `edit:${draft.key}` },
      el("label", { class: "field" }, el("span", null, "Name"), name),
      el("label", { class: "field" }, el("span", null, "Command"), el("div", { class: "command-line" }, el("span", { class: "mono quiet" }, "clak"), command)),
      el("div", { class: "field" }, el("span", null, "Location"),
        el("div", { class: "folder-line" },
          el("span", { class: "mono ellipsis selectable", title: draft.exe }, draft.exe),
          Kit.link("Choose…", null, chooseExe),
          moved ? Kit.link("Undo", null, () => { draft.exe = draft.was; draw(); }) : null)),
      el("div", { class: "quiet hint" }, moved
        ? "Remembered by the file at the new location, its developer or, if unsigned, its content. Its copy at the old location will ask again."
        : "Agents see the name and use the application with the command; a second open instance gets -2. Empty: its own."),
      draft.error ? Kit.notice("err", draft.error) : null,
      el("div", { class: "buttons" },
        el("button", { onclick: closeEditor }, "Cancel"),
        el("button", { class: "accent", onclick: save }, "Save")));
  };

  /// One opening of an application: what is open in it and, if it isn't `command`, what agents
  /// type for this one.
  const openingText = (r, command, now) =>
    [D.nameParts(r).what, r.name === command ? null : `clak ${r.name}`, D.plural((r.tools || []).length, "command", "commands"), r.status || `connected ${D.ago(r.since, now)}`].filter(Boolean).join(" · ");

  /// Who signed it, and the runtime when that is what is signed (Java, Python).
  const signature = (exe, signer) => {
    const runtime = Clak.runtime(exe);
    return [runtime ? Kit.tag(runtime, { help: `Runs in ${runtime}` }) : null,
      signer ? el("span", { title: runtime ? `${runtime} signed by` : "Signed by" }, Kit.badge(signer, "ok")) : Kit.badge("unsigned", "warn")];
  };

  const appCard = (app, connected, now) => {
    const command = app.command || connected[0]?.base || E.cliFrom(shown(app));
    return card({
      id: `app:${app.key}`, key: app.key, tile: Kit.tile("program", 36, app.exe), name: shown(app),
      command, tags: signature(app.exe, app.signer), where: app.exe,
      connected: connected.map((r) => [r, openingText(r, command, now)]), idle: ["", "Not connected"],
      more: [app.label ? `Its own name: ${app.name}` : null, `Allowed ${D.ago(app.since, now)}`, app.signer ? null : "this version of the file only"].filter(Boolean).join(" · "),
      actions: [
        Kit.iconButton("play", `Open ${shown(app)}`, (e) => launch(app, e.currentTarget)),
        E.moreButton(() => [
          ...(ctx.readonly ? [] : [{ label: "Edit…", run: () => edit(app) }, "-"]),
          { label: "Forget", danger: true, help: "It will ask again the next time it connects", run: () => Panel.send({ type: "forget_app", key: app.key }) },
        ])],
      editor: draft?.key === app.key ? editor() : null,
    });
  };

  /// Connected, but not among what Clak keeps: nothing to manage, only its page.
  const looseCard = (r, now) =>
    card({
      id: r.cache, key: r.id, tile: Kit.programTile(state, r, 36), name: D.nameParts(r).app, command: r.name,
      tags: r.origin?.kind || !r.origin?.exe ? null : signature(r.origin.exe, r.origin.signer), where: r.origin?.exe || r.origin?.url || r.origin?.command || "",
      connected: [[r, openingText(r, r.name, now)]],
    });

  // --- the MCP servers and the APIs -----------------------------------------------------

  /// The state in one word, for the pill: the detail is in the row below.
  const word = (c) => {
    if (!c.enabled) return "Off";
    if (c.state === "unreachable" && c.transport === "stdio") return "Waiting to retry";
    return c.state ? c.state[0].toUpperCase() + c.state.slice(1) : "";
  };

  const serverCard = (c, connected, now) => {
    const manage = !ctx.readonly;
    const kind = D.connectorKind(c);
    const stdio = c.transport === "stdio";
    const says = D.connectorState(c, now);
    const bars = [];
    const empty = c.state === "active" && c.tools === 0;
    if (c.enabled && stdio && (c.state === "unreachable" || empty)) {
      bars.push(Kit.notice("info", el("div", null,
        empty ? "No commands yet. Open the local app if needed. Clak checks again automatically."
          : "Clak will retry automatically. Open the local app if the server needs it.",
        c.error ? el("div", { class: "quiet selectable" }, c.error) : null),
        manage ? el("button", { onclick: () => run("connector_retry", { id: c.id }) }, empty ? "Refresh now" : "Retry now") : null));
    } else if (c.enabled && c.state !== "active" && c.error) {
      // The button that repairs: a new sign-in, or the window to change the token.
      const signIn = c.state === "sign-in required";
      const fixable = manage && (signIn || c.state === "token rejected");
      bars.push(Kit.notice(kind === "err" ? "err" : "warn", c.error, fixable
        ? el("button", { onclick: () => run("connector_open", { id: c.id, signIn }) }, signIn ? "Sign in…" : "Edit…")
        : null));
    }
    if (D.unencrypted(c.url)) bars.push(unencrypted("The token"));
    return card({
      id: `mcp:${c.id}`, key: c.id, tile: Kit.tile("mcp", 36, `mcp:${c.id}`), name: c.name, command: c.cli || c.command || E.cliFrom(c.name),
      badge: kind === "ok" || !word(c) ? null : Kit.badge(word(c), kind),
      tags: [Kit.tag("MCP"), c.auth === "oauth" ? Kit.tag("OAuth") : null,
        stdio ? Kit.tag("stdio", { help: "A program on this computer, started by Clak" }) : null],
      where: stdio ? c.launch : c.url, connected: connected.map((r) => [r, says]), idle: [kind, says], off: !c.enabled, bars,
      actions: manage ? [
        enabledSwitch(c, "connector_enable"),
        E.moreButton(() => [
          { label: "Edit…", run: () => run("connector_open", { id: c.id, signIn: false }) },
          { label: c.enabled ? "Turn off" : "Turn on", run: () => run("connector_enable", { id: c.id, on: !c.enabled }) },
          "-",
          { label: "Remove", danger: true, run: () => run("connector_remove", { id: c.id }) },
        ])] : null,
    });
  };

  const apiCard = (a, connected) => {
    const manage = !ctx.readonly;
    const oauth = a.auth === "oauth" || a.auth === "oauth-app";
    const signIn = () => run("api_open", { id: a.id, signIn: true });
    // The OAuth sign-in must be redone: the row says so, and the button redoes it.
    const needsSignIn = a.enabled && a.state === "sign-in required";
    const says = D.apiState(a);
    return card({
      id: `api:${a.id}`, key: a.id, tile: Kit.tile("api", 36, `api:${a.id}`), name: a.name, command: a.cli || a.command || E.cliFrom(a.name),
      badge: !a.enabled ? Kit.badge("Off", "off") : needsSignIn ? Kit.badge("Sign-in required", "err") : null,
      tags: [Kit.tag("API"), oauth ? Kit.tag("OAuth") : null],
      where: a.base_url, connected: connected.map((r) => [r, says]), idle: [!a.enabled ? "" : needsSignIn ? "err" : "ok", says], off: !a.enabled,
      bars: [
        needsSignIn ? Kit.notice("err", "The service no longer accepts the sign-in", manage ? el("button", { onclick: signIn }, "Sign in…") : null) : null,
        a.auth !== "none" && D.unencrypted(a.base_url) ? unencrypted("The key") : null,
      ].filter(Boolean),
      actions: manage ? [
        enabledSwitch(a, "api_enable"),
        E.moreButton(() => [
          { label: "Edit…", run: () => run("api_open", { id: a.id, signIn: false }) },
          ...(oauth ? [{ label: "Sign in…", run: signIn }] : []),
          { label: a.enabled ? "Turn off" : "Turn on", run: () => run("api_enable", { id: a.id, on: !a.enabled }) },
          "-",
          { label: "Remove", danger: true, run: () => run("api_remove", { id: a.id }) },
        ])] : null,
    });
  };

  // --- the list -----------------------------------------------------------------------

  /// Everything there is: { kind, id, url, card }, each kind in the order it was added. `url`
  /// is null for what is on this computer.
  const programs = (s) => {
    const bySince = (items) => [...(items || [])].sort((a, b) => a.since - b.since);
    // What is connected goes with the entry it belongs to; what is left is an entry of its own.
    const left = new Set(bySince(s.resources).filter((r) => r.origin?.kind !== "hub"));
    const take = (mine) => {
      const taken = [...left].filter(mine);
      taken.forEach((r) => left.delete(r));
      return taken;
    };
    const known = [
      ...bySince(s.apps).map((a) => {
        const connected = take((r) => r.cache === `app:${a.key}`);
        return { kind: "apps", id: a.key, url: null, card: (now) => appCard(a, connected, now) };
      }),
      ...bySince(s.connectors).map((c) => {
        const connected = take((r) => r.id === c.resource_id);
        return { kind: "mcp", id: c.id, url: c.transport === "stdio" ? null : c.url, card: (now) => serverCard(c, connected, now) };
      }),
      ...bySince(s.apis).map((a) => {
        const connected = take((r) => r.id === a.resource_id);
        return { kind: "apis", id: a.id, url: a.base_url, card: () => apiCard(a, connected) };
      }),
    ];
    return [...known, ...[...left].map((r) => ({
      kind: r.origin?.kind !== "connector" ? "apps" : r.origin.protocol === "rest" ? "apis" : "mcp",
      id: r.id, url: r.origin?.url || null, card: (now) => looseCard(r, now),
    }))];
  };

  /// Clak's own settings, which agents can ask to change: there, but not one of the user's.
  const own = () => (state.resources || []).filter((r) => r.origin?.kind === "hub").map((r) =>
    el("div", { class: "own", "data-id": r.id },
      Kit.clickRow(el("span", { class: "row-body" }, Kit.programTile(state, r, 20),
        el("span", { class: "quiet ellipsis" }, `Clak's own settings are a program too · clak ${r.name}`)),
        () => Panel.show(`programs:program:${r.id}`), "Origin and commands")));

  const setFilter = (id) => {
    filter = id;
    draw();
    page.scrollTop = 0;
  };

  /// The filter is made once and brought up to date: the keyboard moves along it.
  const makeFilter = () => {
    for (const [id, { title }] of Object.entries(FILTERS)) {
      const count = el("span", { class: "count" });
      choices[id] = { count, button: el("button", { id: `filter-${id}`, type: "button", role: "radio" }, title, count) };
    }
    const buttons = Object.values(choices).map((c) => c.button);
    const group = el("div", { class: "segmented", role: "radiogroup", "aria-label": "Show" }, buttons);
    select = E.segments(group, choices[filter].button, (id) => setFilter(id.slice("filter-".length)));
    return el("div", { class: "filter" }, group);
  };

  const drawList = () => {
    const now = Date.now();
    const all = programs(state);
    const listed = filter === "all" ? all : all.filter((p) => p.kind === filter);
    const { empty } = FILTERS[filter];
    add.disabled = ctx.readonly;
    for (const [id, { count }] of Object.entries(choices)) count.textContent = id === "all" ? all.length : all.filter((p) => p.kind === id).length;
    select(choices[filter].button);
    intro.textContent = FILTERS[filter].intro;
    discovery.classList.toggle("hidden", filter === "apps" || filter === "apis");
    const needs = new Set(D.attention(state).map((n) => n.id));
    const groups = D.byDomain(listed, (p) => p.url, "On this computer").map((g) => ({
      key: g.key,
      title: g.title,
      help: g.key === "local" ? "Applications, and servers started by Clak on this computer" : `What is at ${g.title} and its subdomains`,
      alert: g.items.filter((p) => needs.has(p.id)).length,
      items: g.items.map((p) => p.card(now)),
    }));
    Kit.replace(rows,
      state.offline ? Kit.offline()
        : listed.length ? Kit.groups("clak.programs.closed", groups)
          : Discovery.reviewing() ? null
            : Kit.empty(empty[0], empty[1], ctx.readonly ? "This hub has none." : empty[2]),
      filter === "all" ? own() : null);
  };

  const draw = () => {
    if (!page) return;
    // Without a hub there is no program to look at.
    if (state.offline) ProgramPage.show(null);
    list.classList.toggle("hidden", ProgramPage.showing());
    if (ProgramPage.showing()) ProgramPage.draw();
    else drawList();
  };

  const toList = () => {
    ProgramPage.show(null);
    draw();
    Clak.enter(list, { rise: Clak.mac ? 6 : 12 });
    page.scrollTop = scrolled;
  };

  const openPage = (where) => {
    if (!ProgramPage.showing()) scrolled = page.scrollTop;
    ProgramPage.show(where);
    list.classList.add("hidden");
  };

  const discover = () => {
    setFilter("mcp");
    Discovery.review();
  };

  const visible = () => !page.classList.contains("hidden");

  Panel.tab({
    id: "programs",
    title: "Programs",
    icon: "apps",
    order: 20,
    count: (s) => programs(s).length,
    alert: (s) => D.attention(s).length,

    mount(section) {
      page = section;
      add = el("button", { class: "accent", "aria-haspopup": "menu" }, Icons.icon("plus"), "Add");
      add.addEventListener("click", () => E.menu(add, [
        { label: "MCP server…", run: () => run("connector_open", { id: null, signIn: false }) },
        { label: "REST API…", run: () => run("api_open", { id: null, signIn: false }) },
        "-",
        { label: "Discover MCP servers…", run: discover },
      ]));
      intro = el("p", { class: "intro" });
      discovery = Discovery.mount(draw);
      rows = el("div");
      list = el("div", null, Kit.title("Programs", add), makeFilter(), intro, discovery, rows);
      page.append(list, ProgramPage.mount(toList));
      setInterval(() => visible() && draw(), 30000);
    },

    shown() {
      if (!ProgramPage.showing()) Discovery.look();
    },

    home() {
      if (ProgramPage.showing()) toList();
    },

    /// "apps", "mcp", "apis": the list, on that kind. "program:<resource id>": its page.
    /// "commands:<key>": what the user decided about a program's commands, connected or not.
    route(where) {
      const [kind, ...rest] = where.split(":");
      const id = rest.join(":");
      if (id) return openPage(kind === "commands" ? { page: "commands", key: id } : { page: "program", id });
      if (!FILTERS[kind]) return;
      ProgramPage.show(null);
      setFilter(kind);
    },

    render(s, c) {
      state = s;
      ctx = c;
      // Forgotten meanwhile, or the hub is now elsewhere: nothing left to edit.
      if (draft && (ctx.readonly || !(s.apps || []).some((a) => a.key === draft.key))) draft = null;
      if (visible()) Discovery.update(s);
      draw();
    },

    message: (m) => ProgramPage.message(m),
  });
})();
