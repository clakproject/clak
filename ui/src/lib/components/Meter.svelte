<!-- How much of the whole, from 0 to 100: what it is is said in words next to it. -->
<script lang="ts">
  let { percent }: { percent: number } = $props();
</script>

<progress class="meter" max="100" value={percent} aria-hidden="true"></progress>
