<!-- No hub: nothing to list, whatever the page. -->
<script lang="ts">
  import { mac } from "../platform.ts";
  import Empty from "./Empty.svelte";
</script>

<Empty icon="power" text="The hub isn't running" detail={mac ? "Agents can't reach your programs. Reopen Clak to start it." : "It starts by itself when an agent runs clak."} />
