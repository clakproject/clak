<!-- The page: the login, the questions, and what is allowed now, which can be taken away. It asks
     the server for all of it every two seconds. What comes from the hub (and so from agents and
     programs) goes into the page as text, never as markup. -->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import { keepFocus } from "../lib/focus.ts";
  import QuestionCard from "./QuestionCard.svelte";
  import Review from "./Review.svelte";
  import { Session } from "./session.svelte.ts";

  const session = new Session();
  const hub = $derived(session.hub);
  const view = $derived(session.view);
  const programs = $derived([...(hub?.commands ?? [])].sort((a, b) => Number(b.to_review > 0) - Number(a.to_review > 0)));

  /// The question the link points to: `/q/<id>`. Looked for once.
  const wanted = decodeURIComponent(location.pathname.match(/^\/q\/([^/]+)$/)?.[1] ?? "");
  onMount(() => {
    void session.refresh();
    return () => session.stop();
  });
  let looked = false;
  $effect(() => {
    if (!hub || looked) return;
    looked = true;
    if (wanted && !hub.questions.some((q) => q.id === wanted)) session.notice = "That question is no longer open: answered, withdrawn or expired.";
  });

  // A program with nothing left to review goes below the others.
  $effect.pre(() => {
    void programs;
    void keepFocus(document.body);
  });

  let password = $state("");
  let field: HTMLInputElement;
  async function login(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const given = password;
    password = "";
    await session.login(given);
    // Also what was typed while it was going: it isn't left for the next one.
    if (session.view === "hub") password = "";
    else await toField();
  }
  const toField = async () => {
    await tick();
    field.focus();
  };
  $effect(() => {
    if (view === "login") void toField();
  });

  function ago(since: number): string {
    const s = Math.max(0, Math.round((hub?.now ?? 0) - since));
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
  }
</script>

{#snippet row(title: string, meta: string, action: "Revoke" | "Unblock" | "Disconnect", act: () => void)}
  <div class="card row">
    <div>
      <p class="title">{title}</p>
      <p class="meta">{meta}</p>
    </div>
    <button class="deny" onclick={act}>{action}</button>
  </div>
{/snippet}
{#snippet empty(text: string)}<p class="empty">{text}</p>{/snippet}

<!-- Back in sight, maybe after a sleep: what is on screen may be old. -->
<svelte:document onvisibilitychange={() => { if (!document.hidden && view === "hub") void session.refresh(); }} />

<header>
  <h1>Clak <span>Permissions</span></h1>
  <button class="quiet" hidden={view !== "hub"} onclick={() => session.logout()}>Log out</button>
</header>
<main>
  <section id="login" hidden={view !== "login"}>
    <h2>Log in</h2>
    <p class="hint">Use the password you set with <code>clak-daemon --set-password</code>.</p>
    <form id="login-form" onsubmit={login}>
      <input type="password" autocomplete="current-password" aria-label="Password" placeholder="Password" required bind:value={password} bind:this={field}>
      <button type="submit" aria-disabled={session.entering || undefined}>Log in</button>
    </form>
    <p id="login-error" class="error" role="alert">{session.wrong}</p>
  </section>
  <div hidden={view !== "hub"}>
    <p class="notice" role="status" hidden={!session.notice}>{session.notice}</p>
    {#if hub}
      <section>
        <h2>Pending requests</h2>
        {#each hub.questions as question (question.id)}
          <QuestionCard {question} deadline={session.asked + question.left * 1000} send={(q, answer) => session.answer(q, answer)} wanted={question.id === wanted} />
        {:else}{@render empty("No pending requests.")}{/each}
      </section>
      {#if programs.length}
        <section>
          <h2>Commands</h2>
          {#each programs as program (program.key)}
            <Review
              {program} open={session.reviewing.get(program.key) ?? undefined} onopen={() => session.open(program.key)}
              onclose={() => session.close(program.key)} decide={(what) => void session.commands(program.key, what)} />
          {/each}
        </section>
      {/if}
      <section>
        <h2>Active permissions</h2>
        {#each hub.grants as g (g.id)}
          {@render row(
            `${g.agent || "An agent"} → ${g.program || "a program"}`,
            `since ${ago(g.since)} · ${g.calls || 0} calls · ${g.tools.length ? `for the session: ${g.tools.join(", ")}` : "approved commands only"}`,
            "Revoke", () => void session.takeAway("grant", g.id, `${g.agent} → ${g.program}`))}
        {:else}{@render empty("No agent is using a program.")}{/each}
      </section>
      {#if hub.blocks.length}
        <section>
          <!-- Refused at once until the agent exits, or until lifted here. -->
          <h2>Blocked</h2>
          {#each hub.blocks as b (b.id)}
            {@render row(
              `${b.agent || "An agent"} ⊘ ${b.program || "a program"}`, `blocked ${ago(b.since)} · its calls are refused until it exits`,
              "Unblock", () => void session.takeAway("block", b.id, `${b.agent} → ${b.program}`))}
          {/each}
        </section>
      {/if}
      <section>
        <h2>Connected agents</h2>
        {#each hub.agents as a (a.id)}
          {@render row(
            a.label, [a.exe, a.cwd && `in ${a.cwd}`, `since ${ago(a.since)}`].filter(Boolean).join(" · "),
            "Disconnect", () => void session.takeAway("agent", a.id, a.label))}
        {:else}{@render empty("No agents connected.")}{/each}
      </section>
      <section>
        <h2>Trusted applications</h2>
        {#each hub.apps as a (a.key)}
          {@render row(
            a.label || a.name, [a.exe, a.signer ? `signed by ${a.signer}` : "unsigned", `since ${ago(a.since)}`].join(" · "),
            "Revoke", () => void session.takeAway("app", a.key, a.label || a.name))}
        {:else}{@render empty("No trusted applications yet.")}{/each}
      </section>
    {/if}
  </div>
</main>
