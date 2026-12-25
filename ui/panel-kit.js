// Shared controls, icons and status labels for the panel and tray.
"use strict";

const Kit = (() => {
  const el = Clak.el;

  // The app icon (icons/icon.svg), for "About".
  const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><line x1="16" y1="2.5" x2="16" y2="7" stroke="#2F5BEA" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="2.6" r="2.2" fill="#2F5BEA"/><rect x="2" y="6" width="28" height="25" rx="7" fill="#2F5BEA"/><polyline points="8.5,13 13.5,18 8.5,23" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="16.5" y1="23.5" x2="23.5" y2="23.5" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>';

  const logo = () => {
    const node = el("span", { class: "logo" });
    node.innerHTML = LOGO;
    return node;
  };

  const filled = (shape, mark) => `${shape}<path d="${mark}" stroke="#fff" stroke-width="1.6"/>`;
  const PATHS = {
    status: '<circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/><path d="M5.2 5.2a4 4 0 0 0 0 5.6M10.8 5.2a4 4 0 0 1 0 5.6M3.1 3.1a7 7 0 0 0 0 9.8M12.9 3.1a7 7 0 0 1 0 9.8"/>',
    agents: '<path d="M7 1.5l1.3 3.7L12 6.5 8.3 7.8 7 11.5 5.7 7.8 2 6.5l3.7-1.3zM12.5 10l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor" stroke="none"/>',
    apps: '<rect x="2" y="2" width="12" height="12" rx="3"/><path d="M5.2 8.2l2 2 3.8-4"/>',
    log: '<rect x="2.5" y="1.5" width="11" height="13" rx="2"/><path d="M5 5h6M5 8h6M5 11h4"/>',
    settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
    program: '<rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M1.5 5.5h13"/>',
    mcp: '<rect x="2" y="2.5" width="12" height="4.5" rx="1.2"/><rect x="2" y="9" width="12" height="4.5" rx="1.2"/><path d="M4.5 4.75h.5M4.5 11.25h.5"/>',
    api: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12"/>',
    terminal: '<rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M4.5 6l2 2-2 2M8 10.5h3.5"/>',
    people: '<circle cx="6" cy="5.5" r="2.3"/><path d="M1.8 13.5c.5-2.5 2.2-3.8 4.2-3.8s3.7 1.3 4.2 3.8"/><circle cx="11.5" cy="6" r="1.8"/><path d="M11.8 9.6c1.5.2 2.4 1.4 2.7 3"/>',
    folder: '<path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h3L7.5 4H13a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/>',
    chevron: '<path d="M6 3l5 5-5 5"/>',
    back: '<path d="M10 3L5 8l5 5"/>',
    copy: '<rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/>',
    skill: '<path d="M2 3c2-1 4-1 6 .5 2-1.5 4-1.5 6-.5v10c-2-1-4-1-6 .5-2-1.5-4-1.5-6-.5zM8 3.5v10"/>',
    client: '<path d="M5.5 1.5v3M10.5 1.5v3M3.5 4.5h9V7a4.5 4.5 0 0 1-9 0zM8 11.5v3"/>',
    file: '<path d="M4 1.5h5l3.5 3.5v9.5H4zM9 1.5V5h3.5"/>',
    refresh: '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.3 10.3L14 14"/>',
    trash: '<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/>',
    power: '<path d="M8 1.5v6M4.5 3.8a5.5 5.5 0 1 0 7 0"/>',
    bell: '<path d="M4 11V7a4 4 0 0 1 8 0v4l1.5 1.5h-11zM6.5 14a1.5 1.5 0 0 0 3 0"/>',
    speaker: '<path d="M2 6h2.5L8 3v10l-3.5-3H2z"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9"/>',
    options: '<path d="M2 4h7M12 4h2M2 12h2M7 12h7"/><circle cx="10.5" cy="4" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/>',
    calls: '<path d="M2 5.5h11M10 2.5l3 3-3 3M14 10.5H3M6 7.5l-3 3 3 3"/>',
    shield: '<path d="M8 1.5l5.5 2v4c0 3.5-2.4 6-5.5 7-3.1-1-5.5-3.5-5.5-7v-4z"/><path d="M5.5 8l1.8 1.8 3.5-3.5"/>',
    show: '<path d="M1.5 8S3.9 3.5 8 3.5 14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
    ok: filled('<circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none"/>', "M5 8.2l2 2 4-4"),
    warn: filled('<path d="M8 1.5l6.8 12H1.2z" fill="currentColor" stroke="none"/>', "M8 6v3.5M8 11.3v.4"),
    err: filled('<circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none"/>', "M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6"),
    info: filled('<circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none"/>', "M8 7.3v4M8 4.6v.4"),
    minus: filled('<circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none"/>', "M5 8h6"),
    off: '<circle cx="8" cy="8" r="6" stroke-dasharray="2.2 2"/>',
    plus: '<path d="M8 2.5v11M2.5 8h11"/>',
    play: '<path d="M5 3.3v9.4L12.5 8z"/>',
    edit: '<path d="M10.5 2.5l3 3L6 13H3v-3z M9 4l3 3"/>',
    deny: '<circle cx="8" cy="8" r="6"/><path d="M3.8 3.8l8.4 8.4"/>',
    ask: '<circle cx="8" cy="8" r="6"/><path d="M6.2 6.3a1.9 1.9 0 1 1 2.8 1.7c-.6.3-1 .7-1 1.4M8 11.5v.1"/>',
    approve: '<circle cx="8" cy="8" r="6"/><path d="M5.2 8.2l2 2 3.7-4"/>',
    sync: '<path d="M13.2 6.5A5.5 5.5 0 0 0 3.3 5.2M2.8 9.5a5.5 5.5 0 0 0 9.9 1.3M3 2.5v2.8h2.8M13 13.5v-2.8h-2.8"/>',
    history: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    lock: '<rect x="3" y="7" width="10" height="7.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
    upload: '<path d="M8 10.5V2.5M4.8 5.7L8 2.5l3.2 3.2M2.5 10.5v3h11v-3"/>',
    restore: '<path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7M2.8 2.5v3.2H6"/>',
  };

  const svg = (name) =>
    `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.program}</svg>`;

  /// An icon, as an element.
  const icon = (name, cls) => {
    const node = el("span", { class: "glyph" + (cls ? " " + cls : ""), "aria-hidden": "true" });
    node.innerHTML = svg(name);
    return node;
  };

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

  return { icon, logo, tile, agentTile, programTile, programName, title, crumbs, setting, section, empty, offline, badge, tag, bar, meter, iconButton, link, toggle, clickRow, groups, replace, copy, bringToFront };
})();
