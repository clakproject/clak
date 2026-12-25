<!-- An endpoint, written by hand or touched up after an OpenAPI: method, path, command name,
     parameters and body. Modal over the APIs window. The parameters in braces in the path appear
     and disappear with it. A parameter that comes from an OpenAPI keeps its schema while the type
     stays the same; the whole body keeps its own while it stays JSON without fields. OK sends the
     endpoint back to the APIs window (editors.rs) and closes. -->
<script lang="ts">
  import { flushSync, onMount, tick } from "svelte";
  import Banner from "../dialog/Banner.svelte";
  import { Check } from "../dialog/check.svelte.ts";
  import Footer from "../dialog/Footer.svelte";
  import { oneLine, submits } from "../dialog/form.ts";
  import { fitToContent } from "../dialog/open.ts";
  import type { EndpointDraft } from "../lib/app-data.ts";
  import { errorText, invoke } from "../lib/backend.ts";
  import Icon from "../lib/components/Icon.svelte";
  import { bodyNote, followPath, nameFrom, parameter, wholeBody, written, type Parameter } from "./endpoint.ts";
  import ParameterRow from "./ParameterRow.svelte";

  let { draft }: { draft: EndpointDraft } = $props();

  // The window has one draft for as long as it lives: what follows starts from it.
  // svelte-ignore state_referenced_locally
  const initial = draft;
  const original = initial.endpoint;

  const startMethod = original ? original.method : "GET";
  let method = $state(initial.methods.includes(startMethod) ? startMethod : "");
  let path = $state(oneLine(original ? original.path : "/"));
  // A name equal to the automatic one stays automatic: it follows method and path.
  let name = $state(oneLine(original && original.name !== nameFrom(original.method, original.path) ? original.name : ""));
  let description = $state(oneLine(original?.description || ""));
  let parameters = $state.raw((original?.parameters || []).map((p) => parameter(p)));
  let body = $state<"" | "json" | "form">(original?.body === "json" || original?.body === "form" ? original.body : "");
  let bodyRequired = $state(!!original?.body_required);
  let error = $state("");
  let sending = $state(false);

  const endpoint = () => written({ name, method, path, description, parameters, body, bodyRequired }, original);
  const check = new Check(() => invoke("endpoint_check", { endpoint: endpoint() }));
  const checked = $derived(check.result);
  const sent = $derived(endpoint());
  const unnamed = $derived(parameters.some((p) => !p.name.trim()));
  const problem = $derived(checked.problem || (unnamed ? "A parameter has no name." : checked.problem));
  const disabled = $derived(sending || !!problem || checked.problem === undefined);

  let pathInput: HTMLInputElement;
  let table: HTMLDivElement;

  const changed = () => {
    error = "";
    sending = false;
    check.change();
  };
  const update = (key: number, patch: Partial<Parameter>) => {
    parameters = parameters.map((p) => (p.key === key ? { ...p, ...patch } : p));
    changed();
  };
  const remove = (key: number) => {
    parameters = parameters.filter((p) => p.key !== key);
    changed();
  };
  const add = () => {
    parameters = [...parameters, parameter(null, "", body ? "body" : "query")];
    changed();
    flushSync();
    [...table.querySelectorAll<HTMLInputElement>(".ed-param input.mono")].at(-1)?.focus();
  };

  const save = async () => {
    if (disabled) return;
    sending = true;
    try {
      await invoke("endpoint_done", { endpoint: endpoint() });
    } catch (e) {
      error = errorText(e);
      sending = false;
    }
  };
  const cancel = () => void invoke("editor_close");
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancel();
    // OK is the default button.
    else if (submits(e)) {
      e.preventDefault();
      void save();
    }
  };

  onMount(() => {
    void (async () => {
      await check.refresh();
      await tick();
      fitToContent();
      pathInput.focus();
      pathInput.setSelectionRange(pathInput.value.length, pathInput.value.length);
    })();
  });
</script>

<svelte:document onkeydown={keys} />

<div class="titlebar" data-tauri-drag-region></div>
<main class="ed-main">
  <h1 id="heading">{original ? `Edit “${original.name}”` : "Add an endpoint"}</h1>
  <p class="ed-intro">Use a path such as <span class="mono">{"/users/{id}"}</span>. Clak adds the parameters in braces below.</p>

  <div class="ed-line">
    <div class="ed-method-col">
      <label class="ed-label" for="method">Method</label>
      <select id="method" class="mono" bind:value={method} onchange={changed}>
        {#each initial.methods as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    </div>
    <div class="ed-grow">
      <label class="ed-label" for="path" title={"After the base URL. Parameters in braces: /users/{id}"}>Path</label>
      <input
        bind:this={pathInput} id="path" type="text" class="mono" maxlength="1024" spellcheck="false" placeholder={"/users/{id}"}
        bind:value={path} oninput={() => { parameters = followPath(parameters, path); changed(); }}
      >
    </div>
  </div>

  <div class="ed-line wide">
    <div class="ed-name-col">
      <label class="ed-label" for="name" title="What agents type after the API's command. Empty: made from method and path.">Command name<span class="ed-optional">{" · optional"}</span></label>
      <input id="name" type="text" class="mono" maxlength="64" spellcheck="false" placeholder={checked.auto || ""} bind:value={name} oninput={changed}>
    </div>
    <div class="ed-grow">
      <label class="ed-label" for="description" title="What agents read to decide when to use it">Description<span class="ed-optional">{" · optional"}</span></label>
      <input id="description" type="text" maxlength="1000" bind:value={description} oninput={changed}>
    </div>
  </div>

  <div class="ed-params-head">
    <h2>Parameters</h2>
    <button id="add" aria-label="Add a parameter" onclick={add}><Icon name="plus" />Parameter</button>
  </div>
  <div class="ed-group ed-params">
    <div id="params-head" class={["ed-param head", { hidden: parameters.length === 0 }]}>
      <span>Name</span><span>In</span><span>Type</span><span>Required</span><span>Description</span><span></span>
    </div>
    <div bind:this={table} id="params">
      {#each parameters as p (p.key)}
        <ParameterRow parameter={p} places={initial.places} types={initial.types} onchange={(patch) => update(p.key, patch)} onremove={() => remove(p.key)} />
      {/each}
    </div>
    <div id="no-params" class={["quiet", { hidden: parameters.length > 0 }]}>No parameters yet. Add one to pass a query, header or body field.</div>
  </div>

  <div class="ed-body-row">
    <div>
      <label class="ed-label" for="body">Request body</label>
      <select id="body" bind:value={body} onchange={changed}>
        <option value="">None</option>
        <option value="json">JSON</option>
        <option value="form">Form</option>
      </select>
    </div>
    <div>
      <label id="body-required-row" class={["ed-check", { hidden: !wholeBody(sent.body, sent.parameters) }]}><input id="body-required" type="checkbox" bind:checked={bodyRequired} onchange={changed}> Required</label>
      <div id="body-note" class="quiet ed-body-note">{bodyNote(sent.body, sent.parameters)}</div>
    </div>
  </div>

  <Banner tone="err" role="alert" class="ed-gap" text={error} />
</main>
<Footer {problem} save={original ? "Save endpoint" : "Add endpoint"} {disabled} oncancel={cancel} onsave={save} />
