<!-- Adding an MCP server, or changing one. It is a user's step in their own window: a link can
     only fill it in, never confirm it, and on an existing connector it can change only the
     sign-in. That's why, from a link, the button lights up after a moment and isn't the default
     one. With OAuth nothing is saved until the sign-in is finished. The checks and the saving are
     done by the app (editors.rs); the saved token doesn't come back here. A program (stdio) can be
     chosen only for a new server: of its saved variables, only the names arrive here.
     Like a WinUI ContentDialog on Windows, like an AppKit sheet on the Mac. -->
<script lang="ts">
  import { flushSync, onMount, tick } from "svelte";
  import Banner from "../dialog/Banner.svelte";
  import { Check } from "../dialog/check.svelte.ts";
  import Footer from "../dialog/Footer.svelte";
  import { oneLine } from "../dialog/form.ts";
  import { latest } from "../dialog/latest.ts";
  import { fitToContent } from "../dialog/open.ts";
  import type { ConnectorDraft, ConnectorForm } from "../lib/app-data.ts";
  import { errorText, invoke, listenHere } from "../lib/backend.ts";
  import Icon from "../lib/components/Icon.svelte";
  import Segmented from "../lib/components/Segmented.svelte";
  import { heading, saveLabel } from "./words.ts";

  let { draft }: { draft: ConnectorDraft } = $props();

  // The window has one draft for as long as it lives: what follows starts from it.
  // svelte-ignore state_referenced_locally
  const initial = draft;
  const target = initial.target;

  let name = $state(oneLine(initial.name));
  let command = $state(oneLine(initial.command));
  let url = $state(oneLine(initial.url));
  let launch = $state(oneLine(initial.launch));
  let env = $state("");
  let token = $state("");
  let clientId = $state("");
  let clientSecret = $state("");
  let oauth = $state(initial.oauth);
  let reauth = $state(initial.reauth);
  let drop = $state(false);
  let dropEnv = $state(false);
  let stdio = $state(initial.stdio);
  /// The token box is still the link's one (the token stays in the app).
  let linkToken = $state(initial.link_token);
  let armed = $state(initial.armed_in === 0);
  let busy = $state(false);
  let testing = $state(false);
  let probe = $state.raw<{ tone: "" | "ok" | "failed"; text: string }>({ tone: "", text: "" });
  let error = $state("");
  /// The step of the sign-in.
  let step = $state("");
  let signing = $state(false);
  const probes = latest();

  const form = (): ConnectorForm => ({
    name, command, url, oauth, token, link_token: linkToken, drop_token: drop, reauth,
    client_id: clientId, client_secret: clientSecret, stdio, launch, env, drop_env: dropEnv,
  });
  const check = new Check(() => invoke("connector_check", { form: form() }));
  const checked = $derived(check.result);
  const hasToken = () => token.trim().length > 0 || linkToken;
  const disabled = $derived(!armed || busy || !!checked.problem || checked.problem === undefined);
  // Only what changes the decision: an existing connector, and permissions starting over.
  const intro = $derived(initial.restricted ? "Already added: the link only updates its sign-in"
    : checked.permissions_restart ? "Agents will have to ask permission again" : "");

  let nameInput: HTMLInputElement;
  let urlInput: HTMLInputElement;
  let launchInput: HTMLInputElement;
  let tokenInput: HTMLInputElement;
  let footer: Footer;

  // Every change: the earlier test no longer counts, nor does the earlier error.
  const changed = () => {
    probes.skip();
    testing = false;
    probe = { tone: probe.tone, text: "" };
    error = "";
    check.change({ can_probe: false });
  };
  const kind = (value: "url" | "stdio") => {
    stdio = value === "stdio";
    check.forget();
    changed();
    flushSync();
    (stdio ? launchInput : urlInput).focus();
  };

  const test = async () => {
    const current = probes.next();
    testing = true;
    probe = { tone: "", text: "Testing…" };
    const result = await invoke("connector_probe", { form: form() })
      .catch((e) => ({ ok: false, message: errorText(e), sign_in: false }));
    if (!current()) return;
    testing = false;
    // A server that asks for sign-in, and no token written: sign-in is offered.
    if (!stdio && result.sign_in && !hasToken() && !oauth) {
      oauth = true;
      changed();
    }
    probe = { tone: result.ok ? "ok" : "failed", text: result.ok ? `✓ ${result.message}` : result.message };
  };

  const save = async () => {
    if (disabled) return;
    error = "";
    step = "";
    signing = !stdio && !!checked.needs_sign_in;
    busy = true;
    try {
      await invoke("connector_save", { form: form() });
      return; // saved: the window closes by itself
    } catch (e) {
      error = errorText(e);
    }
    busy = false;
    signing = false;
    void check.refresh();
  };

  // During sign-in, the first click stops the sign-in; the window stays.
  const cancel = () => void invoke(busy ? "editor_stop" : "editor_close");

  onMount(() => {
    void listenHere("connector-status", (text) => {
      if (busy) step = text;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      await check.refresh();
      await tick();
      fitToContent();
      if (!target && stdio && initial.launch) launchInput.focus();
      else if (!target && !initial.from_link) nameInput.focus();
      else if (!oauth && initial.restricted) tokenInput.focus();
      else footer.focusSave();

      // From a link, the button lights up after a moment: a click already under way doesn't find
      // it ready. Opened to sign in again, the sign-in starts right away.
      if (armed) {
        if (initial.sign_in && target) void save();
      } else {
        timer = setTimeout(() => {
          armed = true;
          void check.refresh();
        }, initial.armed_in);
      }
    })();
    return () => clearTimeout(timer);
  });
