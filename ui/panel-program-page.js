// The page of one connected program, inside the Programs tab: where it comes from and its
// commands, what the user decided about them, and one command in detail, where the user can also
// try it: run it as themselves, with the hub in the app (see program_try).
// Descriptions and parameters are asked of the hub only here (`describe`, `commands`): the
// snapshot, which arrives on every change, only has the names.
"use strict";

const ProgramPage = (() => {
  const el = Clak.el;
  const D = Describe;

  let node = null;
  let leave = null; // back to the list
  let state = Panel.state();
  let ctx = Panel.ctx();
  /// { page: "program", id }, { page: "command", id, name }, { page: "commands", key }; null
  /// while the tab shows its list.
  let view = null;
  let tools = null; // the last `tools` reply, read
  let asked = null; // the commands they were asked for
  let commands = null; // the last `commands` reply: a program's commands as Clak keeps them
  let commandsSeen = null; // that program's counts when it was asked for, to ask again on a change

  const go = (next) => {
    // Between a program and one of its commands, what the hub answered still holds.
    if (!next.id || view?.id !== next.id) tools = asked = commands = commandsSeen = null;
    view = next;
    Clak.enter(node, { rise: Clak.mac ? 6 : 12 });
    draw();
    node.parentNode.scrollTop = 0;
  };

  // --- a program -------------------------------------------------------------------

  /// The commands are asked of the hub when the view opens, and again if they change.
  const askTools = (r) => {
    const names = (r.tools || []).join(",");
    if (asked === names) return;
    asked = names;
    Panel.send({ type: "describe", resource_id: r.id });
  };

  /// The name agents call one opening by, when the user is giving it a suffix: { id, value,
  /// error }. What is typed is kept as an attribute too, so a redraw leaves the field alone.
  let naming = null;

  const startNaming = (r) => {
    naming = { id: r.id, value: r.suffix || "", error: null };
    draw();
    const field = node.querySelector(".naming input");
    field?.focus();
    field?.select();
  };

  const saveNaming = async () => {
    try {
      await Clak.invoke("program_suffix", { resourceId: naming.id, suffix: naming.value });
      naming = null;
    } catch (e) {
      naming.error = String(e);
    }
    draw();
  };

  /// «clak notes-» and the suffix: to tell this opening apart when talking to an agent.
  const nameEditor = (r) => {
    const field = el("input", { type: "text", class: "mono", value: naming.value, "aria-label": "Suffix", placeholder: "test", maxlength: "24", spellcheck: "false" });
    field.addEventListener("input", () => { naming.value = field.value; field.setAttribute("value", field.value); });
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveNaming();
      if (e.key === "Escape") { naming = null; draw(); }
    });
    return el("div", { class: "naming" },
      el("div", { class: "command-line" }, el("span", { class: "mono quiet" }, `clak ${r.base}-`), field,
        el("button", { onclick: () => { naming = null; draw(); } }, "Cancel"),
        el("button", { class: "accent", onclick: saveNaming }, "Save")),
      el("div", { class: "quiet hint" }, "To tell this one apart when you talk to an agent. Empty: automatic. It lasts while the program stays connected."),
      naming.error ? Kit.notice("err", naming.error) : null);
  };

  const program = (now) => {
    const r = D.resourceOf(state, view.id);
    if (naming && naming.id !== r?.id) naming = null;
    const renamable = r && ctx.mode === "local" && r.origin?.kind !== "hub" && r.base;
    if (!r) return [...Kit.crumbs([["Programs", leave]], view.title || "Program"), el("div", { class: "quiet" }, "Disconnected")];
    askTools(r);
    view.title = D.resourceTitle(r);
    const list = tools?.resourceId === r.id ? tools.tools : null;
    if (keptOf(r)) askCommands(r.cache);
    const decided = new Map(commands?.key === r.cache ? (commands.commands || []).map((c) => [c.name, c]) : []);
    return [
      ...Kit.crumbs([["Programs", leave]], view.title),
      el("div", { class: "card hero" }, Kit.programTile(state, r, 48),
        el("div", { class: "lines" }, el("div", { class: "selectable" }, D.origin(r.origin, r.resource?.publisher)),
          el("div", { class: "tags" }, Kit.tag(`clak ${r.name}`, { mono: true }),
            renamable && !naming ? Kit.iconButton("edit", "Name it for the agents: a suffix of your own instead of -2", () => startNaming(r)) : null,
            Kit.tag(D.plural((r.tools || []).length, "command", "commands")),
            Kit.tag(`connected ${D.ago(r.since, now)}`)),
          naming ? nameEditor(r) : null,
          el("div", { class: "users" }, Icons.icon("people"), el("span", null, D.users(state, r.id)))),
        D.showable(r) ? el("button", { title: "Brings its window to the front", onclick: (e) => Kit.bringToFront(e.currentTarget, r.id) }, "Show") : null),
      r.status ? Kit.notice("warn", r.status) : null,
      Kit.section("Commands", { count: list?.length || undefined, right: approvals(r) }),
      list === null ? el("div", { class: "quiet" }, "Loading…") : list.length === 0 ? el("div", { class: "quiet" }, "No commands") : null,
      list ? Commands.effectNote(list) : null,
      list?.length
        ? el("div", { class: "card group commands" }, list.map((t) =>
          Kit.clickRow(el("span", { class: "row-body" }, el("span", { class: "mono cmd" }, t.name), el("span", { class: "quiet ellipsis" }, t.summary), Clak.effectMark(t.effect), Commands.mark(decided.get(t.name))),
            () => go({ page: "command", id: r.id, name: t.name }), t.name)))
        : null,
    ];
  };

  /// The program's commands as Clak keeps them, if it has seen any.
  const keptOf = (r) => r.cache && (state.commands || []).find((p) => p.key === r.cache);

  /// The way to what the user decides about them: next to the list they are about.
  const approvals = (r) => {
    const kept = keptOf(r);
    if (!kept) return null;
    const text = kept.to_review ? `Review ${D.plural(kept.to_review, "command", "commands")}` : `Approvals (${kept.approved})`;
    return el("button", { class: "small", title: "Which commands run without asking", onclick: () => go({ page: "commands", key: kept.key, title: kept.label }) },
      Icons.icon("shield"), text);
  };

  // --- a program's commands, as the user decides about them ---------------------------

  /// Asked when a page needs them, and again if that program's counts change.
  const askCommands = (key) => {
    const seen = JSON.stringify([key, (state.commands || []).find((p) => p.key === key) || null]);
    if (commandsSeen === seen) return;
    commandsSeen = seen;
    Panel.send({ type: "commands", key });
  };

  const commandsPage = (now) => {
    askCommands(view.key);
    const data = commands?.key === view.key ? commands : null;
    const send = (message) => {
      Panel.send(message);
      Panel.send({ type: "commands", key: view.key });
    };
    return [
      ...Kit.crumbs([["Programs", leave]], view.title || data?.label || "Commands"),
      ...Commands.page(data, { send, canApprove: ctx.mode === "local" && !ctx.readonly, now, redraw: draw }),
    ];
  };

  // --- a command -------------------------------------------------------------------

  const parameter = (p) =>
    el("div", { class: "parameter" },
      el("div", { class: "name" }, el("span", { class: "mono strong" }, p.name), Kit.tag(D.parameterType(p)),
        p.required ? Kit.tag("required", { tone: "warn" }) : null),
      p.description ? el("div", { class: "selectable" }, p.description) : null,
      p.choices.length ? el("div", { class: "quiet" }, "values  ", el("span", { class: "mono" }, p.choices.join(", "))) : null,
      p.default ? el("div", { class: "quiet" }, "if omitted  ", el("span", { class: "mono" }, p.default)) : null);

  /// Per command, what is typed in its form and what came back: { values, result, busy }.
  const trials = {};

  /// A parameter's field, as its type asks: a list for the choices and for yes/no, a number,
  /// JSON for objects and lists, text otherwise. What is typed stays from one drawing to the
  /// next, without drawing again.
  const tryField = (trial, p) => {
    const set = (value) => { trial.values[p.name] = value; };
    const value = trial.values[p.name] ?? "";
    let field;
    if (p.choices.length || p.type === "boolean") {
      const options = p.choices.length ? p.choices : ["true", "false"];
      field = el("select", { "aria-label": p.name }, el("option", { value: "" }, p.required ? "Choose…" : "Not given"),
        options.map((o) => el("option", { value: o }, o)));
      field.value = value;
      field.addEventListener("change", () => set(field.value));
    } else if (p.type === "object" || p.type === "array") {
      field = el("textarea", { class: "mono", rows: "3", spellcheck: "false", "aria-label": p.name, placeholder: p.type === "array" ? "[ … ]" : "{ … }" });
      field.value = value;
      field.addEventListener("input", () => set(field.value));
    } else {
      field = el("input", { type: p.type === "integer" || p.type === "number" ? "number" : "text", spellcheck: "false", "aria-label": p.name, placeholder: p.default || "" });
      field.value = value;
      field.addEventListener("input", () => set(field.value));
    }
    return el("label", { class: "try-field", "data-id": `try:${p.name}` },
      el("span", { class: "mono" }, p.name, p.required ? el("span", { class: "danger" }, " *") : null), field);
  };

  /// The arguments as the command wants them: the empty ones left out, numbers, yes/no and
  /// JSON read. A field that can't be read says so instead.
  const tryArguments = (t, values) => {
    const args = {};
    for (const p of t.parameters) {
      const raw = String(values[p.name] ?? "").trim();
      if (!raw) {
        if (p.required) throw new Error(`${p.name} is required.`);
        continue;
      }
      if (p.type === "integer" || p.type === "number") {
        const n = Number(raw);
        if (!Number.isFinite(n)) throw new Error(`${p.name} isn't a number.`);
        args[p.name] = n;
      } else if (p.type === "boolean") {
        args[p.name] = raw === "true";
      } else if (p.type === "object" || p.type === "array" || (p.choices.length && /^[\[{0-9tfn-]/.test(raw) && p.type !== "string")) {
        try { args[p.name] = JSON.parse(raw); } catch { throw new Error(`${p.name} isn't valid JSON.`); }
      } else {
        args[p.name] = raw;
      }
    }
    return args;
  };

  const runTrial = async (r, t, trial) => {
    let args;
    try {
      args = tryArguments(t, trial.values);
    } catch (e) {
      trial.result = { ok: false, message: e.message };
      return draw();
    }
    trial.busy = true;
    trial.result = null;
    draw();
    try {
      trial.result = await Clak.invoke("program_try", { resourceId: r.id, tool: t.name, arguments: args });
    } catch (e) {
      trial.result = { ok: false, message: String(e) };
    }
    trial.busy = false;
    draw();
  };

  /// What came back: the texts as they are, anything else as JSON.
  const trialOutput = (content) =>
    (Array.isArray(content) ? content : content == null ? [] : [content])
      .map((c) => (c && c.type === "text" ? c.text : JSON.stringify(c, null, 2)))
      .join("\n\n");

  const trySection = (r, t) => {
    if (ctx.readonly) {
      return [Kit.section("Try it"), el("div", { class: "quiet" }, "Commands can be tried in the app where the hub runs.")];
    }
    const key = `${r.id}/${t.name}`;
    const trial = (trials[key] ||= { values: {}, result: null, busy: false });
    const result = trial.result;
    return [
      Kit.section("Try it", { help: "Runs the command as you, now: what it changes stays changed" }),
      el("div", { class: "card try" },
        t.parameters.length ? el("div", { class: "try-fields" }, t.parameters.map((p) => tryField(trial, p))) : null,
        el("div", { class: "try-run" },
          el("span", { class: "quiet" }, "It really runs: what it changes stays changed."),
          trial.busy ? el("span", { class: "spinner", "aria-label": "Running" }) : null,
          el("button", { class: "accent", disabled: trial.busy, onclick: () => runTrial(r, t, trial) }, trial.busy ? "Running…" : "Run")),
        result
          ? el("div", { class: "try-result" },
            result.ok
              ? Kit.notice(result.is_error ? "err" : "ok", result.is_error ? `It answered with an error, in ${D.duration(result.seconds)}` : `Done in ${D.duration(result.seconds)}`)
              : Kit.notice("err", result.message),
            result.ok ? el("pre", { class: "mono selectable" }, trialOutput(result.content) || "(nothing)") : null)
          : null),
    ];
  };

  const command = () => {
    const r = D.resourceOf(state, view.id);
    const t = tools?.resourceId === view.id ? tools.tools.find((x) => x.name === view.name) : null;
    if (!r) {
      queueMicrotask(leave);
      return [];
    }
    askTools(r);
    const programTitle = D.resourceTitle(r);
    const toProgram = () => go({ page: "program", id: r.id });
    const head = Clak.mac ? Kit.crumbs([[programTitle, toProgram]], view.name, true) : Kit.crumbs([["Programs", leave], [programTitle, toProgram]], view.name, true);
    if (!t) {
      if (tools?.resourceId === view.id) queueMicrotask(toProgram); // the command is gone
      return [...head, el("div", { class: "quiet" }, "Loading…")];
    }
    const line = D.usage(r.name, t);
    return [
      ...head,
      t.effect ? el("div", { class: "effect-line" }, Clak.effectMark(t.effect), el("span", { class: "quiet" }, Clak.effectSays(t.effect))) : null,
      t.description ? el("p", { class: "description selectable" }, t.description) : null,
      Kit.section("From the command line"),
      el("div", { class: "code" }, el("span", { class: "mono selectable" }, line), Kit.iconButton("copy", "Copy", () => Kit.copy(line))),
      Kit.section("Parameters", { count: t.parameters.length }),
      t.parameters.length ? el("div", { class: "card group" }, t.parameters.map(parameter)) : Kit.empty(null, "No parameters"),
      t.schema ? el("details", { class: "expander" }, el("summary", null, "JSON schema"), el("pre", { class: "mono selectable" }, t.schema)) : null,
      ...trySection(r, t),
    ];
  };

  // --- the drawing -----------------------------------------------------------------

  const draw = () => {
    if (!view) return;
    state = Panel.state();
    ctx = Panel.ctx();
    const now = Date.now();
    Kit.replace(node, view.page === "program" ? program(now) : view.page === "command" ? command() : commandsPage(now));
  };

  return {
    /// Its place in the tab. `back` shows the list again.
    mount(back) {
      leave = back;
      node = el("div");
      return node;
    },
    /// Where to go, or null for the list.
    show(next) {
      if (next) go(next);
      else view = null;
      node.classList.toggle("hidden", !view);
    },
    showing: () => !!view,
    draw,
    message(m) {
      if (!view) return;
      if (m.type === "tools") {
        tools = D.tools(m);
        if (view.id === tools.resourceId) draw();
      } else if (m.type === "commands") {
        commands = m;
        if (view.page === "commands" ? view.key === m.key : view.page === "program") draw();
      }
    },
  };
})();
