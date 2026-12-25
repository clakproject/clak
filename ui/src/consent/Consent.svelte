<!-- The hub's question, in the app's window. How it is answered is in Question.svelte; here is
     where its parts go, how tall the window is, and the commands of the app.

     Up front only what decides the answer: who is asking (with its real icon and who signed it),
     what it wants, the commands by name. Paths, pids and the process chain are under the details;
     what a command does opens under the list on a click. A command's question shows its command as
     a row that opens it in a window of its own (command.html). How far a yes goes (and "always",
     where offered) sits by the buttons, never scrolled out of sight. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { errorText, invoke } from "../lib/backend.ts";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import Icon from "../lib/components/Icon.svelte";
  import { EFFECTS } from "../lib/effects.ts";
  import type { ConsentRequest, Line } from "../lib/hub-data.ts";
  import type { Answer, Outcome, Refused } from "../lib/question/answer.ts";
  import Question from "../lib/question/Question.svelte";
  import Chips from "./Chips.svelte";
  import Party from "./Party.svelte";
  import { named } from "./paths.ts";
  import type { QuestionWindow } from "./window.svelte.ts";

  let { request, view }: { request: ConsentRequest; view: QuestionWindow } = $props();

  // A command asks often: the wait is shorter, still longer than a keypress.
  const ARMING = 800, CALL_ARMING = 400;

  const { id, kind, who, what, tools, page } = untrack(() => request);
  const fields = untrack(() => request.form?.fields.length ?? 0);

  const value = (lines: Line[], label: string) => lines.find((l) => l.label === label)?.value;

  // A settings change, or a server's question: the hub's title says what it is, and the question
  // goes under it.
  const message = kind === "change" || kind === "confirm";
  const title =
    page ? "page to open" : fields ? "information requested" : kind === "confirm" ? "confirmation" : kind === "change" ? "settings" : "permission";

  // The commands marked as destructive: by name, or the list would hide it.
  const destructive = tools.filter((t) => t.effect === "destructive").map((t) => t.name);
  const more = destructive.length - 5;

  const exe = value(who, "Executable");
  const folder = value(who, "Folder")?.replace(/ \(declared\)$/, "");
  const program = value(what, "Program");
  const programExe = value(what, "Executable");
  // A program that connects is itself the one asking; what a change changes is shown line by line.
  const agent = kind !== "app" && who.length > 0;
  const other = kind !== "app" && kind !== "change" && !!program;
  const changes = kind === "change" && what.length > 0;
  const details = kind === "change" ? [] : what;

  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(timer);
  });
  const left = $derived(Math.max(0, Math.ceil(request.expires - now / 1000)));
  const waiting = $derived((view.queue?.total ?? 0) - 1);

  let heading: HTMLElement;
  $effect(() => {
    if (view.seen !== null) heading.focus({ preventScroll: true });
  });

  async function send(answer: Answer): Promise<Outcome> {
    try {
      if (!("action" in answer)) await invoke("consent_answer", { id, ...answer });
      else if (answer.action !== "open") await invoke("consent_fill", { id, action: answer.action, content: answer.content });
      else if (await invoke("consent_open", { id })) return "waits";
      return "done";
    } catch (error) {
      return refused(error);
    }
  }
  const refused = (error: unknown): Refused =>
    typeof error === "object" && error && "fields" in error ? (error as Refused) : { error: errorText(error), fields: [] };

  // As tall as the content wants: the window is capped to the screen, and the content scrolls.
  // Measured on the sheet, not on the box that scrolls it: that box takes the window's height, so
  // the window could only grow. Around it, what the window has besides (how far a yes goes, the
  // buttons, the borders) is what isn't the box.
  let main: HTMLElement;
  let sheet: HTMLElement;
  let decide = $state<HTMLElement>();
  let footer: HTMLElement;
  $effect(() => {
    const fit = () => {
      const box = getComputedStyle(main);
      const content = sheet.getBoundingClientRect().height + parseFloat(box.paddingTop) + parseFloat(box.paddingBottom);
      void invoke("consent_resize", { id, height: Math.ceil(innerHeight - main.clientHeight + content) });
    };
    const resized = new ResizeObserver(fit);
    for (const part of [sheet, decide, footer]) if (part) resized.observe(part);
    fit();
    return () => resized.disconnect();
  });
</script>

<svelte:head><title>Clak — {title}</title></svelte:head>