</script>

<svelte:document onkeydown={(e) => { if (e.key === "Escape") cancel(); }} />

<div class="titlebar" data-tauri-drag-region></div>
<main class="ed-main">
  <h1 id="heading">{heading(initial, oauth)}</h1>
  <p id="intro" class="ed-intro">{intro}</p>

  <Banner tone="info" class="ed-gap" title="Anyone can write a link. Nothing connects until you confirm." shown={initial.from_link} text="Check the name and address from this clak:// link before you connect." />

  <fieldset id="inputs" disabled={busy}>
    <Segmented
      class={initial.can_choose ? "ed-segmented ed-kind" : "ed-segmented ed-kind hidden"} label="Connection type"
      value={stdio ? "stdio" : "url"} onchange={kind}
      options={[
        { value: "url", text: "Address (HTTP)", title: "A server on the network, over HTTP" },
        { value: "stdio", text: "Local program (stdio)", title: "A program on this computer that Clak starts, over stdio" },
      ]}
    />

    <label class="ed-label first" for="name">Name</label>
    <input bind:this={nameInput} id="name" placeholder="Project notes" type="text" maxlength="40" spellcheck="false" readonly={initial.restricted} bind:value={name} oninput={changed}>

    <label class="ed-label" for="command" title="What agents type: clak &lt;command&gt; &lt;tool&gt;. Empty: made from the name.">Command name<span class="ed-optional">{" · optional"}</span></label>
    <div class="ed-prefix"><span>clak</span><input id="command" type="text" class="mono" maxlength="24" spellcheck="false" readonly={initial.restricted} placeholder={checked.auto || "Generated from the name"} bind:value={command} oninput={changed}></div>

    <div id="stdio-panel" class={{ hidden: !stdio }}>
      <label class="ed-label" for="launch" title="The program and its arguments, as in the server's docs. Quote an argument with spaces.">Launch command</label>
      <input bind:this={launchInput} id="launch" type="text" class="mono" maxlength="4096" spellcheck="false" placeholder="npx -y @scope/server --flag" bind:value={launch} oninput={changed}>
      <div id="program-line" class={["quiet ed-hint", { hidden: !(stdio && checked.program) }]}>File: <strong id="program" class="mono">{checked.program || ""}</strong></div>

      <label class="ed-label" for="env" title="One per line: NAME=value. Stored encrypted.">Environment variables<span class="ed-optional">{" · optional"}</span></label>
      <textarea id="env" class="mono" rows="3" spellcheck="false" autocomplete="off" disabled={dropEnv} placeholder={initial.env_names.length ? `Stored: ${initial.env_names.join(", ")} · type to replace` : "API_KEY=…"} bind:value={env} oninput={changed}></textarea>
      <div class="quiet ed-hint">Enter one NAME=value per line. Clak encrypts these values.</div>
      <label id="drop-env-row" class={["ed-check", { hidden: !(stdio && checked.keeps_env) }]}><input id="drop-env" type="checkbox" bind:checked={dropEnv} onchange={changed}> Remove the stored variables</label>

      <Banner
        tone="warn" class="ed-gap" shown={stdio && !!(checked.program_changes || checked.missing)}
        text={checked.missing
          ? "Program not found. Check the path or save now. Clak will retry automatically."
          : "Clak starts this program on this computer and retries if the app is closed."}
      />
    </div>

    <div id="url-panel" class={{ hidden: stdio }}>
      <label class="ed-label" for="url">MCP server address</label>
      <input bind:this={urlInput} id="url" placeholder="https://example.com/mcp" type="text" class="mono" maxlength="2048" spellcheck="false" readonly={initial.restricted} bind:value={url} oninput={changed}>
      <div id="host-line" class={["quiet ed-hint", { hidden: !checked.host }]}>Host: <strong id="host">{checked.host || ""}</strong></div>

      <Banner tone="warn" class="ed-gap" shown={!stdio && !!checked.unencrypted} text="HTTP sends the token without encryption." />

      <!-- svelte-ignore a11y_label_has_associated_control (a heading over the two choices) -->
      <label class="ed-label first">Authentication</label>
      <div class="ed-group">
        <section>
          <label class="ed-radio" title="Opens the sign-in page in your browser. The access is stored encrypted and renews itself.">
            <input id="mode-oauth" type="radio" name="mode" value={true} bind:group={oauth} onchange={changed}> Sign in with the service (OAuth)
          </label>
          <div id="oauth-panel" class={["ed-sub", { hidden: !oauth }]}>
            <label id="reauth-row" class={["ed-check first", { hidden: !checked.show_reauth }]} title="Opens the sign-in page again: for another account, or after a revoked access">
              <input id="reauth" type="checkbox" bind:checked={reauth} onchange={changed}> Sign in again
            </label>
            <details id="client" class="ed-expander ed-gap" title="Only for services without dynamic registration: create an OAuth app in the service's settings">
              <summary>OAuth client (optional)</summary>
              <div>
                <div class="quiet ed-redirect">Redirect URI <span class="mono">http://127.0.0.1/callback</span> (any port)</div>
                <label class="ed-label" for="client-id">Client ID</label>
                <input id="client-id" type="text" class="mono" maxlength="512" spellcheck="false" bind:value={clientId} oninput={changed}>
                <label class="ed-label" for="client-secret">Client secret (if it has one)</label>
                <input id="client-secret" type="password" autocomplete="off" bind:value={clientSecret}>
              </div>
            </details>
          </div>
        </section>
        <section>
          <label class="ed-radio"><input id="mode-token" type="radio" name="mode" value={false} bind:group={oauth} onchange={changed}> Access token, or none</label>
          <div id="token-panel" class={["ed-sub", { hidden: oauth }]}>
            <input
              bind:this={tokenInput} id="token" type="password" autocomplete="off" aria-label="Access token" disabled={drop}
              placeholder={checked.keeps_token ? "Stored · type to replace" : linkToken ? "••••••••••••" : ""}
              bind:value={token} oninput={() => { linkToken = false; changed(); }}
            >
            <div id="token-note" class="quiet ed-hint">{initial.link_token ? "From the link · stored encrypted" : checked.keeps_token ? "Empty keeps the stored one" : "Optional · stored encrypted"}</div>
            <label id="drop-row" class={["ed-check", { hidden: !checked.keeps_token }]}><input id="drop" type="checkbox" bind:checked={drop} onchange={changed}> Remove the stored token</label>
          </div>
        </section>
      </div>
    </div>

    <div class="ed-probe">
      <button id="probe" title="Connects to the server and asks for its list of commands, without saving anything." disabled={busy || testing || !checked.can_probe} onclick={test}><Icon name="test" />Test connection</button>
      <span id="probe-result" role="status" class={probe.tone}>{probe.text}</span>
    </div>
  </fieldset>

  <Banner tone="info" role="status" class="ed-gap" shown={signing} text={step} />
  <Banner tone="err" role="alert" class="ed-gap" text={error} />
</main>
<Footer
  bind:this={footer} problem={checked.problem} cancel={busy ? "Stop" : "Cancel"}
  save={saveLabel(initial, checked, stdio, hasToken())} {disabled} oncancel={cancel} onsave={save}
/>
