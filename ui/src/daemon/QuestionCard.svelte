<!-- A question, as a card of the page. How it is answered is in Question.svelte; here is where its
     parts go. A server's page opens from a link, in a tab of its own, which the browser keeps
     apart from this one. -->
<script lang="ts">
  import { untrack } from "svelte";
  import EffectMark from "../lib/components/EffectMark.svelte";
  import { destructive, type Answer, type Outcome } from "../lib/question/answer.ts";
  import Question from "../lib/question/Question.svelte";
  import Lines from "./Lines.svelte";
  import { Place } from "./place.svelte.ts";
  import type { PageQuestion } from "./server.ts";

  let { question, deadline, send, wanted }: {
    question: PageQuestion;
    /// By this computer's clock (`Date.now()`).
    deadline: number;
    send: (question: PageQuestion, answer: Answer) => Promise<Outcome>;
    /// The one the page's address points to.
    wanted: boolean;
  } = $props();

  // A tap meant for something else doesn't answer. A command asks often: the wait is shorter.
  const ARMING = 1000, CALL_ARMING = 500;

  // On screen from the start, unlike the app's windows.
  const seen = Date.now();
  const { page, form, choices } = untrack(() => question);
  const arming = choices?.scopes.length ? CALL_ARMING : ARMING;
  // The one above was answered, or a line came: this card waits again where it stopped.
  const place = new Place(arming);
  const danger = untrack(() => destructive(question));

  const show = (card: HTMLElement) => {
    if (wanted) card.scrollIntoView({ block: "center" });
  };
</script>

{#snippet time(left: number)}<p class="meta">{left ? `Expires in ${left} s` : "Expired"}</p>{/snippet}

<div class={["card", wanted && "focus"]} id={`q-${question.id}`} {@attach show} {@attach place.watch}>
  <Question
    {question} {seen} {deadline} moving={place.moving} {arming} opened={question.opened} link
    send={(answer) => send(question, answer)}
  >
    {#snippet layout(parts)}
      {#if form || page}
        <p class="title">{question.title}</p>
        <Lines lines={question.who} />
        <Lines lines={question.what} />
        {#if question.warning}<p class="notice warn">{question.warning}</p>{/if}
        <p class="question">{question.question}</p>
        {#if page}
          {@render parts.address()}
          <p class="note" role="status">{parts.waiting
            ? "Finish in the other tab, then choose Continue. This request closes if the server confirms the step."
            : page.wait
              ? "It opens in a new tab. When you're done there, come back here and choose Continue."
              : "It opens in a new tab."}</p>
        {:else if form?.fields.length}
          {@render parts.form()}
        {/if}
        <p class="field-error" role="alert">{parts.problem}</p>
        {#if question.note}<p class="note">{question.note}</p>{/if}
        <div class="row"><div class="actions">{@render parts.allow()}{@render parts.deny()}</div>{@render time(parts.left)}</div>
      {:else}
        <p class="title">{question.question || question.title}</p>
        {#if question.warning}<p class="notice warn">{question.warning}</p>{/if}
        {#if danger}<p class="notice err">{danger}</p>{/if}
        <Lines lines={question.who} />
        <Lines lines={question.what} />
        {#if question.tools.length}
          <ul class="tools">
            {#each question.tools as tool}
              <li>{tool.note ? `${tool.name} (${tool.note})` : tool.name}{#if tool.effect}{" "}<EffectMark effect={tool.effect} />{/if}{tool.description ? ` — ${tool.description}` : ""}<Lines lines={tool.changes} /></li>
            {/each}
          </ul>
        {/if}
        {#if question.arguments.length}<strong>Command arguments</strong><Lines lines={question.arguments} />{/if}
        {#if question.note}<p class="note">{question.note}</p>{/if}
        {#if choices?.scopes.length}<fieldset class="scopes"><legend>Allow for</legend>{@render parts.scopes()}</fieldset>{/if}
        {@render parts.always()}
        <div class="row"><div class="actions">{@render parts.allow()}{@render parts.deny()}</div>{@render time(parts.left)}</div>
        {#if choices?.block}<div class="block-row">{@render parts.block()}</div>{/if}
      {/if}
    {/snippet}
  </Question>
</div>
