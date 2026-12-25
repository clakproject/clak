import type { ConnectorDraft } from "../lib/app-data.ts";
import { openDialog } from "../dialog/open.ts";
import Connector from "./Connector.svelte";

await openDialog<ConnectorDraft>("connector_draft", Connector);
