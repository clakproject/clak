// MCP connectors and local discovery. Only the local panel can import a selection.
"use strict";

(() => {
  const { el, invoke } = Clak;
  const D = Describe;
  const E = Editors;
  const TINT = "#5856d6";
  let page = null;
  let list = null;
  let add = null;
  let importButton = null;
  let discovery = null;
  let state = Panel.state();
  let ctx = Panel.ctx();

  const run = (cmd, args) => invoke(cmd, args).catch((e) => console.warn(cmd, E.message(e)));

  /// How it has been answering the agents: in the warning color if the last command failed.
  const healthLine = (resourceId, now) => {
    const h = D.health(state, resourceId, now);
    return h ? el("div", { class: "quiet-text ed-state" + (h.failed ? " caution" : ""), title: "Since the agents' permissions began" }, h.text) : null;
  };

  /// The state in one word, for the pill: the detail is in the row below.
  const word = (c) => {
    if (!c.enabled) return "Off";
    if (c.state === "unreachable" && c.transport === "stdio") return "Waiting to retry";
    return c.state ? c.state[0].toUpperCase() + c.state.slice(1) : "";
  };

  /// Its commands as Clak keeps them, also while it is off: a link to review them.
  const commandsLink = (key) => {
    const kept = (state.commands || []).find((p) => p.key === key);
    if (!kept) return null;
    const text = `Commands: ${kept.approved} approved` + (kept.to_review ? ` · ${kept.to_review} to review` : "");
    return el("button", { class: "link small-link", title: "Which commands run without asking", onclick: () => Panel.show(`status:commands:${key}`) }, text);
  };

  const card = (c, now, manage) => {
    const kind = D.connectorKind(c);
    const oauth = c.auth === "oauth";
    const stdio = c.transport === "stdio";
    const where = stdio ? c.launch : c.url;
    const users = D.users(state, c.resource_id, "");
    const actions = manage
      ? el("div", { class: "ed-actions" },
        Kit.toggle(c.enabled, "Enabled", (on) => run("connector_enable", { id: c.id, on })),
        E.moreButton(() => [
          ...(c.resource_id ? [{ label: "Commands…", run: () => Panel.show(`status:program:${c.resource_id}`) }] : []),
          { label: "Edit…", run: () => run("connector_open", { id: c.id, signIn: false }) },
          { label: c.enabled ? "Turn off" : "Turn on", run: () => run("connector_enable", { id: c.id, on: !c.enabled }) },
          "-",
          { label: "Remove", danger: true, run: () => run("connector_remove", { id: c.id }) },
        ]))
      : null;
    if (actions) actions.firstChild.title = "Off: hidden from agents, stays saved";

    const bars = [];
    const empty = c.state === "active" && c.tools === 0;
    if (c.enabled && stdio && (c.state === "unreachable" || empty)) {
      bars.push(Kit.bar("info", el("div", null,
        empty ? "No commands yet. Open the local app if needed. Clak checks again automatically."
          : "Clak will retry automatically. Open the local app if the server needs it.",
        c.error ? el("div", { class: "quiet selectable" }, c.error) : null),
        manage ? el("button", { onclick: () => run("connector_retry", { id: c.id }) }, empty ? "Refresh now" : "Retry now") : null));
    } else if (c.enabled && c.state !== "active" && c.error) {
      // The button that repairs: a new sign-in, or the window to change the token.
      const fixable = manage && (c.state === "token rejected" || c.state === "sign-in required");
      const signIn = c.state === "sign-in required";
      bars.push(Kit.bar(kind === "err" ? "err" : "warn", c.error, fixable
        ? el("button", { onclick: () => run("connector_open", { id: c.id, signIn }) }, signIn ? "Sign in…" : "Edit…")
        : null));
    }
    if (D.unencrypted(c.url)) {
      const b = Kit.bar("warn", "Unencrypted (http)");
      b.title = "The token and all data travel in clear text";
      bars.push(b);
    }

    return el("div", { class: "card ed-card" + (c.enabled ? "" : " off"), "data-id": c.id },
      el("div", { class: "row-body top" },
        Clak.withIcon(E.tile(oauth ? "key" : "connector", TINT), `mcp:${c.id}`, 36),
        el("div", { class: "lines" },
          el("div", { class: "ed-title" },
            el("strong", { class: "ed-name" }, c.name),
            word(c) ? Kit.badge(word(c), kind) : null,
            oauth ? Kit.tag("OAuth") : null,
            stdio ? Kit.tag("stdio", { help: "A program on this computer, started by Clak" }) : null,
            Kit.tag(`clak ${c.cli || c.command || E.cliFrom(c.name)}`, { mono: true, accent: Clak.mac, help: "What agents type" })),
          el("div", { class: "mono quiet ellipsis selectable", title: where }, where),
          el("div", { class: "quiet-text ed-state" }, D.connectorState(c, now)),
          healthLine(c.resource_id, now),
          commandsLink(`mcp:${c.id}`),
          users ? el("div", { class: "users" }, Kit.icon("people"), el("span", null, users)) : null),
        actions),
      bars.length ? el("div", { class: "indent ed-bars" }, bars) : null);
  };

  const scan = async (review = false) => {
    if (ctx.readonly || discovery?.busy) return;
    const step = { found: null, local: null, chosen: new Set(), results: {}, review, busy: "scan" };
    discovery = step;
    draw();
    try {
      step.found = await invoke("connector_import_list") || [];
    } catch (e) {
      step.error = E.message(e);
      step.found = [];
    }
    step.busy = null;
    draw();
  };

  const review = () => {
    if (!discovery) return scan(true);
    discovery.review = true;
    draw();
    page.scrollTop = 0;
  };

  // A local reply confirms the address. Keep the profile that supplies its credentials.
  const entries = (step) => {
    if (!step.local?.length) return step.found;
    const confirmed = new Set(step.local.map(target));
    const base = step.found.filter((f) => f.evidence !== "app" || !confirmed.has(target(f)));
    const known = new Set(base.map(target));
    return [...step.local.filter((f) => !known.has(target(f))), ...base];
  };

  const checkLocal = async () => {
    const step = discovery;
    if (!step || step.busy || ctx.readonly) return;
    step.busy = "check";
    step.error = null;
    draw();
    try {
      step.local = await invoke("connector_check_local");
    } catch (e) {
      step.local = null;
      step.error = E.message(e);
    }
    const available = new Set(entries(step).filter((f) => !f.added).map((f) => f.key));
    step.chosen = new Set([...step.chosen].filter((key) => available.has(key)));
    step.busy = null;
    draw();
  };

  const runImport = async () => {
    const step = discovery;
    const keys = [...step.chosen];
    if (!keys.length || step.busy) return;
    step.busy = "import";
    step.error = null;
    draw();
    try {
      const results = await invoke("connector_import", { keys });
      for (const result of results) step.results[result.key] = result;
      const found = entries(step);
      const added = new Map(found.filter((f) => step.results[f.key]?.ok)
        .map((f) => [target(f), step.results[f.key].name || f.name]));
      for (const f of found) {
        if (added.has(target(f))) f.added = added.get(target(f));
      }
      step.chosen.clear();
    } catch (e) {
      step.error = E.message(e);
    }
    step.busy = null;
    draw();
  };

  // Two clients can have the same command or URL with different credentials.
  const target = (f) => {
    if (f.transport === "stdio") return JSON.stringify([f.program, ...f.args]);
    try { return new URL(f.url).href; } catch { return f.url; }
  };

  const foundRow = (f) => {
    const result = discovery.results[f.key];
    const blocked = !!f.problem || !!f.added || !!result?.ok;
    const box = el("input", { type: "checkbox", "aria-label": `${f.source}: ${f.name}`,
      checked: discovery.chosen.has(f.key), disabled: blocked || discovery.busy });
    box.addEventListener("change", () => {
      if (box.checked) {
        for (const item of entries(discovery)) {
          if (target(item) === target(f)) discovery.chosen.delete(item.key);
        }
        discovery.chosen.add(f.key);
      } else {
        discovery.chosen.delete(f.key);
      }
      draw();
    });
    const stdio = f.transport === "stdio";
    const reply = discovery.local?.find((item) => target(item) === target(f));
    const possible = f.evidence === "executable";
    const label = reply ? Kit.badge("MCP replied", "ok") : possible ? Kit.badge("Possible", "warn")
      : f.evidence === "app" ? Kit.badge("Installed", "accent")
      : Kit.tag(f.evidence === "bundle" ? "Extension" : "Profile");
    const where = stdio ? [f.program, ...f.args].map((s) => !s || /[\s"']/.test(s) ? JSON.stringify(s) : s).join(" ") : f.url;
    const carries = stdio
      ? (f.env.length ? `Variables: ${f.env.join(", ")}` : "")
      : (f.token ? "Includes a bearer token" : "");
    const detail = result
      ? el("div", { class: result.ok ? "quiet" : "danger" }, result.message)
      : f.added
        ? el("div", { class: "quiet" }, `Already in Clak as “${f.added}”`)
        : f.problem
          ? el("div", { class: "caution" }, `${f.problem} Add it manually.`)
          : carries ? el("div", { class: "quiet" }, carries) : null;
    const setup = async () => {
      try {
        await invoke("connector_open", { id: null, signIn: false, candidate: f.key });
      } catch (e) {
        if (discovery) discovery.error = E.message(e);
        draw();
      }
    };
    return el(possible ? "div" : "label", { class: "pick import-row", "data-id": `import:${f.key}` }, possible ? null : box,
      el("div", { class: "lines" },
        el("div", { class: "ed-title" }, el("strong", null, f.name),
          Kit.tag(stdio ? "stdio" : "HTTP"), label),
        el("div", { class: "mono quiet" }, where),
        reply ? el("div", { class: "quiet" }, `Server name reported by MCP — ${reply.hint}`)
          : f.hint && !blocked ? el("div", { class: possible ? "caution" : "quiet" }, f.hint) : null,
        !blocked && !stdio && D.unencrypted(f.url)
          ? el("div", { class: "caution" }, f.token ? "HTTP sends the token and data in clear text." : "HTTP sends data in clear text.") : null,
        detail,
        possible && !blocked ? el("button", { class: "link", disabled: !!discovery.busy, onclick: setup }, "Set up command…") : null));
  };

  const importCard = () => {
    const { local, busy, chosen, results, error } = discovery;
    const found = entries(discovery);
    const sources = [...new Set((found || []).map((f) => f.source))];
    const duplicates = found && new Set(found.map(target)).size < found.length;
    return el("div", { class: "card ed-dialog import-card discovery" },
      el("div", { class: "editor-title" }, el("h2", null, "Discover MCP servers"),
        el("p", { class: "quiet" }, "Clak checks client profiles, apps, extensions and programs on PATH. Only import servers you trust. Import starts them and can copy variables or tokens."),
        duplicates ? el("p", { class: "quiet" }, "For duplicate commands or addresses, choose which app supplies the credentials.") : null),
      el("div", { class: "local-check" },
        el("div", { class: "lines" }, el("strong", null, "Local HTTP"),
          el("div", { class: "quiet", role: "status" }, busy === "check" ? "Waiting for local MCP replies…"
            : local?.length ? Clak.plural(local.length, "MCP server replied", "MCP servers replied")
            : local ? "No MCP reply. Enable the server in Figma or JetBrains and try again."
            : "Check the default Figma and JetBrains addresses on this computer without credentials.")),
        el("button", { disabled: !!busy, onclick: checkLocal }, local ? "Check again" : "Check local HTTP")),
      found === null
        ? el("div", { class: "quiet", role: "status" }, "Looking for MCP servers…")
        : found.length
          ? sources.map((source) => el("div", { class: "import-source" },
            el("div", { class: "section" }, el("h3", null, source)),
            found.filter((f) => f.source === source).map(foundRow)))
          : !error && !local ? el("div", { class: "quiet" }, "No local files matched. Check local HTTP or use Add server.") : null,
      error ? Kit.bar("err", error) : null,
      el("div", { class: "buttons" },
        el("button", { class: "link", disabled: busy, onclick: () => scan(true) }, "Refresh"),
        el("button", { disabled: busy, onclick: () => scan() }, Object.keys(results).length ? "Done" : "Cancel"),
        found?.length ? el("button", { class: "accent", disabled: !chosen.size || busy, onclick: runImport },
          busy === "import" ? "Importing…" : chosen.size ? `Import ${chosen.size}` : "Import") : null));
  };

  const suggestion = () => {
    if (!discovery) return null;
    if (discovery.review) return importCard();
    if (discovery.error) return Kit.bar("warn", discovery.error, el("button", { onclick: () => scan() }, "Retry"));
    const fresh = (discovery.found || []).filter((f) => !f.added);
    if (!fresh.length) return null;
    const count = new Set(fresh.map(target)).size;
    const sources = [...new Set(fresh.map((f) => f.source))].join(", ");
    return Kit.bar("info", el("div", { role: "status" },
      el("strong", null, Clak.plural(count, "possible MCP server", "possible MCP servers")),
      el("div", { class: "quiet" }, sources)), el("button", { onclick: review }, "Review…"));
  };

  const draw = () => {
    if (!page) return;
    const manage = !ctx.readonly;
    add.disabled = !manage;
    if (!manage) discovery = null;
    importButton.disabled = !manage || !!discovery?.review;
    const now = Date.now();
    const connectors = state.connectors || [];
    // By the domain of their address: the servers of one service together, and the
    // programs on this computer last.
    const needs = new Set(D.attention(state).filter((n) => n.kind === "mcp").map((n) => n.id));
    const groups = D.byDomain(connectors, (c) => (c.transport === "stdio" ? null : c.url), "On this computer").map((g) => ({
      key: g.key,
      title: g.title,
      help: g.key === "local" ? "Programs started by Clak on this computer" : `The servers at ${g.title} and its subdomains`,
      alert: g.items.filter((c) => needs.has(c.id)).length,
      items: g.items.map((c) => card(c, now, manage)),
    }));
    Kit.replace(list,
      suggestion(),
      Kit.section("Configured servers", {
        count: connectors.length,
        help: Clak.mac
          ? "Agents see them as connected programs. Tokens and sign-ins stay in your keychain."
          : "Agents see them as connected programs. Tokens and sign-ins stay encrypted for your Windows user.",
      }),
      connectors.length === 0 && !discovery?.review ? Kit.empty("mcp", "No MCP servers yet", manage ? "Use Discover to find servers on this computer or add a command or address." : "This hub has no servers.") : Kit.groups("clak.mcp.closed", groups));
  };

  Panel.tab({
    id: "mcp",
    title: "MCP",
    icon: "mcp",
    order: 40,
    count: (s) => (s.connectors || []).length,
    alert: (s) => D.attention(s).filter((n) => n.kind === "mcp").length,

    mount(section) {
      page = section;
      add = el("button", {
        class: "accent",
        title: "An MCP server: an address, or a program on this computer",
        "aria-label": "Add server",
        onclick: () => run("connector_open", { id: null, signIn: false }),
      }, E.buttonIcon("plus"), "Add server…");
      importButton = el("button", { title: "Find MCP servers on this computer", onclick: review }, "Discover…");
      list = el("div");
      page.append(Kit.title("MCP servers", importButton, add), list);
      setInterval(() => !page.classList.contains("hidden") && draw(), 30000);
    },

    shown(s, c) {
      state = s;
      ctx = c;
      if (!discovery?.review) scan();
    },

    render(s, c) {
      const changed = (s.connectors || []).length !== (state.connectors || []).length;
      state = s;
      ctx = c;
      if (!page.classList.contains("hidden") && (!discovery || (changed && !discovery.review))) scan();
      draw();
    },
  });
})();
