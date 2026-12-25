import assert from "node:assert/strict";
import { test } from "node:test";
import { cliFrom, initials, runtime } from "./names.ts";

test("the initials are up to two letters, whatever the name", () => {
  const letters = (name: string) => initials(name).letters;
  assert.equal(letters("Claude Code"), "CC");
  assert.equal(letters("Codex"), "Co");
  assert.equal(letters("  gemini-cli "), "GC");
  assert.equal(letters("x"), "X");
  assert.equal(letters("élan vital 3"), "ÉV");
  assert.equal(letters("𝒜gent"), "𝒜g");
  assert.equal(letters("…"), "?");
  assert.equal(letters(""), "?");
});

test("the same name has the same color, one of the seven", () => {
  assert.equal(initials("Claude Code").hue, initials(" claude code").hue);
  for (const name of ["", "a", "Codex", "Claude Code", "日本語"]) assert.ok([1, 2, 3, 4, 5, 6, 7].includes(initials(name).hue));
});

test("a runtime is told by its executable, on any system", () => {
  assert.equal(runtime("C:\\Program Files\\Java\\bin\\javaw.exe"), "Java");
  assert.equal(runtime("/usr/bin/python3.12"), "Python");
  assert.equal(runtime("/opt/node"), "Node.js");
  assert.equal(runtime("/opt/nodes"), null);
  assert.equal(runtime(null), null);
});

test("the automatic command is short, plain and not one of clak's own", () => {
  assert.equal(cliFrom("Notion (work)"), "notion-work");
  assert.equal(cliFrom("Perché no?"), "perche-no");
  assert.equal(cliFrom("Settings"), "app-settings");
  assert.equal(cliFrom("日本"), "app");
  assert.equal(cliFrom("A name that is much-longer than that"), "a-name-that-is-much-long");
});
