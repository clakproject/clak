import { invoke } from "../lib/backend.ts";
import { enter } from "../lib/motion.ts";
import { openWindow } from "../lib/window.ts";
import Consent from "./Consent.svelte";
import { QuestionWindow } from "./window.svelte.ts";

const id = new URLSearchParams(location.search).get("id") ?? "";
const view = await QuestionWindow.of(id);
const request = await invoke("consent_request", { id });
if (request) {
  view.queue ??= request.queue;
  if (request.shown) view.seen ??= Date.now();
  // The question arrives in its window as the window opens.
  enter(document.body, { rise: 6 });
  openWindow(Consent, { request, view });
} else {
  await invoke("consent_answer", { id, allow: false });
}
