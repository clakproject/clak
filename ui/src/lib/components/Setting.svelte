<!-- A row of Settings: icon, title, the detail below it and, under that, `below`; the control on
     the right is the content. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { IconName } from "../icons.ts";
  import Icon from "./Icon.svelte";

  interface Props {
    icon: IconName;
    text: string;
    detail?: string | null;
    tone?: "quiet" | "danger";
    mono?: boolean;
    title?: string;
    below?: Snippet;
    children?: Snippet;
  }
  let { icon, text, detail, tone = "quiet", mono = false, title, below, children }: Props = $props();
</script>

<div class="setting" {title}><Icon name={icon} class="lead" /><div class="lines"><div>{text}</div>{#if detail}<div class={[tone, "selectable", mono && "mono"]}>{detail}</div>{/if}{@render below?.()}</div>{#if children}<div class="actions">{@render children()}</div>{/if}</div>
