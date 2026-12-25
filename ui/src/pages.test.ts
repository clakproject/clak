// What the pages load is there: for a style sheet that isn't, the build only warns.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

const ui = join(import.meta.dirname, "..");
const pages = [...readdirSync(ui).filter((file) => file.endsWith(".html")), "daemon/index.html"];

for (const page of pages) {
  test(`${page} loads files that exist`, () => {
    const loaded = [...readFileSync(join(ui, page), "utf8").matchAll(/(?:src|href)="([^"]+)"/g)].map(([, file]) => file!);
    assert.ok(loaded.some((file) => file.endsWith("main.ts")));
    for (const file of loaded) assert.ok(existsSync(join(ui, dirname(page), file)), file);
  });
}
