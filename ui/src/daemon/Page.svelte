<!-- The page: the login, the questions, and what is allowed now, which can be taken away. It asks
     the server for all of it every two seconds. What comes from the hub (and so from agents and
     programs) goes into the page as text, never as markup. -->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { choice, SETTLE } from "../lib/choice.ts";
  import type { CommandsReply } from "../lib/hub-data.ts";
  import type { Answer, Outcome } from "../lib/question/answer.ts";
  import QuestionCard from "./QuestionCard.svelte";
  import Review from "./Review.svelte";
  import { counter } from "./elapsed.ts";
  import { patience, post, refusal, type PageQuestion, type PageState } from "./server.ts";

  const OVER = "The session is over: log in again.";
  const NOT_SENT = "The answer didn't go through.";
  const NO_HUB = "The hub doesn't answer: is clak-daemon still running?";

  /// The question the link points to: `/q/<id>`. Looked for once.
  const wanted = decodeURIComponent(location.pathname.match(/^\/q\/([^/]+)$/)?.[1] ?? "");
  let looked = false;

  /// Null until the first state arrives. Kept behind the login when the session ends: what the
  /// user typed in a question stays.
  let hub = $state.raw<PageState | null>(null);
  const elapsed = counter();
  /// Until when each question can be answered, as `elapsed` counts. The server's word is some time
  /// old when it gets here, and how old isn't known: it counts from when it was asked for. That is
  /// early, never late, and the more the slower the reply: of all replies the latest time holds.
  let deadlines = $state.raw<Record<string, number>>({});
  let view = $state<"login" | "hub" | null>(null);
  let notice = $state("");
  let wrong = $state("");
  let password = $state("");
  /// One login at a time: a reply that came later, after a logout, would bring its session.
  let entering = $state(false);
  let field: HTMLInputElement;
  /// The programs whose commands are open. Those of `stale` have changed since: until they are
  /// read again, only what takes away is decided.
  const reviewing = new SvelteMap<string, CommandsReply>();
  const stale = new SvelteSet<string>();
  /// The last request about each program's commands. An older reply isn't news, and none is once
  /// the user has closed the list.
  const reading = new Map<string, object>();

  const programs = $derived([...(hub?.commands ?? [])].sort((a, b) => Number(b.to_review > 0) - Number(a.to_review > 0)));

  // A program with nothing left to review goes below the others, and the focus in it would be lost
  // on the way: back to it.
  $effect.pre(() => {
    void programs;
    const had = document.activeElement;
    void tick().then(() => {
      if (document.activeElement === document.body && had instanceof HTMLElement && had.isConnected) had.focus({ preventScroll: true });
    });
  });

  /// Counts the sessions, and the requests for the state. A late reply isn't news: of a session
  /// that is over nothing is shown, and of the state only the last one asked for.
  let session = 0;
  let last = 0;
  async function showLogin(message = ""): Promise<void> {
    session++;
    last++;
    reviewing.clear();
    reading.clear();
    stale.clear();
    notice = "";
    view = "login";
    wrong = message;
    await tick();
    field.focus();
  }

  /// The answers that found the session over: each question asks again once it is back in sight.
  let returning: (() => void)[] = [];

  let timer: ReturnType<typeof setTimeout> | undefined;
  async function refresh(): Promise<void> {
    clearTimeout(timer);
    const mine = ++last;
    const asked = elapsed();
    try {
      const response = await fetch("/api/state", { credentials: "same-origin", signal: patience() });
      const state = response.ok ? ((await response.json()) as PageState) : null;
      if (mine !== last) return;
      if (response.status === 401) {
        // Already there, it keeps what it says.
        if (view !== "login") void showLogin();
        return;
      }
      if (!state) throw new Error(String(response.status));
      hub = state;
      deadlines = Object.fromEntries(state.questions.map(({ id, left }) => [id, Math.max(asked + left * 1000, deadlines[id] ?? 0)]));
      view = "hub";
      // Also what was typed while the login was going: it isn't left for the next one.
      password = "";
      for (const { key, version } of state.commands) {
        const open = reviewing.get(key);
        if (!open || open.version === version || stale.has(key)) continue;
        stale.add(key);
        void commands(key);
      }
      returning.forEach((back) => back());
      returning = [];
      if (wanted && !looked && !hub.questions.some((q) => q.id === wanted)) {
        notice = "That question is no longer open: answered, withdrawn or expired.";
      }
      looked = true;
    } catch {
      if (mine !== last) return;
      notice = NO_HUB;
    }
    timer = setTimeout(refresh, 2000);
  }
  onMount(() => {
    void refresh();
    return () => clearTimeout(timer);
  });

  async function login(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (entering) return;
    entering = true;
    const given = password;
    password = "";
    try {
      const response = await post("login", { password: given }, patience());
      if (response.ok) await refresh();
      else await showLogin((await refusal(response)).error || "It didn't work.");
    } catch {
      await showLogin(NO_HUB);
    } finally {
      entering = false;
    }
  }

  async function logout(): Promise<void> {
    const response = await post("logout", {}, patience()).catch(() => null);
    if (!response?.ok) {
      if (view === "hub") notice = "The logout didn't go through: you may still be logged in.";
      return;
    }
    clearTimeout(timer);
    hub = null;
    await showLogin();
  }

  async function send(question: PageQuestion, answer: Answer): Promise<Outcome> {
    // Not sent, or not taken: the question stays open, to answer again.
    const open: Outcome = { error: "", fields: [] };
    const mine = session;
    const response = await post("answer", { id: question.id, ...answer }).catch(() => null);
    if (mine !== session && response?.status !== 401) return open;
    if (response?.status === 401) {
      void showLogin(OVER);
      await new Promise<void>((back) => returning.push(back));
      return "again";
    }
    if (response?.ok) {
      const reply = (await response.json().catch(() => null)) as { waits?: boolean } | null;
      if (reply?.waits) return "waits";
      if (!reply && "action" in answer && answer.action === "open") {
        // The server knows whether the command waits: the next state says it, or has no question.
        void refresh();
        return open;
      }
      notice = `${became(answer)}: ${question.title}`;
      void refresh();
      return "done";
    }
    // The page did open, and the server has said so meanwhile.
    if ("action" in answer && answer.action === "open" && hub?.questions.some((q) => q.id === question.id && q.opened)) return "waits";
    const { error = NOT_SENT, fields = [] } = response ? await refusal(response) : {};
    // The server's question stays, with what is wrong.
    if (response?.status === 400 && "action" in answer) return { error, fields };
    notice = error;
    void refresh();
    return open;
  }
  const became = (answer: Answer): string =>
    "action" in answer ? (answer.action === "decline" ? "Declined" : "Answered") : answer.block ? "Blocked" : answer.allow ? "Allowed" : "Denied";

  async function takeAway(kind: "grant" | "block" | "agent" | "app", id: string, what: string): Promise<void> {
    const mine = session;
    const response = await post("revoke", { kind, id });
    if (mine !== session) return;
    if (response.status === 401) return showLogin(OVER);
    notice = response.ok ? `${kind === "block" ? "Unblocked" : "Taken away"}: ${what}` : "It couldn't be done.";
    await refresh();
  }

  /// A program's commands, read, or decided and read again. A decision names the version it is
  /// about: on another one the server takes only what takes away.
  async function commands(key: string, what?: object): Promise<void> {
    const mine = session;
    const about = { key, ...(what && { ...what, version: reviewing.get(key)?.version }) };
    reading.set(key, about);
    const response = await post("commands", about).catch(() => null);
    if (mine !== session) return;
    if (response?.status === 401) return showLogin(OVER);
    const reply = response?.ok ? ((await response.json().catch(() => null)) as (CommandsReply & { refused?: true }) | null) : null;
    if (mine !== session) return;
    const current = reading.get(key) === about;
    if (current) {
      stale.delete(key);
      if (reply) reviewing.set(key, reply);
      else reviewing.delete(key);
    }
    if (!reply && (current || what)) notice = "The commands couldn't be read.";
    else if (reply?.refused) notice = "The commands changed meanwhile: nothing was decided.";
    await refresh();
  }

  function close(key: string): void {
    reading.delete(key);
    reviewing.delete(key);
    stale.delete(key);
    void refresh();
  }

  function ago(since: number): string {
    const s = Math.max(0, Math.round((hub?.now ?? 0) - since));
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
  }
