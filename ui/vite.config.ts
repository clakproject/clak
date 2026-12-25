// The build of the app's pages, into `dist`: what the app embeds (tauri.conf.json).
//
// A window is `<name>.html` here, at the address the app opens. One that loads a module
// (`<script type="module">`) is built with what it imports; the others aren't migrated to Svelte
// yet and go to `dist` as they are, with the scripts and style sheets they load. So nothing
// lists the windows, and `unmigrated` goes with the last of them.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;
const pages = readdirSync(root)
  .filter((file) => file.endsWith(".html"))
  .map((file) => ({ file, html: readFileSync(join(root, file), "utf8") }));
const migrated = pages.filter(({ html }) => html.includes('<script type="module"'));

function unmigrated(): Plugin {
  return {
    name: "clak-unmigrated",
    generateBundle() {
      const files = new Set<string>();
      for (const { file, html } of pages.filter((page) => !migrated.includes(page))) {
        files.add(file);
        for (const [, asset = ""] of html.matchAll(/(?:src|href)="([^"]+\.(?:css|js))"/g)) {
          if (!existsSync(join(root, asset))) this.error(`${file} loads ${asset}, which isn't there`);
          files.add(asset);
        }
      }
      for (const file of files) {
        this.emitFile({ type: "asset", fileName: file, source: readFileSync(join(root, file)) });
      }
    },
  };
}

export default defineConfig({
  root,
  // Relative addresses: the screenshots open the pages as files.
  base: "./",
  appType: "mpa",
  publicDir: false,
  plugins: [svelte(), unmigrated()],
  build: {
    // The oldest WebKit of macOS 13, and WebView2 of the same time.
    target: ["safari16.1", "edge107"],
    // The style sheets arrive as they are written.
    cssMinify: false,
    modulePreload: false,
    // For scripts/notices.mjs: the licenses of what ends up in the pages.
    license: { fileName: "licenses.json" },
    rolldownOptions: { input: migrated.map(({ file }) => join(root, file)) },
  },
});
