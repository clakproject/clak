import type { EndpointDraft } from "../lib/app-data.ts";
import { openDialog } from "../dialog/open.ts";
import Endpoint from "./Endpoint.svelte";

await openDialog<EndpointDraft>("endpoint_draft", Endpoint);
