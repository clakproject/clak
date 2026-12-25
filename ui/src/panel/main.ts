import { hub } from "../lib/hub.svelte.ts";
import { openWindow } from "../lib/window.ts";
import Panel from "./Panel.svelte";
import { settings } from "./settings.svelte.ts";
import { setup } from "./setup.svelte.ts";

setup.start();
settings.start();
await hub.start();
openWindow(Panel, {});
