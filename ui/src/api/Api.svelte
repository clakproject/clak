<!-- A REST API: on the left the service (from an OpenAPI or by hand, and how it signs in), on the
     right its endpoints, to choose, change, add. From an OpenAPI document, which fills in
     everything, or by hand, one endpoint at a time (the endpoint dialog); in both, endpoints can
     be added, changed and removed before saving. With OAuth nothing is saved until the sign-in
     is finished. Checks and saving are done by the app (editors.rs); the saved secret doesn't
     come back here. -->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import Banner from "../dialog/Banner.svelte";
  import { Check } from "../dialog/check.svelte.ts";
  import Footer from "../dialog/Footer.svelte";
  import { oneLine, submits } from "../dialog/form.ts";
  import { Saving } from "../dialog/saving.svelte.ts";
  import type { ApiDraft, ApiEndpoint, ApiForm, ApiImport } from "../lib/app-data.ts";
  import { errorText, invoke, listenHere } from "../lib/backend.ts";
  import Icon from "../lib/components/Icon.svelte";
  import Segmented from "../lib/components/Segmented.svelte";
  import { plural } from "../lib/names.ts";
  import { describedBy, KINDS, matches, reread, row, saveLabel, serviceOf, type Row } from "./api.ts";
  import EndpointRow from "./EndpointRow.svelte";

  let { draft }: { draft: ApiDraft } = $props();

  // The window has one draft for as long as it lives: what follows starts from it.
  // svelte-ignore state_referenced_locally
  const initial = draft;
  const target = initial.target;

  let service = $state(serviceOf(initial));
  const kind = $derived(service.auth.kind);

  /// What the OpenAPI field holds, and the document the endpoints were read from.
  let address = $state(oneLine(target?.source || ""));
  let source = $state(target ? target.source : null);
  let fromOpenApi = $state(!target || !!target.source);
  let result = $state.raw<{ text: string; failed: boolean } | null>(null);
  let skipped = $state.raw<string[]>([]);
  /// The last document read: another one may write over what it wrote.
  let imported: ApiImport | undefined;

  let rows = $state.raw<Row[]>(target ? target.endpoints.map((e) => row(e, true)) : []);
  let filter = $state("");
  // The row marked in the list is the last focused one, as of the last change to the list.
  let focused = 0;
  let marked = $state(0);
  const mark = () => (marked = focused);

  let loading = $state(false);
  const saving = new Saving();

  const isOAuth = $derived(kind === "oauth" || kind === "oauth-app");
  const busy = $derived(loading || saving.busy);
  const filterText = $derived(filter.trim().toLowerCase());
  const shown = $derived(rows.filter((r) => matches(r, filterText)));
  const included = $derived(rows.filter((r) => r.include).length);

  const form = (): ApiForm => ({
    ...$state.snapshot(service),
    endpoints: rows.filter((r) => r.include).map((r) => r.endpoint),
    source: fromOpenApi || target ? source : null,
  });
  // Large API documents need only one check after each pause.
  const check = new Check(() => invoke("api_check", { form: form() }), 80);
  const checked = $derived(check.result);
  const disabled = $derived(busy || !!checked.problem || checked.problem === undefined);

  let nameInput: HTMLInputElement;
  let addressInput: HTMLInputElement;
  let list: HTMLDivElement;

  const changed = () => {
    saving.error = "";
    check.change();
  };

  // --- the endpoints -------------------------------------------------------------

  const include = (chosen: Row[], on: boolean) => {
    const ids = new Set(chosen.map((r) => r.id));
    rows = rows.map((r) => (ids.has(r.id) ? { ...r, include: on } : r));
    changed();
  };
  const checkShown = (on: boolean) => {
    mark();
    include(shown, on);
  };
  const remove = (gone: Row) => {
    rows = rows.filter((r) => r.id !== gone.id);
    mark();
    changed();
  };
  /// The endpoint dialog, modal: the result arrives as an event, with the row.
  const edit = (r: Row | null) => {
    const taken = rows.filter((x) => x.id !== r?.id).map((x) => x.endpoint.name);
    invoke("endpoint_open", { endpoint: r ? r.endpoint : null, taken, tag: r ? r.id : 0 })
      .catch((e) => (saving.error = errorText(e)));
  };
  const take = async (tag: number, endpoint: ApiEndpoint) => {
    if (rows.some((r) => r.id === tag)) {
      rows = rows.map((r) => (r.id === tag ? { ...r, endpoint, include: true } : r));
      focused = tag;
    } else {
      const added = row(endpoint, true);
      rows = [...rows, added];
      focused = added.id;
    }
    mark();
    changed();
    await tick();
    list.querySelector(".ed-ep.selected")?.scrollIntoView({ block: "nearest" });
  };

  // --- the OpenAPI document ------------------------------------------------------

  /// When adding, the document fills the window. When re-reading an existing API's, only the
  /// endpoints.
  const apply = (doc: ApiImport, from: string) => {
    source = from;
    if (!target) {
      service = describedBy(doc, service, imported);
      rows = doc.endpoints.map((e) => row(e, true));
    } else {
      if (!service.base_url.trim() && doc.base_url) service.base_url = oneLine(doc.base_url);
      rows = reread(rows, doc.endpoints);
    }
    imported = doc;
    result = {
      text: `${doc.version} · ${plural(doc.endpoints.length, "endpoint", "endpoints")}`
        + (doc.base_url ? "" : " · no base URL: write it below"),
      failed: false,
    };
    skipped = doc.skipped;
    mark();
  };

  const load = async () => {
    const from = address.trim();
    if (busy || !from) return;
    loading = true;
    result = null;
    try {
      apply(await invoke("api_import", { source: from }), from);
    } catch (e) {
      const text = errorText(e);
      if (text) result = { text, failed: true };
    }
    loading = false;
    changed();
  };
  const browse = async () => {
    const path = await invoke("api_browse");
    if (!path) return;
    address = oneLine(path);
    void load();
  };

  // --- saving --------------------------------------------------------------------

  const save = () => {
    if (!disabled) void saving.run(() => invoke("api_save", { form: form() }), !!checked.needs_sign_in);
  };

  const cancel = () => saving.cancel(loading);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancel();
    // Save is the default button.
    else if (submits(e) && (e.target as Element).id !== "filter") {
      e.preventDefault();
      save();
    }
  };

  onMount(() => {
    void listenHere("endpoint-result", ({ tag, endpoint }) => {
      if (endpoint) void take(tag, endpoint);
    });
    saving.start("api-status");
    void (async () => {
      await check.refresh();
      await tick();
      void invoke("editor_fit", {});
      (target ? nameInput : addressInput).focus();
      // Opened to sign in again: the sign-in starts right away.
      if (initial.sign_in && target) save();
    })();
  });
