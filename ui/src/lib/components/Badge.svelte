<!-- The pill of a state. -->
<script lang="ts">
  let { text, tone = "off", title }: { text: string; tone?: "ok" | "warn" | "err" | "off" | "accent"; title?: string } = $props();
</script>

<span class={["badge", tone]} {title}>{text}</span>
