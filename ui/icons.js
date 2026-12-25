// The icons of every window, drawn on 16 px as the Fluent glyphs and SF symbols they stand for,
// and Clak's mark. The scripts say which one: its size and color are the style sheets'
// (`--icon`, clak.css).
"use strict";

const Icons = (() => {
  // Clak's mark (icons/icon.svg).
  const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><line x1="16" y1="2.5" x2="16" y2="7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="2.6" r="2.2" fill="currentColor"/><rect x="2" y="6" width="28" height="25" rx="7" fill="currentColor"/><polyline points="8.5,13 13.5,18 8.5,23" fill="none" class="on" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="16.5" y1="23.5" x2="23.5" y2="23.5" class="on" stroke-width="3.2" stroke-linecap="round"/></svg>';

  const filled = (shape, mark) => `${shape}<path class="on" d="${mark}" stroke-width="1.6"/>`;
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
    more: '<circle cx="3.5" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.5" cy="8" r=".9" fill="currentColor"/>',
    test: '<path d="M6 2.5v4L2.8 12.3a.8.8 0 0 0 .7 1.2h9a.8.8 0 0 0 .7-1.2L10 6.5v-4M5 2.5h6M4.5 9.5h7"/>',
    link: '<path d="M7 9a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5l-.7.7M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5l.7-.7"/>',
  };

  /// The SVG is ours: nothing that comes from the hub.
  const drawn = (cls, svg) => {
    const node = Clak.el("span", { class: cls, "aria-hidden": "true" });
    node.innerHTML = svg;
    return node;
  };

  /// An icon, as an element.
  const icon = (name, cls) =>
    drawn("glyph" + (cls ? " " + cls : ""),
      `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || PATHS.program}</svg>`);

  const logo = () => drawn("logo", LOGO);

  return { icon, logo };
})();
