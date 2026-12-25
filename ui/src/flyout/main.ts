import { openWindow } from "../lib/window.ts";
import Flyout from "./Flyout.svelte";

// Drawn before the app answers: "Open the panel" and "Quit" work from the start.
openWindow(Flyout, {});
