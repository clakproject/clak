import { invoke } from "../lib/backend.ts";
import { openWindow } from "../lib/window.ts";
import Command from "./Command.svelte";

const id = new URLSearchParams(location.search).get("id") ?? "";
openWindow(Command, { request: await invoke("consent_request", { id }) });
