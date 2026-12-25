<!-- A field of a server's form: its label, its control, what it is for, and what is wrong
     with it, until the user edits it. The attributes that check (`required`, `min`, `max`,
     `maxlength`, `type`) only help who types. -->
<script lang="ts">
  import type { FormField } from "../hub-data.ts";
  import type { Value } from "./answer.ts";

  let { field, value = $bindable(), error = $bindable(), disabled }: { field: FormField; value: Value; error: string; disabled: boolean } = $props();

  const id = $props.id();
  const TYPES: Record<string, string> = { email: "email", uri: "url", date: "date", "date-time": "datetime-local" };

  const control = $derived({
    disabled,
    "aria-describedby": field.description ? `${id}-hint ${id}-error` : `${id}-error`,
    "aria-invalid": error ? ("true" as const) : undefined,
  });
  const chosen = $derived(Array.isArray(value) ? value : []);
  const text = $derived(typeof value === "string" ? value : "");

  let typed: HTMLInputElement | HTMLTextAreaElement | undefined;
  /// Whether it holds something that isn't a value yet. Asked when the form goes: the browser says
  /// nothing while a date is half written.
  export const isHalfway = (): boolean => typed?.validity.badInput ?? false;

  /// What the control shows is what goes: the browser leaves out what it can't show of a default,
  /// such as a line break or a date written as 2026-1-5.
  const shown = (node: HTMLInputElement | HTMLTextAreaElement) => {
    typed = node;
    value = node.value;
  };
  const type = (e: { currentTarget: { value: string } }) => {
    value = e.currentTarget.value;
  };
</script>

{#snippet optional()}{#if !field.required}<span class="field-optional">{" (optional)"}</span>{/if}{/snippet}
{#snippet label()}<label class="field-label" for={id}>{field.title}{@render optional()}</label>{/snippet}

<div class={["field", error && "wrong"]} oninput={() => (error = "")}>
  {#if field.kind === "boolean"}
    <label class="field-check"><input type="checkbox" {id} {...control} checked={value === true} onchange={(e) => (value = e.currentTarget.checked)}><span>{field.title}</span></label>
  {:else if field.kind === "choice" && field.required && field.options.length <= 5}
    <div class="field-label">{field.title}</div>
    <div class="field-options" role="radiogroup" aria-label={field.title} aria-required="true">
      {#each field.options as option (option.value)}
        <label class="field-check"><input type="radio" name={`${id}-choice`} value={option.value} {...control} checked={value === option.value} onchange={() => (value = option.value)}><span>{option.label}</span></label>
      {/each}
    </div>
  {:else if field.kind === "choice"}
    {@render label()}
    <select {id} {...control} required={field.required} onchange={type}>
      <option value="" selected={!value}>{field.required ? "Choose…" : "—"}</option>
      {#each field.options as option (option.value)}
        <option value={option.value} selected={value === option.value}>{option.label}</option>
      {/each}
    </select>
  {:else if field.kind === "choices"}
    <div class="field-label">{field.title}{@render optional()}</div>
    <div class="field-options many" role="group" aria-label={field.title}>
      {#each field.options as option (option.value)}
        <label class="field-check"><input
          type="checkbox" value={option.value} {...control} checked={chosen.includes(option.value)}
          onchange={(e) => {
            const on = e.currentTarget.checked;
            value = field.options.map((o) => o.value).filter((v) => (v === option.value ? on : chosen.includes(v)));
          }}><span>{option.label}</span></label>
      {/each}
    </div>
  {:else if field.kind === "number"}
    {@render label()}
    <input
      type="number" {id} {...control} required={field.required} value={text} oninput={type} {@attach shown}
      step={field.integer ? "1" : "any"} inputmode={field.integer ? "numeric" : "decimal"} min={field.minimum} max={field.maximum}>
  {:else}
    {@const kind = TYPES[field.format ?? ""] ?? "text"}
    {@render label()}
    {#if kind === "text" && field.max_length > 200}
      <textarea {id} {...control} required={field.required} rows="3" maxlength={field.max_length} value={text} oninput={type} {@attach shown}></textarea>
    {:else}
      <input type={kind} {id} {...control} required={field.required} spellcheck="false" maxlength={field.max_length || undefined} value={text} oninput={type} {@attach shown}>
    {/if}
  {/if}
  {#if field.description}<div id={`${id}-hint`} class="field-hint">{field.description}</div>{/if}
  <div id={`${id}-error`} class="field-error">{error}</div>
</div>
