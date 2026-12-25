// Shared controls and status labels for the panel and tray.
"use strict";

const Kit = (() => {
  const el = Clak.el;

  const { icon } = Icons;

  /// A tile with a symbol; with `exe`, the program's own icon takes its place once read.
  const tile = (name, size, exe) =>
    Clak.withIcon(el("span", { class: `tile size-${size}` }, icon(name)), exe, size);

  /// An agent's tile: its own icon, or its initials. The name without the folder it is in:
  /// the same agent has the same color everywhere.
  const agentTile = (session, size) => Clak.withIcon(Clak.initials(session.name || session.label, size), session.exe, size);

  /// A connected program's tile: the icon of its executable, of the MCP server or API behind
  /// it, or Clak's for the hub's own settings.
  const programTile = (state, r, size) => {
    const o = r?.origin;
    if (o?.kind === "hub") return tile("settings", size, "clak");
    if (o?.kind === "connector") return tile(o.protocol === "rest" ? "api" : "mcp", size, Describe.iconSource(state, r.id));
    return tile("program", size, o?.kind ? null : o?.exe);
  };

  /// A program's name, with what is open in it next to it, quieter.
  const programName = (r, fallback) => {
    const { app, what } = Describe.nameParts(r, fallback);
    return el("span", { class: "program-name ellipsis", title: what ? `${app} — ${what}` : null },
      el("strong", null, app), what ? el("span", { class: "what" }, what) : null);
  };

  /// The page title, with what it needs on the right (a filter, a button).
  const title = (text, ...right) => el("header", { class: "title" }, el("h1", null, text), right.length ? el("div", { class: "actions" }, right) : null);

  /// The way back, then the page's title: "Status › Blender — Project". `trail` is [text, on
  /// click]…: on the Mac only the page above, over the title; on Windows all of it, the large
  /// NavigationView breadcrumbs.
  const crumbs = (trail, last, mono) => {
    if (Clak.mac) {
      const [text, back] = trail[trail.length - 1];
      return [el("button", { class: "back", onclick: back }, icon("back"), el("span", null, text)),
        el("header", { class: "title" }, el("h1", { class: mono ? "mono" : "" }, last))];
    }
    const parts = [];
    for (const [text, onclick] of trail) parts.push(el("button", { class: "crumb", onclick, title: text }, text), icon("chevron", "sep"));
    parts.push(el("h1", { class: mono ? "mono" : "" }, last));
    return [el("header", { class: "title crumbs" }, parts)];
  };

  /// A section title, with the small count and what goes on the right.
  const section = (text, options = {}) =>
    el("div", { class: "section" },
      el("h2", { title: options.help }, text),
      options.count === undefined ? null : el("span", { class: "count" }, String(options.count)),
      options.right ? el("div", { class: "actions" }, options.right) : null);

  /// Nothing here: what would be, and optionally the button to start with.
  const empty = (name, text, help, button) =>
    el("div", { class: "empty" }, name ? icon(name) : null,
      el("div", { class: "lines" }, el("strong", null, text), help ? el("div", { class: "quiet" }, help) : null), button || null);

  /// No hub: nothing to list, whatever the page.
  const offline = () =>
    empty("power", "The hub isn't running", Clak.mac ? "Agents can't reach your programs. Reopen Clak to start it." : "It starts by itself when an agent runs clak.");

  /// A row of Settings: icon, title, the detail below, and the control on the right.
  const setting = (glyph, title, detail, control, options = {}) =>
    el("div", { class: "setting", title: options.help }, icon(glyph, "lead"),
      el("div", { class: "lines" }, el("div", null, title),
        detail ? el("div", { class: (options.tone || "quiet") + " selectable" + (options.mono ? " mono" : "") }, detail) : null,
        options.below || null),
      control ? el("div", { class: "actions" }, control) : null);

  /// The pill of a state: tone is ok | warn | err | off | accent.
  const badge = (text, tone) => el("span", { class: "badge " + (tone || "off") }, text);

  /// A label: `clak notion`, "12 commands".
  const tag = (text, options = {}) =>
    el("span", { class: "tag" + (options.tone ? " " + options.tone : "") + (options.mono ? " mono" : ""), title: options.help }, text);

  /// An alert bar (info | warn | err | ok), with a button on the right if needed.
  const bar = (tone, text, button) =>
    el("div", { class: "bar " + tone }, icon(tone === "warn" ? "warn" : tone === "err" ? "err" : tone === "ok" ? "ok" : "info"),
      el("div", { class: "text" }, text), button || null);

  /// How much of the whole, from 0 to 100: what it is is said in words next to it.
  const meter = (percent) => el("progress", { class: "meter", max: 100, value: percent, "aria-hidden": "true" });

  const iconButton = (name, label, onclick) =>
    el("button", { class: "icon-button", title: label, "aria-label": label, onclick }, icon(name));

  /// Brings a connected program to the front: the app whose window shows it. If it can't,
  /// the button says why on hover, for a moment.
  const bringToFront = (button, id) =>
    Clak.invoke("bring_to_front", { id }).catch((e) => {
      const help = button.title;
      button.title = `Couldn't bring it to the front: ${e}`;
      button.classList.add("failed");
      setTimeout(() => { button.title = help; button.classList.remove("failed"); }, 3000);
    });

  /// A button that looks like a link, with the icon in front.
  const link = (text, name, onclick, help) =>
    el("button", { class: "link", title: help, onclick }, name ? icon(name) : null, el("span", null, text));

  /// A switch. On Windows with "On"/"Off" next to it, as in WinUI.
  const toggle = (checked, label, onchange, disabled) => {
    // Also as an attribute: so a value changed from outside redraws the row (see replace).
    const input = el("input", { type: "checkbox", role: "switch", "aria-label": label, disabled: !!disabled, checked: !!checked });
    input.checked = !!checked;
    const state = el("span", { class: "state" }, checked ? "On" : "Off");
    input.addEventListener("change", () => {
      state.textContent = input.checked ? "On" : "Off";
      onchange(input.checked);
    });
    return el("label", { class: "switch" }, state, input, el("span", { class: "track" }));
  };

  /// A row that opens on click, with the arrow on the right.
  const clickRow = (content, onclick, help) =>
    el("button", { class: "click-row", onclick, title: help }, content, icon("chevron", "chevron"));

  /// What a control is called: its label, its title, its text, or the text of the label
  /// it sits in.
  const nameOf = (node) => node.getAttribute("aria-label") || node.getAttribute("title")
    || node.textContent.trim() || node.closest("label")?.textContent.trim() || "";

  /// Where the focus is in a container, to find it again in content drawn anew: the row it is
  /// in (`data-id`), the kind of control and its name; or else its place in that row (or in
  /// the container, outside the rows).
  const focusIn = (container) => {
    const active = document.activeElement;
    if (!active || active === document.body || !container.contains(active)) return null;
    const near = active.closest("[data-id]");
    const row = near && container.contains(near) ? near : null;
    const path = [];
    for (let node = active; node !== (row || container); node = node.parentNode) path.unshift([...node.parentNode.children].indexOf(node));
    const text = typeof active.selectionStart === "number";
    return { row: row?.dataset.id ?? null, tag: active.tagName, name: nameOf(active), path,
      start: text ? active.selectionStart : null, end: text ? active.selectionEnd : null };
  };

  const refocus = (container, was) => {
    // A row that is gone takes the focus with it.
    const scope = was.row === null ? container : [...container.querySelectorAll("[data-id]")].find((n) => n.dataset.id === was.row);
    if (!scope) return;
    const same = [...scope.querySelectorAll(was.tag)].filter((n) => nameOf(n) === was.name);
    let node = same.length === 1 ? same[0] : null;
    if (!node) {
      node = scope;
      for (const at of was.path) node = node?.children[at];
      if (node?.tagName !== was.tag) return;
    }
    node.focus({ preventScroll: true });
    if (was.start !== null && typeof node.setSelectionRange === "function") {
      try { node.setSelectionRange(was.start, was.end); } catch { /* not a text field */ }
    }
  };

  /// Replaces the content only if it really changed: a list that is recreated every
  /// time takes away the mouse hover and the selection. The control that had the focus
  /// gets it back in the new content, the same one if it is still there: from the keyboard
  /// a redraw (a connection, a minute gone by, a switch turned) doesn't throw you out.
  const replace = (container, ...nodes) => {
    const draft = document.createElement(container.tagName);
    draft.append(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
    if (draft.innerHTML === container.innerHTML) return false;
    const was = focusIn(container);
    const before = new Set([...container.querySelectorAll("[data-id]")].map((n) => n.dataset.id));
    const drawn = container.childNodes.length > 0;
    container.replaceChildren(...draft.childNodes);
    if (was && !container.contains(document.activeElement)) refocus(container, was);
    if (drawn) arrive(container, before);
    return true;
  };

  /// The rows new in a list already on screen (an agent that connects, a program allowed)
  /// arrive one after the other. Many at once is another list (a filter, another page): it
  /// is just there, as is a list drawn for the first time.
  const arrive = (container, before) => {
    if (Clak.arriving(container)) return;
    const fresh = [...container.querySelectorAll("[data-id]")].filter((n) => !before.has(n.dataset.id));
    const outer = fresh.filter((n) => !fresh.some((m) => m !== n && m.contains(n)));
    if (outer.length > 3) return;
    outer.forEach((n, i) => Clak.enter(n, { rise: 6, delay: i * 40 }));
  };

  /// Copies to the clipboard.
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Through a hidden field, which takes the focus for a moment: then back where it was.
      const was = document.activeElement;
      const area = el("textarea", { class: "unseen" });
      area.value = text;
      document.body.append(area);
      area.select();
      const done = document.execCommand("copy");
      area.remove();
      was?.focus?.({ preventScroll: true });
      return done;
    }
  };

  /// The groups closed by hand, per list (`store`): remembered on this computer, open
  /// otherwise.
  const closedGroups = (store) => {
    try {
      return new Set(JSON.parse(localStorage.getItem(store) || "[]"));
    } catch {
      return new Set();
    }
  };

  /// Cards in groups that open and close, each under its name and how many: `list` is
  /// `[{ key, title, help, alert, items }]`, `alert` the ones that need the user (a badge,
  /// seen even closed). One item alone has no header to open: it is just its card; nor has
  /// the only group, with nothing to tell it from. Opening or closing doesn't redraw: the
  /// list stays where it is.
  const groups = (store, list) => list.map((g) => {
    if (g.items.length === 1) return g.items[0];
    if (list.length === 1) return el("div", { class: "card group" }, el("div", { class: "group-body" }, g.items));
    const open = !closedGroups(store).has(g.key);
    const body = el("div", { class: "group-body" }, g.items);
    // The heading holds the button (not the other way round): a screen reader finds the
    // group among the headings, and its button says whether it is open.
    const head = el("button", { class: "group-head", "aria-expanded": String(open), title: g.help },
      icon("chevron", "group-chevron"),
      el("span", { class: "group-name" }, g.title),
      el("span", { class: "count" }, String(g.items.length)),
      g.alert ? badge(g.alert === 1 ? "1 needs you" : `${g.alert} need you`, "err") : null);
    const node = el("section", { class: "card group" + (open ? "" : " closed"), "data-id": `group:${g.key}` },
      el("h2", { class: "group-heading" }, head), body);
    head.addEventListener("click", () => {
      const closed = closedGroups(store);
      const opening = closed.has(g.key);
      if (opening) closed.delete(g.key);
      else closed.add(g.key);
      try { localStorage.setItem(store, JSON.stringify([...closed])); } catch { /* only for now */ }
      node.classList.toggle("closed", !opening);
      head.setAttribute("aria-expanded", String(opening));
      if (opening) Clak.enter(body, { rise: -6, duration: 167 });
    });
    return node;
  });

  return { tile, agentTile, programTile, programName, title, crumbs, setting, section, empty, offline, badge, tag, bar, meter, iconButton, link, toggle, clickRow, groups, replace, copy, bringToFront };
})();
