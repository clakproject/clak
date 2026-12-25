<!-- A dialog's notice. It stays in the page while hidden, so that what is written into an
     alert or a status is read aloud. Shown when it has a text, or as `shown` says. -->
<script lang="ts">
  interface Props {
    tone: "info" | "warn" | "err";
    text: string;
    shown?: boolean;
    role?: "status" | "alert";
    title?: string;
    class?: string;
  }
  let { tone, text, shown, role, title, class: cls }: Props = $props();
</script>

<div {role} class={["notice", tone, cls, { hidden: !(shown ?? !!text) }]} {title}><span class="text">{text}</span></div>
