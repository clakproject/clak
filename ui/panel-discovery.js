// The MCP servers already on this computer, in other apps' settings and on PATH: found when the
// Programs tab opens, picked and imported in a card above its list. Only where the hub runs.
"use strict";

const Discovery = (() => {
  const { el, invoke } = Clak;
  const D = Describe;
  const E = Editors;
  const host = el("div");
  let onchange = null;
  let servers = 0; // how many Clak had when it last looked
  /// The last look: { found, local, chosen, results, review, busy, error }.
  let discovery = null;

  const scan = async (review = false) => {
    if (Panel.ctx().readonly || discovery?.busy) return;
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
    if (!step || step.busy || Panel.ctx().readonly) return;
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
          ? el("div", { class: "caution-text" }, `${f.problem} Add it manually.`)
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
          : f.hint && !blocked ? el("div", { class: possible ? "caution-text" : "quiet" }, f.hint) : null,
        !blocked && !stdio && D.unencrypted(f.url)
          ? el("div", { class: "caution-text" }, f.token ? "HTTP sends the token and data in clear text." : "HTTP sends data in clear text.") : null,
        detail,
        possible && !blocked ? el("button", { class: "link", disabled: !!discovery.busy, onclick: setup }, "Set up command…") : null));
  };

  const importCard = () => {
    const { local, busy, chosen, results, error } = discovery;
    const found = entries(discovery);
    const sources = [...new Set((found || []).map((f) => f.source))];
    const duplicates = found && new Set(found.map(target)).size < found.length;
    return el("div", { class: "card import-card discovery" },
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
          : !error && !local ? el("div", { class: "quiet" }, "No local files matched. Check local HTTP or use Add.") : null,
      error ? Kit.notice("err", error) : null,
      el("div", { class: "buttons" },
        el("button", { class: "link", disabled: busy, onclick: () => scan(true) }, "Refresh"),
        el("button", { disabled: busy, onclick: () => scan() }, Object.keys(results).length ? "Done" : "Cancel"),
        found?.length ? el("button", { class: "accent", disabled: !chosen.size || busy, onclick: runImport },
          busy === "import" ? "Importing…" : chosen.size ? `Import ${chosen.size}` : "Import") : null));
  };

  /// What it shows in the list: the servers to pick, or a line saying that there are some.
  const content = () => {
    if (!discovery) return null;
    if (discovery.review) return importCard();
    if (discovery.error) return Kit.notice("warn", discovery.error, el("button", { onclick: () => scan() }, "Retry"));
    const fresh = (discovery.found || []).filter((f) => !f.added);
    if (!fresh.length) return null;
    const count = new Set(fresh.map(target)).size;
    const sources = [...new Set(fresh.map((f) => f.source))].join(", ");
    return Kit.notice("info", el("div", { role: "status" },
      el("strong", null, Clak.plural(count, "possible MCP server", "possible MCP servers")),
      el("div", { class: "quiet" }, sources)), el("button", { onclick: review }, "Review…"));
  };

  const draw = () => {
    Kit.replace(host, content());
    onchange();
  };

  return {
    /// Its place in the tab; `changed` is called when a review opens, closes or moves on.
    mount(changed) {
      onchange = changed;
      return host;
    },
    review,
    reviewing: () => !!discovery?.review,
    /// Looks again, unless the user is picking.
    look() {
      if (!discovery?.review) scan();
    },
    /// A new state of the hub: another number of servers is worth another look.
    update(state) {
      const now = (state.connectors || []).length;
      const changed = now !== servers;
      servers = now;
      if (Panel.ctx().readonly) {
        if (discovery) { discovery = null; draw(); }
      } else if (!discovery || (changed && !discovery.review)) scan();
    },
  };
})();
