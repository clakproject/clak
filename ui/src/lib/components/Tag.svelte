<!-- A label for what is always so: `clak notion`, "12 commands". -->
<script lang="ts">
  let { text, tone, mono = false, title }: { text: string; tone?: "warn"; mono?: boolean; title?: string } = $props();
</script>

<span class={["tag", tone, mono && "mono"]} {title}>{text}</span>
