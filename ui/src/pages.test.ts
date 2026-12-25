// What the pages load is there: for a style sheet that isn't, the build only warns.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

const ui = join(import.meta.dirname, "..");
const pages = [...readdirSync(ui).filter((file) => file.endsWith(".html")), "daemon/index.html"];

test("every window the app opens has a page", () => {
  const src = join(ui, "../crates/clak-app/src");
  const windows = new Set<string>();
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".rs")) continue;
    // The address can also have a query (a question) or a fragment (a panel tab).
    const rust = readFileSync(join(src, file), "utf8");
    for (const [, page] of rust.matchAll(/"([\w-]+\.html)(?=["?#])/g)) windows.add(page!);
  }
  assert.ok(windows.size, "No window addresses found in clak-app");
  for (const page of windows) assert.ok(pages.includes(page), `clak-app opens ${page}, missing from ui/`);
});

for (const page of pages) {
  test(`${page} loads files that exist`, () => {
    const loaded = [...readFileSync(join(ui, page), "utf8").matchAll(/(?:src|href)="([^"]+)"/g)].map(([, file]) => file!);
    assert.ok(loaded.some((file) => file.endsWith("main.ts")));
    for (const file of loaded) assert.ok(existsSync(join(ui, dirname(page), file)), file);
  });
}
