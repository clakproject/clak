// The scroll bars. Imperative by nature: they follow the size and the place of whatever box
// scrolls, frame by frame. Their look is in clak.css.
import { mac } from "./platform.ts";
import { reducedMotion } from "./motion.ts";

type Axis = "y" | "x";
const BOTH: Axis[] = ["y", "x"];

/// What each axis calls the same thing.
interface AxisNames {
  over: "overflowY" | "overflowX";
  size: "clientHeight" | "clientWidth";
  full: "scrollHeight" | "scrollWidth";
  pos: "scrollTop" | "scrollLeft";
  start: "top" | "left";
  coord: "clientY" | "clientX";
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Bar {
  bar: HTMLElement;
  thumb: HTMLElement;
  track: number;
  length: number;
}

/// The two bars of a box.
interface Bars extends Record<Axis, Bar> {
  shown: boolean;
  hover: boolean;
  drag: { a: Axis; at: number; from: number; ratio: number } | null;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const box = (name: string): HTMLElement => {
  const node = document.createElement("div");
  node.className = name;
  return node;
};

const barOf = (a: Axis): Bar => {
  const bar = box(`scrollbar ${a}`), thumb = box("thumb");
  bar.append(thumb);
  return { bar, thumb, track: 0, length: 0 };
};

/// Scroll bars over the content (clak.css hides the native ones): one for every box that
/// scrolls, the window included, found when it is used, so no page or box has to ask for one.
/// The bar shows while its box scrolls and, as in WinUI, while the pointer moves over the box;
/// on the Mac, as in AppKit, only when the pointer comes to the bar's edge. It fades a second
/// later, unless the pointer is on it. It lives in a layer of its own over the page, so a
/// redraw of the box does not take it away, and it is cut to what of the box is in view.
export function overlayScrollbars(): void {
  const root = document.documentElement;
  const BAR = 12, INSET = 2, MIN = 24, LINGER = 1000;
  const AXES: Record<Axis, AxisNames> = {
    y: { over: "overflowY", size: "clientHeight", full: "scrollHeight", pos: "scrollTop", start: "top", coord: "clientY" },
    x: { over: "overflowX", size: "clientWidth", full: "scrollWidth", pos: "scrollLeft", start: "left", coord: "clientX" },
  };
  const layer = box("scrollbars");
  layer.setAttribute("aria-hidden", "true");
  root.append(layer);
  const bars = new Map<Element, Bars>();

  // The window scrolls with the overflow of <html>, or of <body> when <html> leaves it visible:
  // then <body> itself does not scroll.
  const bodyIsWindow = () => {
    const html = getComputedStyle(root);
    return html.overflowX === "visible" && html.overflowY === "visible";
  };
  const styleOf = (node: Element) => getComputedStyle(node === root && bodyIsWindow() && document.body ? document.body : node);
  const scrolls = (node: Element, a: Axis, style: CSSStyleDeclaration) => {
    const over = style[AXES[a].over];
    const can = over === "auto" || over === "scroll" || (node === root && over === "visible");
    return can && node[AXES[a].full] - node[AXES[a].size] > 1;
  };
  const scroller = (node: Element) => {
    if (node === document.body && bodyIsWindow()) return false;
    const style = styleOf(node);
    return scrolls(node, "y", style) || scrolls(node, "x", style);
  };

  /// The box's inside, without its borders, in the window's coordinates.
  const inside = (node: Element): Rect => {
    if (node === root) return { left: 0, top: 0, right: root.clientWidth, bottom: root.clientHeight };
    const r = node.getBoundingClientRect();
    const left = r.left + node.clientLeft, top = r.top + node.clientTop;
    return { left, top, right: left + node.clientWidth, bottom: top + node.clientHeight };
  };
  const cut = (a: Rect, b: Rect): Rect => ({
    left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
  });

  /// What of the box is in view: the boxes around it that clip it cut it, up to the first one
  /// fixed to the window.
  const inView = (node: Element): Rect => {
    let view: Rect = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    if (node === root) return view;
    view = cut(view, inside(node));
    if (getComputedStyle(node).position === "fixed") return view;
    const skipBody = bodyIsWindow();
    for (let n = node.parentElement; n && n !== root; n = n.parentElement) {
      if (n === document.body && skipBody) continue;
      const style = getComputedStyle(n);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") view = cut(view, inside(n));
      if (style.position === "fixed") break;
    }
    return view;
  };

  /// The bars of a box, made the first time it shows them.
  const barsOf = (node: Element): Bars => {
    const known = bars.get(node);
    if (known) return known;
    const s: Bars = { shown: false, hover: false, drag: null, timer: undefined, y: barOf("y"), x: barOf("x") };
    for (const a of BOTH) {
      const { bar, thumb } = s[a];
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
          node.scrollBy({ [ax.start]: page, behavior: reducedMotion() ? "auto" : "smooth" });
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

  const setShown = (s: Bars, shown: boolean) => {
    s.shown = shown;
    s.y.bar.classList.toggle("shown", shown);
    s.x.bar.classList.toggle("shown", shown);
  };
  const linger = (s: Bars): void => {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => (s.hover || s.drag ? linger(s) : setShown(s, false)), LINGER);
  };
  const show = (node: Element) => {
    const s = barsOf(node);
    setShown(s, true);
    linger(s);
    run();
  };

  /// The bar on the box's far edge, short of the other bar's corner, and its thumb.
  const place = (node: Element, s: Bars) => {
    const style = styleOf(node);
    const b = inside(node), view = inView(node);
    const on = { y: scrolls(node, "y", style), x: scrolls(node, "x", style) };
    for (const a of BOTH) {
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
  let pointer: PointerEvent | null = null;
  const near = (node: Element, x: number, y: number) => {
    const b = inside(node), on = scrolls(node, "y", styleOf(node));
    return on ? x >= b.right - BAR && x <= b.right : y >= b.bottom - BAR && y <= b.bottom;
  };
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const pending = pointer;
    pointer = e;
    if (pending) return;
    requestAnimationFrame(() => {
      const { target, clientX: x, clientY: y } = pointer!;
      pointer = null;
      if (!(target instanceof Element) || layer.contains(target)) return;
      for (let n: Element | null = target; n; n = n === root ? null : n.parentElement || root) {
        if (scroller(n) && (!mac || near(n, x, y))) show(n);
      }
    });
  }, { passive: true });
}
