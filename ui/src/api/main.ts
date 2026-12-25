import type { ApiDraft } from "../lib/app-data.ts";
import { openDialog } from "../dialog/open.ts";
import Api from "./Api.svelte";

await openDialog<ApiDraft>("api_draft", Api);
