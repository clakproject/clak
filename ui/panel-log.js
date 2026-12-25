// The Log tab: the hub's log, oldest rows at the top and anchored at the bottom like
// a terminal. Filtering doesn't touch the rows; the noes and the errors stand out at once.
// The row of a call opens it, as long as the hub still has it.
// On Windows rows are selected (click, Ctrl, Shift) and Ctrl+C copies them with the time; on the Mac
// the text is selected as in an AppKit list.
"use strict";

(() => {
  const el = Clak.el;
  const MAX = 500;
  let rows = []; // { time, text, agent, program, grant, call_id, open, node }; `open` a call's button
  let list, empty, filter;
  const pickers = {}; // the filters by agent and by program: a select each
  let anchor = -1;

  const matches = (row) => {
    const f = filter.value.trim().toLowerCase();
    return (!f || row.text.toLowerCase().includes(f))
      && Object.entries(pickers).every(([field, select]) => !select.value || row[field] === select.value);
  };

  const atBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight < 24;

  /// The names in the log, to choose one. The one chosen stays, even once its rows are gone.
  const offer = (field, every) => {
    const select = pickers[field];
    const chosen = select.value;
    const names = [...new Set([...rows.map((r) => r[field]), chosen].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    select.classList.toggle("hidden", !names.length);
    if (names.length + 1 === select.options.length && names.every((name, i) => select.options[i + 1].value === name)) return;
    select.replaceChildren(el("option", { value: "" }, every), ...names.map((name) => el("option", { value: name }, name)));
    select.value = chosen;
  };

  /// A call can be opened while its permission lasts, and only in the app that runs the hub.
  const openable = () => {
    const local = Panel.ctx().mode === "local";
    const grants = new Set((Panel.state().grants || []).map((g) => g.id));
    for (const row of rows) row.open?.classList.toggle("hidden", !local || !grants.has(row.grant));
  };

  const refresh = () => {
    offer("agent", "All agents");
    offer("program", "All programs");
    let visible = 0;
    for (const row of rows) {
      const show = matches(row);
      row.node.classList.toggle("hidden", !show);
      if (show) visible++;
    }
    empty.textContent = rows.length === 0 ? "No activity yet" : "No events match this filter";
    empty.classList.toggle("hidden", visible > 0);
  };

  const shown = () => rows.filter((r) => !r.node.classList.contains("hidden"));

  /// Click: one row; Ctrl: one more; Shift: from the previous one to this one.
  const pick = (row, e) => {
    if (Clak.mac) return;
    const visible = shown();
    const at = visible.indexOf(row);
    if (e.shiftKey && anchor >= 0) {
      const [a, b] = [Math.min(anchor, at), Math.max(anchor, at)];
      if (!e.ctrlKey) for (const r of rows) r.node.classList.remove("selected");
      visible.slice(a, b + 1).forEach((r) => r.node.classList.add("selected"));
    } else if (e.ctrlKey) {
      row.node.classList.toggle("selected");
      anchor = at;
    } else {
      for (const r of rows) r.node.classList.toggle("selected", r === row);
      anchor = at;
    }
  };

  const append = (items) => {
    const follow = atBottom();
    for (const item of items) {
      const row = { time: Describe.clock(item.ts), text: item.text, agent: item.agent, program: item.program, grant: item.grant_id, call_id: item.call_id };
      if (item.call_id) row.open = Kit.iconButton("chevron", "Open this call", (e) => {
        e.stopPropagation();
        Panel.show(`status:call:${item.grant_id}:${item.call_id}`);
      });
      row.node = el("div", { class: `log-row ${item.kind}`, role: "listitem" },
        el("span", { class: "time mono" }, row.time), el("span", { class: `dot ${item.kind}` }), el("span", { class: "text" }, row.text), row.open);
      row.node.addEventListener("click", (e) => pick(row, e));
      row.node.classList.toggle("hidden", !matches(row));
      rows.push(row);
      list.append(row.node);
    }
    while (rows.length > MAX) rows.splice(Describe.logToDrop(rows), 1)[0].node.remove();
    openable();
    refresh();
    if (follow) list.scrollTop = list.scrollHeight;
  };

  const clear = () => {
    rows = [];
    anchor = -1;
    list.replaceChildren();
    for (const select of Object.values(pickers)) select.value = "";
    refresh();
  };

  Panel.tab({
    id: "log",
    title: "Log",
    icon: "log",
    order: 60,
    mount(page) {
      page.classList.add("fill");
      filter = el("input", { type: "search", placeholder: "Filter events", "aria-label": "Filter events", spellcheck: "false",
        title: "Connections, permissions, revocations. Command contents are never logged." });
      filter.addEventListener("input", refresh);
      for (const [field, label] of [["agent", "Agent"], ["program", "Program"]]) {
        pickers[field] = el("select", { class: "hidden", "aria-label": label }, el("option", { value: "" }));
        pickers[field].addEventListener("change", refresh);
      }
      const box = el("label", { class: "search" }, Icons.icon("search"), filter);
      list = el("div", { class: "log-list" + (Clak.mac ? " selectable" : ""), role: "list", "aria-label": "Log", tabindex: "0" });
      empty = el("div", { class: "log-empty", role: "status" }, "No activity yet");
      // Ctrl+C copies the selected rows, with the time, as they read.
      list.addEventListener("keydown", (e) => {
        if (Clak.mac || !(e.ctrlKey && e.key.toLowerCase() === "c")) return;
        const picked = rows.filter((r) => r.node.classList.contains("selected"));
        if (!picked.length) return;
        Kit.copy(picked.map((r) => `${r.time}  ${r.text}`).join("\r\n"));
        e.preventDefault();
      });
      page.append(Kit.title("Log", ...Object.values(pickers), box, Kit.iconButton("trash", "Clear all events in this panel", clear)),
        el("div", { class: "card log" }, list, empty));
    },
    render: openable,
    shown() {
      list.scrollTop = list.scrollHeight;
    },
    log(items, initial) {
      append(items);
      if (initial) list.scrollTop = list.scrollHeight;
    },
  });
})();
