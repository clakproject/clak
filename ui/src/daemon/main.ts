// Clak's web page (`clak-daemon --web`): the hub's questions and what is allowed now. Not a
// window of the app: it has its own look (ui/daemon/daemon.css) and its own build
// (vite.daemon.config.ts), and the browser's scroll bars.
import { mount } from "svelte";
import Page from "./Page.svelte";

mount(Page, { target: document.body });
