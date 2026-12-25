import assert from "node:assert/strict";
import { test } from "node:test";
import { heading, saveLabel } from "./words.ts";

const target = { id: "c1", name: "Notes", url: "https://x.test/mcp", command: null, oauth: false, stdio: false };
const added = { target: null, restricted: false };
const edited = { target, restricted: false };
const linked = { target, restricted: true };

test("the heading says what the window is for", () => {
  assert.equal(heading(added, true), "Add an MCP server");
  assert.equal(heading(edited, true), "Edit “Notes”");
  assert.equal(heading(linked, true), "Sign in to “Notes”");
  assert.equal(heading(linked, false), "Token for “Notes”");
});

test("the button says what saving does", () => {
  assert.equal(saveLabel(added, {}, false, false), "Add");
  assert.equal(saveLabel(added, { needs_sign_in: true, unencrypted: true }, false, false), "Sign in and add, unencrypted");
  assert.equal(saveLabel(edited, { needs_sign_in: true, unencrypted: true }, false, false), "Sign in and save");
  assert.equal(saveLabel(edited, {}, false, false), "Save");
  assert.equal(saveLabel(linked, { needs_sign_in: true }, false, false), "Sign in");
  assert.equal(saveLabel(linked, {}, false, true), "Update the token");
  assert.equal(saveLabel(linked, {}, false, false), "Remove the token");
  assert.equal(saveLabel(added, {}, true, false), "Add server");
  assert.equal(saveLabel(edited, {}, true, false), "Save");
  assert.equal(saveLabel(added, { missing: true, unencrypted: true }, true, false), "Save and retry");
});