</script>

<svelte:document onkeydown={keys} />

<div class="titlebar" data-tauri-drag-region></div>
<main class="ed-main">
  <div class="ed-api">
    <!-- ============================================ the service -->
    <fieldset id="inputs" class="ed-left" disabled={saving.busy}>
      <h1 id="heading">{target ? `Edit “${target.name}”` : "Add a REST API"}</h1>
      <p id="intro" class="ed-intro">{checked.permissions_restart ? "Agents will have to ask permission again" : ""}</p>

      <Segmented
        class={target ? "ed-segmented hidden" : "ed-segmented"} label="API setup" value={fromOpenApi ? "openapi" : "manual"}
        onchange={(value) => { fromOpenApi = value === "openapi"; changed(); }}
        options={[{ value: "openapi", text: "From OpenAPI", icon: "link" }, { value: "manual", text: "Manual", icon: "edit" }]}
      />

      <div id="source-panel" class={{ hidden: !(fromOpenApi || target?.source) }}>
        <label class="ed-label first" for="source" title="The OpenAPI 3 or Swagger 2 document, JSON or YAML: an address or a file">OpenAPI document</label>
        <div class="ed-source">
          <input
            bind:this={addressInput} id="source" type="text" class="mono" maxlength="2048" spellcheck="false" placeholder="Document URL or file"
            bind:value={address} oninput={() => (result = null)}
            onkeydown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.stopPropagation();
              void load();
            }}
          >
          <button id="browse" class="ed-browse" title="Open a file" aria-label="Open a file" disabled={busy} onclick={browse}><Icon name="folder" /></button>
          <button id="load" title="Reads the document and fills in everything" disabled={busy || !address.trim()} onclick={load}>{loading ? "Loading…" : target ? "Reload" : "Load"}</button>
        </div>
        <div id="source-result" class={["quiet ed-hint ed-source-result", { err: result?.failed }]}>{result?.text ?? ""}</div>
      </div>

      <label class="ed-label first" for="name">Name</label>
      <input bind:this={nameInput} id="name" placeholder="Weather" type="text" maxlength="40" spellcheck="false" bind:value={service.name} oninput={changed}>

      <label class="ed-label" for="command" title="What agents type: clak &lt;command&gt; &lt;endpoint&gt;. Empty: made from the name.">Command name<span class="ed-optional">{" · optional"}</span></label>
      <div class="ed-prefix"><span>clak</span><input id="command" type="text" class="mono" maxlength="24" spellcheck="false" placeholder={checked.auto || "Generated from the name"} bind:value={service.command} oninput={changed}></div>

      <label class="ed-label" for="url">Base URL</label>
      <input id="url" type="text" class="mono" maxlength="2048" spellcheck="false" placeholder="https://api.example.com/v1" bind:value={service.base_url} oninput={changed}>
      <Banner tone="warn" class="ed-gap" shown={!!checked.unencrypted} text="HTTP sends the key without encryption." />

      <label class="ed-label first" for="auth">Authentication</label>
      <select id="auth" bind:value={service.auth.kind} onchange={changed}>
        {#each KINDS as [value, text] (value)}
          <option {value}>{text}</option>
        {/each}
      </select>

      <div id="oauth-panel" class={{ hidden: !isOAuth }}>
        <div id="authorize-panel" class={{ hidden: kind !== "oauth" }}>
          <label class="ed-label" for="authorize-url">Sign-in address</label>
          <input id="authorize-url" type="text" class="mono" maxlength="2048" spellcheck="false" placeholder="https://…/oauth/authorize" bind:value={service.auth.authorization_url} oninput={changed}>
        </div>
        <label class="ed-label" for="token-url">Token address</label>
        <input id="token-url" type="text" class="mono" maxlength="2048" spellcheck="false" placeholder="https://…/oauth/token" bind:value={service.auth.token_url} oninput={changed}>
        <label class="ed-label" for="scope" title="Separated by spaces, as the service names them">Scopes<span class="ed-optional">{" · optional"}</span></label>
        <input id="scope" type="text" class="mono" maxlength="2048" spellcheck="false" bind:value={service.auth.scope} oninput={changed}>
        <label class="ed-label" for="client-id" title="Of the OAuth app you created in the service's developer settings">Client ID</label>
        <input id="client-id" type="text" class="mono" maxlength="512" spellcheck="false" bind:value={service.auth.client_id} oninput={changed}>
        <label id="client-secret-label" class="ed-label" for="client-secret">{kind === "oauth-app" ? "Client secret" : "Client secret (if it has one)"}</label>
        <input id="client-secret" type="password" autocomplete="off" placeholder={checked.has_client_secret ? "Stored · type to replace" : ""} bind:value={service.client_secret} oninput={changed}>
        <div id="redirect" class={["quiet ed-hint", { hidden: kind !== "oauth" }]}>Redirect URI <span class="mono">http://127.0.0.1/callback</span> (any port)</div>
        <label id="reauth-row" class={["ed-check", { hidden: !checked.show_reauth }]} title="Opens the sign-in page again: for another account, or after a revoked access">
          <input id="reauth" type="checkbox" bind:checked={service.reauth} onchange={changed}> Sign in again
        </label>
        <Banner tone="info" role="status" class="ed-gap" shown={saving.signing} text={saving.step} />
      </div>

      <div id="auth-name-panel" class={{ hidden: !(kind === "header" || kind === "query" || kind === "basic") }}>
        <label id="auth-name-label" class="ed-label" for="auth-name">{kind === "header" ? "Header" : kind === "query" ? "Parameter" : "User"}</label>
        <input id="auth-name" type="text" class="mono" maxlength="128" spellcheck="false" placeholder={kind === "header" ? "X-API-Key" : kind === "query" ? "api_key" : ""} bind:value={service.auth.name} oninput={changed}>
      </div>
      <div id="secret-panel" class={{ hidden: kind === "none" || isOAuth }}>
        <label id="secret-label" class="ed-label" for="secret">{kind === "bearer" ? "Token" : kind === "basic" ? "Password" : "Key"}</label>
        <input id="secret" type="password" autocomplete="off" disabled={service.drop_secret && !!checked.keeps_secret} placeholder={checked.keeps_secret ? "Stored · type to replace" : ""} bind:value={service.secret} oninput={changed}>
        <div id="secret-note" class="quiet ed-hint">{checked.keeps_secret ? "Empty keeps the stored one" : "Stored encrypted"}</div>
        <label id="drop-row" class={["ed-check", { hidden: !checked.keeps_secret }]}><input id="drop" type="checkbox" bind:checked={service.drop_secret} onchange={changed}> Remove the stored one</label>
      </div>
    </fieldset>

    <div class="ed-divider"></div>

    <!-- ============================================ the endpoints -->
    <div class="ed-right">
      <div class="ed-endpoints-head">
        <h2 class="ed-section">Endpoints <span id="count" class="count">{rows.length === included ? `${included}` : `${included} of ${rows.length}`}</span></h2>
        <button id="add-endpoint" aria-label="Add an endpoint" onclick={() => edit(null)}><Icon name="plus" />Add endpoint…</button>
      </div>
      <div id="filter-row" class={["ed-filter", { hidden: !(rows.length > 1 || filterText) }]}>
        <input id="filter" type="text" placeholder="Filter by method, path or name" aria-label="Filter endpoints" spellcheck="false" bind:value={filter} oninput={mark}>
        <button id="all" class="link" title="Check the visible endpoints" onclick={() => checkShown(true)}>Select all</button>
        <button id="none" class="link" title="Uncheck the visible endpoints" onclick={() => checkShown(false)}>Clear</button>
      </div>
      <div bind:this={list} id="list" class="ed-endpoint-list" role="listbox" aria-label="Endpoints" aria-multiselectable="true">
        {#each shown as r (r.id)}
          <EndpointRow
            row={r} selected={r.id === marked} onfocus={() => (focused = r.id)} oninclude={(on) => include([r], on)}
            onedit={() => edit(r)} onremove={() => remove(r)}
          />
        {:else}
          <div class="ed-none">
            <Icon name="api" />
            <strong>{rows.length ? "No matching endpoints" : "No endpoints yet"}</strong>
            <span class="quiet">{rows.length ? "Try a different filter." : "Load an OpenAPI document or add an endpoint. Each selected endpoint becomes a command."}</span>
          </div>
        {/each}
      </div>
      <Banner
        tone="info" class="ed-gap" shown={skipped.length > 0}
        title={skipped.slice(0, 40).join("\n") + (skipped.length > 40 ? "\n…" : "")}
        text={skipped.length ? `${plural(skipped.length, "endpoint", "endpoints")} left out` : ""}
      />
    </div>
  </div>
</main>
<Footer
  problem={checked.problem} cancel={saving.signing ? "Stop" : "Cancel"} save={saveLabel(!target, kind, checked)}
  {disabled} oncancel={cancel} onsave={save}
>
  <Banner tone="err" role="alert" text={saving.error} />
</Footer>
