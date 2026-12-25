import assert from "node:assert/strict";
import { test } from "node:test";
import { variables } from "../../vite.daemon.config.ts";

/// The plugin, with a build whose errors stop it.
const build = () => {
  const plugin = variables();
  const context = { error: (message: string) => { throw new Error(message); } } as never;
  return {
    transform: (code: string, id: string) => plugin.transform.call(context, code, id)?.code,
    end: () => plugin.generateBundle.call(context),
  };
};
const style = ":root { --a: 1; }\n/* --- the pages --- */\nbody {}";

test("the app's style is cut to its variables, on Windows too", () => {
  for (const id of ["/home/x/ui/clak.css", "D:/a/clak/ui/clak.css"]) {
    const page = build();
    assert.equal(page.transform(style, id), ":root { --a: 1; }\n");
    assert.equal(page.transform("form {}", id.replace("clak.css", "form.css")), undefined);
    page.end();
  }
});

test("without the cut there is no build", () => {
  assert.throws(() => build().transform("body {}", "/ui/clak.css"), /where its variables end/);
  const page = build();
  page.transform(style, "D:\\ui\\clak.css");
  assert.throws(() => page.end(), /wasn't cut/);
});
