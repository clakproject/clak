// The build of clak-daemon's page, into `dist-daemon`: the files that clak-daemon embeds
// (crates/clak-daemon/src/web.rs). Apart from `dist`, which the app ships whole.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;

/// Of the app's style the page takes only the variables, which come before this line. Without the
/// cut there is no build.
const PAGES = "/* --- the pages ---";
export function variables() {
  let cut = false;
  return {
    name: "clak-variables",
    enforce: "pre",
    transform(code, id) {
      // Vite writes the paths with "/" on Windows too.
      if (!id.endsWith("/clak.css")) return;
      const end = code.indexOf(PAGES);
      if (end < 0) this.error(`clak.css doesn't say where its variables end: "${PAGES}"`);
      cut = true;
      return { code: code.slice(0, end), map: null };
    },
    generateBundle() {
      if (!cut) this.error("clak.css wasn't cut to its variables: the page would have all of the app's style");
    },
  } satisfies Plugin;
}

export default defineConfig({
  root: join(root, "daemon"),
  // The page is also at /q/<id>: its files are always at the root.
  base: "/",
  publicDir: false,
  plugins: [variables(), svelte({ configFile: join(root, "svelte.config.js") })],
  build: {
    outDir: join(root, "dist-daemon"),
    emptyOutDir: true,
    target: ["safari16.1", "edge107"],
    cssMinify: false,
    modulePreload: false,
    license: { fileName: "licenses.json" },
    // The addresses that the server knows.
    rolldownOptions: { output: { entryFileNames: "app.js", assetFileNames: "app[extname]" } },
  },
});
