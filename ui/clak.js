// What all the pages use: the system they run on, the app's commands, the events.
"use strict";

const Clak = (() => {
  const ua = navigator.userAgent;
  const mac = /Macintosh|Mac OS X/.test(ua);
  document.documentElement.classList.add(mac ? "mac" : "win");

  const tauri = window.__TAURI__;
  const invoke = (cmd, args) => tauri.core.invoke(cmd, args || {});
  const listen = (event, handler) => tauri.event.listen(event, (e) => handler(e.payload));

  const el = (tag, props, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  };

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /// The runtime a program runs in, when its executable is one (`javaw.exe`,
  /// `python.exe`…): the signature is the runtime's, not the program's.
  const RUNTIMES = [
    [/^javaw?$/, "Java"], [/^pythonw?[\d.]*$|^pyw?$/, "Python"], [/^node$/, "Node.js"], [/^bun$/, "Bun"],
    [/^deno$/, "Deno"], [/^dotnet$/, ".NET"], [/^rubyw?$/, "Ruby"], [/^perl$/, "Perl"], [/^pwsh$|^powershell$/, "PowerShell"],
    [/^[wc]script$/, "Windows Script Host"], [/^osascript$/, "AppleScript"], [/^electron$/, "Electron"],
  ];
  const runtime = (exe) => {
    const name = String(exe || "").split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, "");
    return RUNTIMES.find(([pattern]) => pattern.test(name))?.[1] || null;
  };

  /// The tile of an agent, or of a program without an icon: up to two letters of its name
  /// ("Claude Code" is CC, "Codex" is Co), in a color that is always the same for that name,
  /// so that two agents side by side don't look alike. White reads on all of them.
  const HUES = 7; // .hue-1 … .hue-7 in clak.css
  const initials = (name, size) => {
    const text = String(name || "").trim();
    let sum = 0;
    for (const c of text.toLowerCase()) sum = (sum * 41 + c.codePointAt(0)) % 9973;
    const words = (text.match(/[\p{L}\p{N}]+/gu) || ["?"]).map((word) => [...word]);
    const [first, second] = words.length > 1 ? [words[0][0], words[1][0].toUpperCase()] : [words[0][0], words[0][1] || ""];
    return el("span", { class: `tile initials size-${size} hue-${(sum % HUES) + 1}`, "aria-hidden": "true" },
      first.toUpperCase() + second);
  };

  /// What a command does, as its program declares it or, for a REST API, as its HTTP method
  /// suggests: the mark next to its name, and the sentence. Clak checks neither.
  const EFFECTS = {
    "read-only": { label: "Read-only", tone: "", says: "Marked as read-only: it should change nothing." },
    destructive: { label: "Destructive", tone: " err", says: "Marked as destructive: it can delete or overwrite data." },
  };
  const effectSays = (effect) => EFFECTS[effect]?.says || null;
  const effectMark = (effect) => {
    const e = EFFECTS[effect];
    return e ? el("span", { class: `badge effect${e.tone}`, title: e.says }, e.label) : null;
  };

  /// The real icon of a program or an agent, read from its executable by the app, or of an
  /// MCP server or a REST API (`mcp:<id>`, `api:<id>`, server_icon.rs), or Clak's own (`clak`): a `data:` URL, or null for
  /// one without an icon of its own. Asked once per path and size.
  const SERVER = /^(mcp|api):|^clak$/;
  const icons = new Map();
  const appIcon = (path, size) => {
    if (!path) return Promise.resolve(null);
    const pixels = Math.ceil(size * (window.devicePixelRatio || 1));
    const key = `${pixels}|${path}`;
    const ask = SERVER.test(path)
      ? () => invoke("server_icon", { source: path, size: pixels })
      : () => invoke("app_icon", { path, size: pixels });
    if (!icons.has(key)) icons.set(key, ask().catch(() => null));
    return icons.get(key);
  };

  /// What a tile showed before its icon: put back if the icon goes away.
  const glyphs = new WeakMap();

  const putIcon = (node, path, size) =>
    appIcon(path, size).then((url) => {
      if (!url || node.dataset.icon !== path) return;
      node.classList.add("image");
      // A server's icon is often a full square: rounded like the app icons around it.
      node.classList.toggle("site", SERVER.test(path) && path !== "clak");
      node.replaceChildren(el("img", { src: url, alt: "", width: size, height: size, draggable: "false" }));
    });

  /// Puts the icon of `path` into `node` once it arrives; until then (and without one) the
  /// node keeps what it shows.
  const withIcon = (node, path, size) => {
    if (!path) return node;
    glyphs.set(node, [...node.childNodes]);
    node.dataset.icon = path;
    node.dataset.iconSize = size;
    putIcon(node, path, size);
    return node;
  };

  // Server icons turned on or off in Settings: the tiles on screen ask again.
  listen("server-icons", () => {
    for (const key of [...icons.keys()]) if (SERVER.test(key.split("|")[1])) icons.delete(key);
    for (const node of document.querySelectorAll("[data-icon]")) {
      if (!SERVER.test(node.dataset.icon)) continue;
      node.classList.remove("image", "site");
      node.replaceChildren(...(glyphs.get(node) || []));
      putIcon(node, node.dataset.icon, Number(node.dataset.iconSize));
    }
  });

  /// Motion, as WinUI and AppKit move: what arrives decelerates into place. None when the
  /// system asks for less. Web Animations, not classes: the markup stays the same, and a
  /// redraw (Kit.replace) neither sees a difference nor plays it again.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motion = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(); // clak.css
  const animate = (node, frames, options) =>
    still.matches || !node?.animate ? null : node.animate(frames, { easing: motion("--ease"), fill: "backwards", ...options });

  /// What arrives: it rises into place as it appears.
  const enter = (node, { rise = 8, delay = 0, time = "--arrive" } = {}) =>
    animate(node, [{ opacity: 0, transform: `translateY(${rise}px)` }, { opacity: 1, transform: "none" }], { duration: parseFloat(motion(time)), delay });
  /// A page that takes the place of another, and what an expander held.
  const enterPage = (node) => enter(node, { rise: mac ? 6 : 12 });
  const unfold = (node) => enter(node, { rise: -6, time: "--normal" });

  /// Whether the node, or what holds it, is already arriving: then its content needn't.
  const arriving = (node) => {
    for (let n = node; n; n = n.parentElement) if (n.getAnimations?.().some((a) => a.playState === "running")) return true;
    return false;
  };

  // An expander opened by hand: what it holds drops into place. One opened by a redraw is just there.
  document.addEventListener("click", (e) => {
    const summary = e.target.closest?.("summary");
    const details = summary?.parentElement;
    if (details?.tagName !== "DETAILS") return;
    requestAnimationFrame(() => {
      if (details.open) for (const child of details.children) if (child !== summary) unfold(child);
    });
  });

  overlayScrollbars();

  /// Scroll bars over the content (clak.css hides the native ones): one for every box that
  /// scrolls, the window included, found when it is used, so no page or box has to ask for one.
  /// The bar shows while its box scrolls and, as in WinUI, while the pointer moves over the box;
  /// on the Mac, as in AppKit, only when the pointer comes to the bar's edge. It fades a second
  /// later, unless the pointer is on it. It lives in a layer of its own over the page, so a
  /// redraw of the box does not take it away, and it is cut to what of the box is in view.
  function overlayScrollbars() {
    const root = document.documentElement;
    const BAR = 12, INSET = 2, MIN = 24, LINGER = 1000;
    const AXES = {
      y: { over: "overflowY", size: "clientHeight", full: "scrollHeight", pos: "scrollTop", start: "top", coord: "clientY" },
      x: { over: "overflowX", size: "clientWidth", full: "scrollWidth", pos: "scrollLeft", start: "left", coord: "clientX" },
    };
    const layer = el("div", { class: "scrollbars", "aria-hidden": "true" });
    root.append(layer);
    const bars = new Map();

    // The window scrolls with the overflow of <html>, or of <body> when <html> leaves it visible:
    // then <body> itself does not scroll.
    const bodyIsWindow = () => {
      const html = getComputedStyle(root);
      return html.overflowX === "visible" && html.overflowY === "visible";
    };
    const styleOf = (node) => getComputedStyle(node === root && bodyIsWindow() && document.body ? document.body : node);
    const scrolls = (node, a, style) => {
      const over = style[AXES[a].over];
      const can = over === "auto" || over === "scroll" || (node === root && over === "visible");
      return can && node[AXES[a].full] - node[AXES[a].size] > 1;
    };
    const scroller = (node) => {
      if (node === document.body && bodyIsWindow()) return false;
      const style = styleOf(node);
      return scrolls(node, "y", style) || scrolls(node, "x", style);
    };

    /// The box's inside, without its borders, in the window's coordinates.
    const box = (node) => {
      if (node === root) return { left: 0, top: 0, right: root.clientWidth, bottom: root.clientHeight };
      const r = node.getBoundingClientRect();
      const left = r.left + node.clientLeft, top = r.top + node.clientTop;
      return { left, top, right: left + node.clientWidth, bottom: top + node.clientHeight };
    };
    const cut = (a, b) => ({
      left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
    });

    /// What of the box is in view: the boxes around it that clip it cut it, up to the first one
    /// fixed to the window.
    const inView = (node) => {
      let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      if (node === root) return view;
      view = cut(view, box(node));
      if (getComputedStyle(node).position === "fixed") return view;
      const skipBody = bodyIsWindow();
      for (let n = node.parentElement; n && n !== root; n = n.parentElement) {
        if (n === document.body && skipBody) continue;
        const style = getComputedStyle(n);
        if (style.overflowX !== "visible" || style.overflowY !== "visible") view = cut(view, box(n));
        if (style.position === "fixed") break;
      }
      return view;
    };

    /// The bars of a box, made the first time it shows them.
    const barsOf = (node) => {
      if (bars.has(node)) return bars.get(node);
      const s = { node, shown: false, hover: false, drag: null, timer: 0 };
      for (const a of ["y", "x"]) {
        const thumb = el("div", { class: "thumb" });
        const bar = el("div", { class: `scrollbar ${a}` }, thumb);
        s[a] = { bar, thumb, track: 0, length: 0 };
        bar.addEventListener("pointerenter", () => { s.hover = true; });
        bar.addEventListener("pointerleave", () => { s.hover = false; linger(s); });
        // The bar is not inside the box: the wheel over it scrolls the box all the same.
        bar.addEventListener("wheel", (e) => {
          e.preventDefault();
          const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientHeight : 1;
          node.scrollBy(e.deltaX * unit, e.deltaY * unit);
        }, { passive: false });
        bar.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const ax = AXES[a], at = e[ax.coord];
          const t = thumb.getBoundingClientRect();
          const [from, to] = a === "y" ? [t.top, t.bottom] : [t.left, t.right];
          if (at < from || at > to) {
            // On the track, out of the thumb: a page toward the pointer, as the system's bars do.
            const page = node[ax.size] * 0.9 * (at < from ? -1 : 1);
            node.scrollBy({ [ax.start]: page, behavior: still.matches ? "auto" : "smooth" });
            return;
          }
          bar.setPointerCapture(e.pointerId);
          const g = s[a];
          s.drag = { a, at, from: node[ax.pos], ratio: (node[ax.full] - node[ax.size]) / Math.max(1, g.track - g.length) };
          bar.classList.add("dragging");
        });
        bar.addEventListener("pointermove", (e) => {
          if (s.drag?.a !== a) return;
          node[AXES[a].pos] = s.drag.from + (e[AXES[a].coord] - s.drag.at) * s.drag.ratio;
        });
        const drop = () => {
          if (s.drag?.a !== a) return;
          s.drag = null;
          bar.classList.remove("dragging");
          linger(s);
        };
        bar.addEventListener("pointerup", drop);
        bar.addEventListener("pointercancel", drop);
        bar.addEventListener("lostpointercapture", drop);
        layer.append(bar);
      }
      bars.set(node, s);
      return s;
    };

    const setShown = (s, shown) => {
      s.shown = shown;
      s.y.bar.classList.toggle("shown", shown);
      s.x.bar.classList.toggle("shown", shown);
    };
    const linger = (s) => {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => (s.hover || s.drag ? linger(s) : setShown(s, false)), LINGER);
    };
    const show = (node) => {
      const s = barsOf(node);
      setShown(s, true);
      linger(s);
      run();
    };

    /// The bar on the box's far edge, short of the other bar's corner, and its thumb.
    const place = (node, s) => {
      const style = styleOf(node);
      const b = box(node), view = inView(node);
      const on = { y: scrolls(node, "y", style), x: scrolls(node, "x", style) };
      for (const a of ["y", "x"]) {
        const g = s[a], ax = AXES[a], other = a === "y" ? "x" : "y";
        const track = (a === "y" ? b.bottom - b.top : b.right - b.left) - 2 * INSET - (on[other] ? BAR : 0);
        const t = a === "y"
          ? { left: b.right - BAR, top: b.top + INSET, right: b.right, bottom: b.top + INSET + track }
          : { left: b.left + INSET, top: b.bottom - BAR, right: b.left + INSET + track, bottom: b.bottom };
        const seen = cut(t, view);
        if (!on[a] || track < MIN || seen.right <= seen.left || seen.bottom <= seen.top) {
          g.bar.style.display = "none";
          continue;
        }
        const size = node[ax.size], full = node[ax.full];
        g.track = track;
        g.length = Math.max(MIN, (track * size) / full);
        const offset = (track - g.length) * Math.min(1, Math.abs(node[ax.pos]) / (full - size));
        Object.assign(g.bar.style, {
          display: "", left: `${seen.left}px`, top: `${seen.top}px`,
          width: `${seen.right - seen.left}px`, height: `${seen.bottom - seen.top}px`,
        });
        Object.assign(g.thumb.style, a === "y"
          ? { right: `${INSET - (t.right - seen.right)}px`, top: `${t.top + offset - seen.top}px`, height: `${g.length}px` }
          : { bottom: `${INSET - (t.bottom - seen.bottom)}px`, left: `${t.left + offset - seen.left}px`, width: `${g.length}px` });
      }
    };

    // Every frame while a bar shows: its box may move, grow or scroll inside another one.
    let frame = 0;
    const run = () => { frame ||= requestAnimationFrame(tick); };
    const tick = () => {
      frame = 0;
      let live = false;
      for (const [node, s] of bars) {
        if (!node.isConnected) {
          clearTimeout(s.timer);
          s.y.bar.remove();
          s.x.bar.remove();
          bars.delete(node);
        } else if (s.shown) {
          live = true;
          place(node, s);
        }
      }
      if (live) run();
    };

    document.addEventListener("scroll", (e) => {
      const node = e.target === document ? root : e.target;
      if (node instanceof Element) show(node);
    }, { capture: true, passive: true });

    // The pointer over a box that scrolls (on the Mac: at the edge where its bar goes), and
    // over the boxes around it that scroll too. Looked for once a frame.
    let pointer = null;
    const near = (node, x, y) => {
      const b = box(node), on = scrolls(node, "y", styleOf(node));
      return on ? x >= b.right - BAR && x <= b.right : y >= b.bottom - BAR && y <= b.bottom;
    };
    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const pending = pointer;
      pointer = e;
      if (pending) return;
      requestAnimationFrame(() => {
        const { target, clientX: x, clientY: y } = pointer;
        pointer = null;
        if (!(target instanceof Element) || layer.contains(target)) return;
        for (let n = target; n; n = n === root ? null : n.parentElement || root) {
          if (scroller(n) && (!mac || near(n, x, y))) show(n);
        }
      });
    }, { passive: true });
  }

  return { mac, invoke, listen, el, plural, runtime, effectMark, effectSays, initials, appIcon, withIcon, animate, enter, enterPage, unfold, arriving };
})();
