import { invoke } from "../lib/backend.ts";
import { enter } from "../lib/motion.ts";
import { openWindow } from "../lib/window.ts";
import Consent from "./Consent.svelte";
import { QuestionWindow } from "./window.svelte.ts";

const id = new URLSearchParams(location.search).get("id") ?? "";
const view = await QuestionWindow.of(id);
const asked = performance.now();
const request = await invoke("consent_request", { id });
if (request) {
  view.queue ??= request.queue;
  if (request.shown) view.seen ??= Date.now();
  // The question arrives in its window as the window opens.
  enter(document.body, { rise: 6 });
  // Its time left is some time old when it gets here: it counts from when it was asked for.
  openWindow(Consent, { request, view, deadline: asked + request.left * 1000 });
} else {
  await invoke("consent_answer", { id, allow: false });
}