</script>

{#snippet row(title: string, meta: string, action: "Revoke" | "Unblock" | "Disconnect", id: string, act: () => void)}
  <div class="card row">
    <div>
      <p class="title">{title}</p>
      <p class="meta">{meta}</p>
    </div>
    <!-- All but one only take away. -->
    <button class="deny" {@attach choice({ is: [action, id], settle: action === "Unblock" ? SETTLE : 0 })} onclick={act}>{action}</button>
  </div>
{/snippet}
{#snippet empty(text: string)}<p class="empty">{text}</p>{/snippet}

<!-- Back in sight, maybe after a sleep: what is on screen may be old. -->
<svelte:document onvisibilitychange={() => { if (!document.hidden && view === "hub") void refresh(); }} />

<header>
  <h1>Clak <span>Permissions</span></h1>
  <button class="quiet" hidden={view !== "hub"} onclick={logout}>Log out</button>
</header>
<main>
  <section id="login" hidden={view !== "login"}>
    <h2>Log in</h2>
    <p class="hint">Use the password you set with <code>clak-daemon --set-password</code>.</p>
    <form id="login-form" onsubmit={login}>
      <input type="password" autocomplete="current-password" aria-label="Password" placeholder="Password" required bind:value={password} bind:this={field}>
      <button type="submit" aria-disabled={entering || undefined}>Log in</button>
    </form>
    <p id="login-error" class="error" role="alert">{wrong}</p>
  </section>
  <div hidden={view !== "hub"}>
    <p class="notice" role="status" hidden={!notice}>{notice}</p>
    {#if hub}
      <section>
        <h2>Pending requests</h2>
        {#each hub.questions as question (question.id)}
          <QuestionCard {question} deadline={deadlines[question.id]!} clock={elapsed} {send} wanted={question.id === wanted} />
        {:else}{@render empty("No pending requests.")}{/each}
      </section>
      {#if programs.length}
        <section>
          <h2>Commands</h2>
          {#each programs as program (program.key)}
            <Review
              {program} open={reviewing.get(program.key)} off={stale.has(program.key)} onopen={() => commands(program.key)}
              onclose={() => close(program.key)} decide={(what) => void commands(program.key, what)} />
          {/each}
        </section>
      {/if}
      <section>
        <h2>Active permissions</h2>
        {#each hub.grants as g (g.id)}
          {@render row(
            `${g.agent || "An agent"} → ${g.program || "a program"}`,
            `since ${ago(g.since)} · ${g.calls || 0} calls · ${g.tools.length ? `for the session: ${g.tools.join(", ")}` : "approved commands only"}`,
            "Revoke", g.id, () => void takeAway("grant", g.id, `${g.agent} → ${g.program}`))}
        {:else}{@render empty("No agent is using a program.")}{/each}
      </section>
      {#if hub.blocks.length}
        <section>
          <!-- Refused at once until the agent exits, or until lifted here. -->
          <h2>Blocked</h2>
          {#each hub.blocks as b (b.id)}
            {@render row(
              `${b.agent || "An agent"} ⊘ ${b.program || "a program"}`, `blocked ${ago(b.since)} · its calls are refused until it exits`,
              "Unblock", b.id, () => void takeAway("block", b.id, `${b.agent} → ${b.program}`))}
          {/each}
        </section>
      {/if}
      <section>
        <h2>Connected agents</h2>
        {#each hub.agents as a (a.id)}
          {@render row(
            a.label, [a.exe, a.cwd && `in ${a.cwd}`, `since ${ago(a.since)}`].filter(Boolean).join(" · "),
            "Disconnect", a.id, () => void takeAway("agent", a.id, a.label))}
        {:else}{@render empty("No agents connected.")}{/each}
      </section>
      <section>
        <h2>Trusted applications</h2>
        {#each hub.apps as a (a.key)}
          {@render row(
            a.label || a.name, [a.exe, a.signer ? `signed by ${a.signer}` : "unsigned", `since ${ago(a.since)}`].join(" · "),
            "Revoke", a.key, () => void takeAway("app", a.key, a.label || a.name))}
        {:else}{@render empty("No trusted applications yet.")}{/each}
      </section>
    {/if}
  </div>
</main>
