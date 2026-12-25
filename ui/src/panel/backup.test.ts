import assert from "node:assert/strict";
import { test } from "node:test";
import type { BackupItem } from "../lib/app-data.ts";
import { afterLocate, canTick, changeFor, from } from "./backup.ts";

test("turning backup on requires a folder and two matching passwords, editing one sends only that change", () => {
  const password = "abcdefgh";
  assert.equal(changeFor("on", "", "", ""), "Choose the folder the backups go to.");
  assert.equal(changeFor("on", "/backups", "short", ""), "The password must be at least 8 characters long.");
  assert.equal(changeFor("password", "", password, "other"), "The two passwords aren't the same.");
  assert.deepEqual(changeFor("on", "/backups", password, password), { folder: "/backups", password, enabled: true });
  assert.deepEqual(changeFor("folder", "/new", "", ""), { folder: "/new" });
  assert.deepEqual(changeFor("password", "/old", password, password), { password });
});

test("locating an app keeps the user's other ticks unless a row is no longer available", () => {
  const item = (id: string, state: BackupItem["state"], chosen = false): BackupItem =>
    ({ id, kind: "app", name: id, detail: "", state, chosen, locate: false, message: null });
  const items = [item("a", "here"), item("b", "warn"), item("c", "ready", true), item("d", "secret"),
    item("e", "blocked"), item("f", "ready", true)];
  assert.deepEqual(items.map(canTick), [false, true, true, true, false, true]);
  assert.deepEqual([...afterLocate(new Set(["a", "b", "d", "e", "gone"]), items, "f")], ["b", "d", "f"]);
});

test("backup origin leaves out unknown parts and uses the system's name", () => {
  const header = { created: 1, clak: "1.0", computer: "Demo", system: "macos" };
  assert.match(from(header), /^From Demo, macOS, .* · Clak 1.0$/);
  assert.doesNotMatch(from({ ...header, computer: "", system: "", clak: "" }), /From|Clak/);
});
