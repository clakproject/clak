// The build of the app's pages, into `dist`: what the app embeds (tauri.conf.json).
//
// A window is `<name>.html` here, at the address the app opens: nothing else lists them.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;
const pages = readdirSync(root).filter((file) => file.endsWith(".html"));

export default defineConfig({
  root,
  // Relative addresses: the screenshots open the pages as files.
  base: "./",
  appType: "mpa",
  publicDir: false,
  plugins: [svelte()],
  build: {
    // The oldest WebKit of macOS 13, and WebView2 of the same time.
    target: ["safari16.1", "edge107"],
    // The style sheets arrive as they are written.
    cssMinify: false,
    modulePreload: false,
    // For scripts/notices.mjs: the licenses of what ends up in the pages.
    license: { fileName: "licenses.json" },
    rolldownOptions: { input: pages.map((file) => join(root, file)) },
  },
});
