// What the Programs tab and its dialogs have in common, besides panel-kit.js and
// describe.js (which the dialogs don't load): the dialog icons, the automatic name for
// the command line, the cards' "More" menu and the window the page runs in.
"use strict";

const Editors = (() => {
  const { el } = Clak;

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
    const button = el("button", { class: "plain icon-button", title: "More", "aria-label": "More", "aria-haspopup": "menu" }, Icons.icon("more"));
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

  return { plural, cliFrom, menu, closeMenu, moreButton, listenHere, fitToContent, validation, segments, message };
})();
