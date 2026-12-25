<!-- A choice among a few, side by side. One tab stop for the group: the arrows move the choice
     and the focus with it. `class` for its place; an option's `count` next to its text. -->
<script lang="ts" generics="Value extends string">
  import type { IconName } from "../icons.ts";
  import Icon from "./Icon.svelte";

  interface Option {
    value: Value;
    text: string;
    icon?: IconName;
    count?: number;
    title?: string;
  }
  interface Props {
    options: Option[];
    value: Value;
    label: string;
    class?: string;
    onchange: (value: Value) => void;
  }
  let { options, value, label, class: cls, onchange }: Props = $props();

  const buttons: HTMLButtonElement[] = $state([]);

  const choose = (chosen: Value) => {
    if (chosen !== value) onchange(chosen);
  };
  const move = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (options.findIndex((o) => o.value === value) + step + options.length) % options.length;
    choose(options[next]!.value);
    buttons[next]?.focus();
  };
</script>

<div class={["segmented", cls]} role="radiogroup" aria-label={label}>
  {#each options as option, i (option.value)}
    {@const on = option.value === value}
    <button
      bind:this={buttons[i]} class={{ on }} type="button" role="radio" aria-checked={on} tabindex={on ? 0 : -1}
      title={option.title} onclick={() => choose(option.value)} onkeydown={move}
    >{#if option.icon}<Icon name={option.icon} />{/if}{option.text}{#if option.count !== undefined}<span class="count">{option.count}</span>{/if}</button>
  {/each}
</div>
