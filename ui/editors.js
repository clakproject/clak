// What the Programs tab and its dialogs have in common, besides panel-kit.js and
// describe.js (which the dialogs don't load): the dialog icons, the automatic name for
// the command line, the cards' "More" menu and the window the page runs in.
"use strict";

const Editors = (() => {
  const { el } = Clak;

  // The icons, drawn on 16 px like the Fluent glyphs and SF symbols they replace.
  const paths = {
    api: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    more: '<circle cx="3.5" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.5" cy="8" r=".9" fill="currentColor"/>',
    edit: '<path d="M10.5 2.5 13.5 5.5 5.5 13.5H2.5V10.5z"/>',
    trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>',
    folder: '<path d="M2 4.5V12.5H14V6H8L6.5 4.5z"/>',
    test: '<path d="M6 2.5v4L2.8 12.3a.8.8 0 0 0 .7 1.2h9a.8.8 0 0 0 .7-1.2L10 6.5v-4M5 2.5h6M4.5 9.5h7"/>',
    link: '<path d="M7 9a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-.7.7M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5l.7-.7"/>',
  };

  const icon = (name, size = 16) =>
    `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ""}</svg>`;

  /// An element with an icon inside (the SVG is ours: nothing that comes from the hub).
  const glyph = (name, cls, size) => {
    const node = el("span", { class: "ed-glyph" + (cls ? " " + cls : "") });
    node.innerHTML = icon(name, size);
    return node;
  };

  // --- the sentences -------------------------------------------------------

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const RESERVED = ["list", "status", "help", "version", "settings"];

  /// The automatic name for the command line (CliNames.From): "Notion (work)" → "notion-work".
  const cliFrom = (name) => {
    let slug = String(name || "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (slug.length > 24) slug = slug.slice(0, 24).replace(/-+$/, "");
    if (slug.length === 0 || RESERVED.includes(slug)) slug = `app-${slug}`.replace(/-+$/, "");
    return slug;
  };

  // --- the buttons ----------------------------------------------------------

  /// The icon in front of a button's text ("＋ Add…").
  const buttonIcon = (name) => {
    const node = glyph(name, "glyph");
    node.classList.add("ed-button-glyph");
    return node;
  };

  // --- the "More" menu -------------------------------------------------------

  let openMenu = null;
  const closeMenu = () => {
    if (!openMenu) return;
    openMenu.remove();
    openMenu = null;
  };
  document.addEventListener("mousedown", (e) => {
    if (openMenu && !openMenu.contains(e.target)) closeMenu();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });
  window.addEventListener("blur", closeMenu);
  window.addEventListener("resize", closeMenu);

  /// The menu below a button: [{ label, run, danger, help }] or "-" for a separator.
  const menu = (anchor, items) => {
    closeMenu();
    const node = el("div", { class: "ed-menu", role: "menu" });
    for (const item of items) {
      if (item === "-") {
        node.append(el("div", { class: "ed-sep", role: "separator" }));
        continue;
      }
      node.append(el("button", {
        class: "ed-item" + (item.danger ? " danger" : ""),
        role: "menuitem",
        title: item.help,
        onclick: () => {
          closeMenu();
          item.run();
        },
      }, item.label));
    }
    document.body.append(node);
    const box = anchor.getBoundingClientRect();
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8));
    const below = box.bottom + 4 + height <= innerHeight - 8;
    node.style.left = `${left}px`;
    node.style.top = `${below ? box.bottom + 4 : Math.max(8, box.top - height - 4)}px`;
    openMenu = node;
    node.querySelector("button")?.focus();
    node.addEventListener("keydown", (e) => {
      const buttons = [...node.querySelectorAll("button")];
      const at = buttons.indexOf(document.activeElement);
      if (e.key === "ArrowDown") buttons[(at + 1) % buttons.length].focus();
      else if (e.key === "ArrowUp") buttons[(at - 1 + buttons.length) % buttons.length].focus();
      else return;
      e.preventDefault();
    });
  };

  /// A card's "More" button; the items are requested on click, with the data of that moment.
  const moreButton = (items) => {
    const button = el("button", { class: "icon-button", title: "More", "aria-label": "More", "aria-haspopup": "menu" }, glyph("more", "glyph"));
    button.addEventListener("click", () => menu(button, items()));
    return button;
  };

  // --- the page's window ----------------------------------------------------

  /// The events sent to this window only.
  const listenHere = (event, handler) =>
    window.__TAURI__.webviewWindow.getCurrentWebviewWindow().listen(event, (e) => handler(e.payload));

  /// The window takes the height of the content, and appears.
  const fitToContent = () => {
    const fit = () => Clak.invoke("editor_fit", { height: Math.ceil(document.body.scrollHeight) });
    new ResizeObserver(fit).observe(document.body);
    fit();
  };

  const validation = (problem) => {
    const hint = document.getElementById("validation");
    if (hint.textContent !== (problem || "")) hint.textContent = problem || "";
  };

  // A single tab stop per group. Arrow keys move the selection and keep focus in the group.
  // Returns what selects a button from outside, without a change.
  const segments = (group, selected, change) => {
    const buttons = [...group.querySelectorAll('[role="radio"]')];
    const select = (current) => {
      for (const button of buttons) {
        button.classList.toggle("on", button === current);
        button.setAttribute("aria-checked", String(button === current));
        button.tabIndex = button === current ? 0 : -1;
      }
    };
    select(selected);
    for (const button of buttons) {
      button.addEventListener("click", () => {
        if (button.tabIndex === 0) return;
        select(button);
        change(button.id);
      });
    }
    group.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = buttons[(buttons.indexOf(e.target) + step + buttons.length) % buttons.length];
      next.click();
      next.focus();
    });
    return select;
  };

  /// An invoke error as text (empty: nothing to say).
  const message = (error) => (typeof error === "string" ? error : error?.message || String(error || ""));

  return { icon, glyph, plural, cliFrom, buttonIcon, menu, closeMenu, moreButton, listenHere, fitToContent, validation, segments, message };
})();