{#snippet facts(lines: Line[])}{#each lines as line}<dt>{line.label}</dt><dd class="selectable">{line.value}</dd>{/each}{/snippet}

<div class="titlebar" data-tauri-drag-region></div>
<Question question={request} seen={view.seen} {left} arming={kind === "call" ? CALL_ARMING : ARMING} {send}>
  {#snippet layout(parts)}
    <main bind:this={main}>
      <div id="sheet" bind:this={sheet}>
        <header>
          <h1 id="heading" tabindex="-1" bind:this={heading}>{message ? request.title : request.question || request.title}</h1>
          {#if message}<p id="question">{request.question}</p>{/if}
        </header>
        {#if request.warning}<div id="warning" class="notice warn">{request.warning}</div>{/if}
        {#if destructive.length}
          <div id="destructive" class="notice err">{kind === "call"
            ? EFFECTS.destructive.says
            : `Marked as destructive: ${destructive.slice(0, 5).join(", ")}${more > 0 ? ` and ${more} more` : ""}. ${destructive.length === 1 ? "It" : "They"} can delete or overwrite data.`}</div>
        {/if}
        {#if kind === "app" || agent || other || changes}
          <!-- An agent and a program: side by side, with the wire that a yes would close. -->
          <div class={["card summary", agent && other && "pair"]}>
            {#if kind === "app"}
              <Party caption="Program" name={program || request.title} {exe} signature={value(who, "Signature")} detail={named(exe)} />
            {/if}
            {#if agent}
              <Party caption="Agent" name={value(who, "Agent") || "Agent"} {exe} signature={value(who, "Signature")} detail={folder ? `in ${folder}` : named(exe)} />
            {/if}
            {#if changes}<dl class="facts change">{@render facts(what)}</dl>{/if}
            {#if other}
              <Party caption={kind === "confirm" ? "Server" : "Program"} name={program!} exe={programExe} detail={value(what, "Service") || named(programExe)} />
            {/if}
          </div>
        {/if}
        {#if page}
          <div id="page-block">
            <h2>Page</h2>
            <div class="card">{@render parts.address()}</div>
            <p id="page-state" class="quiet" role="status">{parts.problem || (parts.waiting
              ? "Finish in your browser, then choose Continue. This window closes if the server confirms the step."
              : page.wait
                ? "Clak opens it in your browser. When you're done there, come back and choose Continue."
                : "Clak opens it in your browser.")}</p>
          </div>
        {:else if fields}
          <div id="form-block">
            {@render parts.form()}
            <p id="form-error" class="field-error" role="alert">{parts.problem}</p>
          </div>
        {/if}
        {#if tools.length}
          <div id="tools-block">
            {#if kind === "call"}
              {@const tool = tools[0]!}
              <div class="card command-card">
                <button
                  class="plain command" type="button" title="Open the full command, arguments and changes"
                  onclick={() => void invoke("consent_command", { id }).catch(() => {})}
                ><span class="name ellipsis">{tool.name}</span>{#if tool.note}<span class="badge warn">{tool.note}</span>{/if}<EffectMark effect={tool.effect} /><span class="more">View details</span><Icon name="chevron" class="chevron" /></button>
                {#if request.arguments.length}
                  <dl class="facts arguments" aria-label="Command arguments">{@render facts(request.arguments)}</dl>
                {:else}
                  <div class="quiet no-args">No arguments</div>
                {/if}
              </div>
            {:else}
              <h2>{kind === "change" ? "Endpoints" : "Commands"}<span class="count">{tools.length}</span></h2>
              <Chips {tools} />
            {/if}
          </div>
        {/if}
        <!-- Everything the hub said, for whoever wants to check. -->
        {#if who.length || details.length}
          <details>
            <summary>Process and connection details</summary>
            <div class="details-body">
              {#if who.length}<dl class="facts">{@render facts(who)}</dl>{/if}
              {#if details.length}<dl class="facts">{@render facts(details)}</dl>{/if}
            </div>
          </details>
        {/if}
        {#if request.note}<p id="note" class="quiet">{request.note}</p>{/if}
      </div>
    </main>
    {#if request.choices?.scopes.length || request.choices?.always}
      <section id="decide" bind:this={decide}>
        {#if request.choices.scopes.length}
          <fieldset class="scope">
            <legend>Allow for</legend>
            {@render parts.scopes()}
          </fieldset>
        {/if}
        {@render parts.always()}
      </section>
    {/if}
    <footer bind:this={footer}>
      <div class="left">
        <span class="quiet">{#if waiting > 0}<span class="queue">{`${waiting} more · `}</span>{/if}<span id="countdown" class={{ urgent: left <= 15 }}>{left ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired"}</span></span>
        {@render parts.block()}
      </div>
      <div class="buttons">
        {@render parts.deny()}
        {@render parts.allow()}
      </div>
    </footer>
  {/snippet}
</Question>
