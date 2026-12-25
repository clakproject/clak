<!-- A question of the hub's, for the app's window and for the page of clak-daemon. Here is what
     must hold wherever it is asked: the buttons work a moment after it comes in sight, and again
     after its page was opened, here or elsewhere; only a click answers, never Enter in a field, and
     only if its press began while the button worked; one answer goes; none once it has expired.
     The parts come from here, and whoever shows it lays them out.

     All that agents, programs and servers say is text, their address too: the only link is the
     button of a page that opens it itself (`link`). -->
<script lang="ts" module>
  import type { Snippet } from "svelte";
  import { presses } from "../press.ts";

  const beganHere = presses(window);

  export interface Parts {
    /// A server's page: its address, whole, with the site set apart.
    address: Snippet;
    /// A server's form.
    form: Snippet;
    /// How far a yes goes, one label each.
    scopes: Snippet;
    always: Snippet;
    allow: Snippet;
    deny: Snippet;
    /// Apart from `deny`: it closes the program to the agent.
    block: Snippet;
    /// The seconds left to answer.
    left: number;
    /// The page was opened: the command waits for the user to finish there.
    waiting: boolean;
    /// Why the last answer didn't go, when it isn't about a field.
    problem: string;
  }
</script>

<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import type { ConsentScope } from "../hub-data.ts";
  import { contentOf, halfway, labels, rowOf, type Answer, type Outcome, type QuestionData } from "./answer.ts";
  import Field from "./Field.svelte";

  interface Props {
    question: QuestionData;
    /// When it last came in sight; null until then.
    seen: number | null;
    /// Until when an answer counts, by this computer's clock (`Date.now()`).
    deadline: number;
    /// It is moving on screen, on its own: a click may be meant for what was there before. The
    /// buttons look off and don't answer, but keep the focus.
    moving?: boolean;
    /// The moment before the buttons work, in milliseconds.
    arming: number;
    /// Its page was opened, also from elsewhere: it can say so later.
    opened?: boolean;
    /// The page opens from a link, in a tab of its own; otherwise whoever gets "open" opens it.
    link?: boolean;
    /// Sends the answer. It never rejects.
    send: (answer: Answer) => Promise<Outcome>;
    layout: Snippet<[Parts]>;
  }
  let { question, seen, deadline, moving = false, arming, opened = false, link = false, send, layout }: Props = $props();

  // As it was when it was first shown: the answer is to what the user read.
  const asked = untrack(() => question);
  const { page, choices } = asked;

  let rows = $state((asked.form?.fields ?? []).map(rowOf));
  // The narrowest.
  const FIRST = choices?.scopes[0]?.value ?? "once";
  let scope = $state<ConsentScope>(FIRST);
  // Never ticked from the start.
  let ticked = $state(false);
  let waiting = $state(false);
  let armed = $state(false);
  let answered = $state(false);
  let problem = $state("");
  let fields = $state<HTMLElement>();
  const drawn: Field[] = $state([]);

  let now = $state(Date.now());
  $effect(() => {
    const clock = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(clock);
  });
  const left = $derived(Math.max(0, Math.ceil((deadline - now) / 1000)));

  const locked = $derived(!armed || answered || left <= 0);
  const works = $derived(!locked && !moving);
  let since = Infinity;
  $effect.pre(() => {
    since = works ? performance.now() : Infinity;
  });
  /// Whether a click is an answer: the whole press while the button worked, and before the
  /// deadline, that the clock above sees a moment late. Otherwise nothing happens, link included.
  function counts(click: MouseEvent): boolean {
    if (works && Date.now() < deadline && beganHere(click, since)) return true;
    click.preventDefault();
    return false;
  }
  const says = $derived(labels(asked, scope, waiting));

  let timer: ReturnType<typeof setTimeout> | undefined;
  function arm(): void {
    armed = false;
    clearTimeout(timer);
    timer = setTimeout(() => (armed = true), arming);
  }
  $effect.pre(() => {
    if (opened) waiting = true;
  });
  // "Continue" takes the place of "Open": a second click meant for that one doesn't say the user
  // is done.
  $effect.pre(() => {
    void waiting;
    if (seen !== null) untrack(arm);
  });
  onDestroy(() => clearTimeout(timer));

  async function give(answer: Answer): Promise<void> {
    if (locked) return;
    answered = true;
    problem = "";
    const outcome = await send(answer);
    if (outcome === "done") return;
    answered = false;
    if (outcome === "waits") {
      waiting = true;
      return;
    }
    if (outcome === "again") {
      // What was typed in a form stays: it isn't a permission.
      scope = FIRST;
      ticked = false;
      arm();
      return;
    }
    for (const row of rows) row.error = outcome.fields.find((wrong) => wrong.field === row.field.name)?.message ?? "";
    if (!rows.some((row) => row.error)) {
      problem = outcome.error;
      return;
    }
    void focusWrong();
  }
  async function focusWrong(): Promise<void> {
    await tick();
    fields?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  function yes(click: MouseEvent): void {
    if (!counts(click)) return;
    if (page && !waiting) void give({ action: "open" });
    else if (page || asked.form) {
      const unfinished = rows.filter((_, i) => drawn[i]?.isHalfway());
      if (unfinished.length) {
        // Sent like this, a required field would seem empty and an optional one would be left out.
        for (const row of unfinished) row.error = halfway(row.field);
        void focusWrong();
      } else void give({ action: "accept", content: rows.length ? contentOf(rows) : undefined });
    } else void give({ allow: true, always: !!choices?.always && ticked, scope, block: false });
  }
  /// A choice doesn't change under a click meant for something else either.
  const still = (click: MouseEvent) => {
    if (moving) click.preventDefault();
  };
  function refuse(click: MouseEvent, block = false): void {
    if (!counts(click)) return;
    if (page || asked.form) void give({ action: "decline" });
    else void give({ allow: false, always: false, scope, block });
  }
</script>

{#snippet address()}
  {#if page}<div class="address selectable"><span class="address-part">{page.before}</span><strong class="address-host">{page.host}</strong><span class="address-part">{page.after}</span></div>{/if}
{/snippet}

{#snippet form()}
  <div class="form" bind:this={fields}>
    {#each rows as row, i (row.field.name)}
      <Field bind:this={drawn[i]} field={row.field} bind:value={row.value} bind:error={row.error} disabled={locked} />
    {/each}
  </div>
{/snippet}

{#snippet scopes()}
  {#each choices?.scopes ?? [] as choice (choice.value)}
    <label><input type="radio" name={`scope-${asked.id}`} value={choice.value} bind:group={scope} disabled={locked} aria-disabled={moving || undefined} onclick={still}><span>{choice.label}</span></label>
  {/each}
{/snippet}

{#snippet always()}
  {#if choices?.always}<label class="always"><input type="checkbox" bind:checked={ticked} disabled={locked} aria-disabled={moving || undefined} onclick={still}><span>{choices.always}</span></label>{/if}
{/snippet}

{#snippet allow()}
  {#if link && page && !waiting}
    <a
      class={["button accent", !works && "disabled"]} href={page.url} target="_blank" rel="noopener noreferrer"
      onclick={yes}>{says.yes}</a>
  {:else}
    <button class="accent" type="button" disabled={locked} aria-disabled={moving || undefined} onclick={yes}>{says.yes}</button>
  {/if}
{/snippet}

{#snippet deny()}
  <button class="deny" type="button" disabled={locked} aria-disabled={moving || undefined} onclick={(e) => refuse(e)}>{says.no}</button>
{/snippet}

{#snippet block()}
  {#if choices?.block}<button class="link danger" type="button" disabled={locked} aria-disabled={moving || undefined} onclick={(e) => refuse(e, true)}>{choices.block}</button>{/if}
{/snippet}

{@render layout({ address, form, scopes, always, allow, deny, block, left, waiting, problem })}
