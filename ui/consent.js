// The hub's question. The buttons light up after a moment, and neither of them is the
// default: an Enter meant for another window must not answer here.
//
// The question to use a program offers the block; a yes to it holds for the agent's session
// only. When a program first connects, "always" approves its commands. A command's question
// shows what the agent sends, and what changed since the user approved it, and asks how far
// a yes goes: this call only (the default), the command for the agent's session, or
// approved in Clak; it can block the program too.
//
// Up front only what decides the answer: who is asking (with its real icon and who signed
// it), what it wants, the commands by name. Paths, pids and the process chain are under
// "Details"; what a command does opens under the list on a click. A command's question shows
// its command as a row that opens it in a window of its own (command.html): what it does,
// what it takes, what changed, what the agent sends. How far a yes goes (and "always", where
// offered) sits by the buttons, never scrolled out of sight.
//
// An MCP server's question halfway through a command (`request.form` or `request.page`):
// its form, to fill in and send, or its page, which the app opens in the browser when the
// user says so (the address is the hub's, not this page's). A command that waits for the
// page then waits here too, with "Continue". These answers go with `consent_fill`.
"use strict";

(async () => {
  const { invoke, el } = Clak;
  const id = new URLSearchParams(location.search).get("id");
  const $ = (x) => document.getElementById(x);
  const ARMING_MS = 800;
  // A command asks often: the wait is shorter, still longer than a keypress.
  const CALL_ARMING_MS = 400;

  // The delay starts when the window reaches the front of the queue.
  let shown = Infinity;
  let ready = false;
  const reveal = () => {
    shown = Date.now();
    if (!ready) return;
    tick();
    $("heading").focus({ preventScroll: true });
  };
  await Clak.listen("consent-shown", (shownId) => {
    if (shownId === id) reveal();
  });
  const request = await invoke("consent_request", { id });
  if (!request) {
    await invoke("consent_answer", { id, allow: false });
    return;
  }

  const kind = request.kind;
  const who = request.who || [];
  const what = request.what || [];
  const tools = request.tools || [];
  const args = request.arguments || [];
  const choices = request.choices;
  const value = (lines, label) => lines.find((l) => l.label === label)?.value;
  const file = (path) => String(path || "").split(/[\\/]/).pop();
  const isPath = (text) => /^(\/|[A-Za-z]:\\)/.test(text || "");

  // The question arrives in its window as the window opens.
  Clak.enter(document.body, { rise: 6 });
  const message = kind === "change" || kind === "confirm";
  $("heading").textContent = message ? request.title : request.question || request.title;
  $("question").textContent = message ? request.question : "";
  if (request.warning) {
    $("warning").textContent = request.warning;
    $("warning").classList.remove("hidden");
  }

  // The commands marked as destructive: by name, or the list would hide it.
  const destructive = tools.filter((t) => t.effect === "destructive").map((t) => t.name);
  if (destructive.length) {
    const more = destructive.length - 5;
    $("destructive").textContent = kind === "call" ? Clak.effectSays("destructive")
      : `Marked as destructive: ${destructive.slice(0, 5).join(", ")}${more > 0 ? ` and ${more} more` : ""}. ${destructive.length === 1 ? "It" : "They"} can delete or overwrite data.`;
    $("destructive").classList.remove("hidden");
  }

  // The signature as a badge: who signed, in green; anything else, in amber.
  const signature = (text) => {
    if (!text) return null;
    const signer = text.startsWith("signed by ") ? text.slice("signed by ".length) : null;
    const good = signer || text === "signed";
    return el("span", { class: "badge " + (good ? "ok" : "warn"), title: good ? "Signed by" : "Signature" }, `${good ? "✓ " : ""}${signer || text}`);
  };

  /// One party of the question: its icon, its name, the signature and one line about it.
  /// A program that runs in Java or Python says so: the signature is the runtime's.
  const party = (caption, name, exe, sig, detail) => {
    // Until the real icon arrives, and for whoever has none: its initials.
    const icon = Clak.withIcon(Clak.initials(name, 40), isPath(exe) ? exe : null, 40);
    const runtime = isPath(exe) ? Clak.runtime(exe) : null;
    return el("div", { class: "party" },
      el("div", { class: "party-icon" }, icon),
      el("div", { class: "party-lines" },
        el("div", { class: "quiet" }, caption),
        el("strong", { title: name }, name),
        detail ? el("div", { class: "quiet party-detail", title: detail }, detail) : null,
        runtime || sig ? el("div", { class: "party-marks" },
          runtime ? el("span", { class: "badge", title: `Runs in ${runtime}` }, runtime) : null, signature(sig)) : null));
  };

  const agentExe = value(who, "Executable");
  const folder = value(who, "Folder")?.replace(/ \(declared\)$/, "");
  const agentRow = () =>
    party("Agent", value(who, "Agent") || "Agent", agentExe, value(who, "Signature"),
      folder ? `in ${folder}` : isPath(agentExe) ? file(agentExe) : agentExe);

  const rows = [];
  if (kind === "app") {
    // A program connecting: it is the one asking.
    rows.push(party("Program", value(what, "Program") || request.title, agentExe, value(who, "Signature"),
      isPath(agentExe) ? file(agentExe) : agentExe));
  } else {
    if (who.length) rows.push(agentRow());
    if (kind === "change") {
      // The change itself, line by line: it is what is being decided.
      const dl = el("dl", { class: "facts change" });
      for (const line of what) dl.append(el("dt", null, line.label), el("dd", { class: "selectable" }, line.value));
      if (what.length) rows.push(dl);
    } else if (value(what, "Program")) {
      const service = value(what, "Service");
      const exe = value(what, "Executable");
      rows.push(party(kind === "confirm" ? "Server" : "Program", value(what, "Program"), exe, null,
        service || (isPath(exe) ? file(exe) : exe)));
    }
  }
  $("summary").replaceChildren(...rows);
  // An agent and a program: side by side, with the wire that a yes would close.
  $("summary").classList.toggle("pair", rows.length === 2 && rows.every((r) => r.classList.contains("party")));
  $("summary").classList.toggle("hidden", rows.length === 0);

  $("tools-block").classList.toggle("hidden", tools.length === 0);
  if (kind === "change") $("tools-heading").textContent = "Endpoints";
  if (kind === "call" && tools.length) {
    const t = tools[0];
    $("tools-heading").classList.add("hidden");
    const row = el("button", { class: "plain command", type: "button", title: "Open the full command, arguments and changes" },
      el("span", { class: "name ellipsis" }, t.name),
      t.note ? el("span", { class: "badge warn" }, t.note) : null,
      Clak.effectMark(t.effect),
      el("span", { class: "more" }, "View details"),
      el("span", { class: "chevron", "aria-hidden": "true" }, "›"));
    row.addEventListener("click", () => invoke("consent_command", { id }).catch(() => {}));
    const preview = el("dl", { class: "facts arguments", "aria-label": "Command arguments" });
    for (const arg of args) preview.append(el("dt", null, arg.label), el("dd", { class: "selectable" }, arg.value));
    $("tools").className = "card command-card";
    $("tools").replaceChildren(row, args.length ? preview : el("div", { class: "quiet no-args" }, "No arguments"));
  } else {
    // The others: names to tap, each with its note (new, changed, asks every time); what one
    // does opens under them.
    $("tools-heading").append(el("span", { class: "count" }, String(tools.length)));
    const text = el("div", { class: "chip-text quiet hidden" });
    let open = null;
    const chips = tools.map((t) => {
      const chip = el("button", { class: "chip", type: "button", "aria-expanded": "false" },
        t.name, t.note ? el("span", { class: "chip-note" }, t.note) : null,
        t.effect ? el("span", { class: `chip-note ${t.effect}` }, t.effect) : null);
      chip.addEventListener("click", () => {
        open?.classList.remove("on");
        open?.setAttribute("aria-expanded", "false");
        if (open === chip) {
          open = null;
          text.classList.add("hidden");
          return;
        }
        open = chip;
        chip.classList.add("on");
        chip.setAttribute("aria-expanded", "true");
        text.replaceChildren(el("span", { class: "chip-name" }, t.name), t.description || "No description.");
        if (t.effect) text.append(el("div", { class: "chip-effect" }, Clak.effectSays(t.effect)));
        text.classList.remove("hidden");
      });
      return chip;
    });
    $("tools").className = "tools-chips";
    $("tools").replaceChildren(el("div", { class: "chips" }, chips), text);
  }

  // Everything the hub said, for whoever wants to check.
  const lines = (list, items) => {
    $(list).replaceChildren(...items.flatMap((l) => [el("dt", null, l.label), el("dd", { class: "selectable" }, l.value)]));
    $(list).classList.toggle("hidden", items.length === 0);
  };
  lines("who", who);
  lines("what", kind === "change" ? [] : what);
  $("details").classList.toggle("hidden", who.length === 0 && (kind === "change" || what.length === 0));

  $("note").textContent = request.note || "";

  // A server's question: a form, a page, or a plain confirmation.
  const page = request.page;
  const filled = request.form ? ClakForm.render(request.form, el) : null;
  const asking = !!(page || filled);
  if (page) {
    document.title = "Clak — page to open";
    $("page").replaceChildren(ClakForm.address(page, el));
    $("page-state").textContent = page.wait
      ? "Clak opens it in your browser. When you're done there, come back and choose Continue."
      : "Clak opens it in your browser.";
    $("page-block").classList.remove("hidden");
    $("allow").textContent = "Open in browser";
    $("deny").textContent = "Decline";
  } else if (filled && !filled.empty) {
    document.title = "Clak — information requested";
    $("form").replaceChildren(filled.node);
    $("form-block").classList.remove("hidden");
    $("allow").textContent = "Send";
    $("deny").textContent = "Decline";
  } else if (kind === "confirm") {
    // Not a permission: the answer to a server's question, for this command only.
    document.title = "Clak — confirmation";
    $("allow").textContent = "Confirm";
    $("deny").textContent = "Cancel";
  } else if (kind === "change") {
    // A settings change proposed by an agent: it applies to that change alone.
    document.title = "Clak — settings";
    $("allow").textContent = "Apply";
    $("deny").textContent = "Cancel";
  } else {
    document.title = "Clak — permission";
  }

  // How far a yes goes, for a command: the first choice (this call only), unless the user
  // picks more. "Always", when a program first connects: its commands approved as they are,
  // never ticked from the start. The block closes the program to the agent.
  const scopes = choices?.scopes || [];
  let scope = scopes[0]?.value || "once";
  if (scopes.length) {
    const updateAction = () => {
      $("allow").textContent = { once: "Allow once", session: "Allow session", approve: "Approve" }[scope] || "Allow";
    };
    const option = (choice) => {
      const input = el("input", { type: "radio", name: "scope", value: choice.value });
      input.checked = choice.value === scope;
      input.addEventListener("change", () => { scope = choice.value; updateAction(); });
      return el("label", null, input, el("span", null, choice.label));
    };
    $("scope").append(...scopes.map(option));
    $("scope").classList.remove("hidden");
    updateAction();
  }
  if (choices?.always) {
    $("always-text").textContent = choices.always;
    $("always-row").classList.remove("hidden");
  }
  $("decide").classList.toggle("hidden", !scopes.length && !choices?.always);
  if (choices?.block) {
    $("block").textContent = choices.block;
    $("block").classList.remove("hidden");
  }

  const showQueue = (q) => {
    const many = q && q.total > 1;
    $("queue").textContent = many ? `${q.total - 1} more · ` : "";
    $("queue").classList.toggle("hidden", !many);
  };
  showQueue(request.queue);
  Clak.listen("consent-queue", (q) => q?.id === id && showQueue(q));

  let answered = false;
  const answer = (allow, block = false) => {
    if (answered) return;
    answered = true;
    invoke("consent_answer", { id, allow, always: allow && !!choices?.always && $("always").checked, scope, block });
  };

  // A server's question. A form that doesn't fit stays, with what's wrong.
  const problem = (text) => {
    $("form-error").textContent = text || "";
  };
  let waiting = false;
  const reply = async (action) => {
    if (answered) return;
    let content;
    problem("");
    if (action === "accept" && filled && !filled.empty) {
      const read = filled.read();
      if (read.error) return;
      content = read.content;
    }
    answered = true;
    tick();
    try {
      await invoke("consent_fill", { id, action, content });
    } catch (error) {
      answered = false;
      problem(String(error));
    }
  };
  const open = async () => {
    if (answered) return;
    answered = true;
    tick();
    try {
      if (await invoke("consent_open", { id })) {
        // The command waits for the user to finish in the browser.
        waiting = true;
        answered = false;
        shown = Date.now();
        $("page-state").textContent = "Finish in your browser, then choose Continue. This window closes if the server confirms the step.";
        $("allow").textContent = "Continue";
        $("deny").textContent = "Cancel";
        // A second click meant for "Open" doesn't say the user is done.
        tick();
      }
    } catch (error) {
      answered = false;
      $("page-state").textContent = String(error);
    }
  };

  $("allow").addEventListener("click", () => {
    if (!asking) answer(true);
    else if (page && !waiting) open();
    else reply("accept");
  });
  $("deny").addEventListener("click", () => (asking ? reply("decline") : answer(false)));
  $("block").addEventListener("click", () => answer(false, true));

  const arming = kind === "call" ? CALL_ARMING_MS : ARMING_MS;
  ready = true;
  if (request.shown || shown !== Infinity) reveal();

  // As tall as the content wants: the window is capped to the screen, and the content scrolls.
  // Measured on the sheet, not on the box that scrolls it: that box takes the window's
  // height, so the window could only grow. Around it, what the window has besides (how far
  // a yes goes, the buttons, the borders) is what isn't the box.
  const main = $("content");
  const sheet = $("sheet");
  const fit = () => {
    const box = getComputedStyle(main);
    const content = sheet.getBoundingClientRect().height + parseFloat(box.paddingTop) + parseFloat(box.paddingBottom);
    invoke("consent_resize", { id, height: Math.ceil(innerHeight - main.clientHeight + content) });
  };
  const resized = new ResizeObserver(fit);
  resized.observe(sheet);
  resized.observe($("decide"));
  resized.observe(document.querySelector("footer"));
  fit();

  function tick() {
    const left = Math.max(0, Math.ceil(request.expires - Date.now() / 1000));
    const armed = left > 0 && Date.now() - shown >= arming;
    $("allow").disabled = $("deny").disabled = $("always").disabled = $("block").disabled = !armed || answered;
    filled?.disable(!armed || answered);
    for (const input of $("scope").querySelectorAll("input")) input.disabled = !armed || answered;
    $("countdown").textContent = left ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired";
    $("countdown").classList.toggle("urgent", left <= 15);
  }
  tick();
  setInterval(tick, 250);
})();
