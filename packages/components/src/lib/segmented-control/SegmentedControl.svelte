<script module lang="ts">
  export type SegmentedControlItem = {
    value: string;
    label: string;
    disabled?: boolean;
  };
</script>

<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { firstEnabledIndex, moveRovingIndex } from '../internal/behavior/index.js';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_SEGMENTED_CONTROL_THEME,
    getSegmentedControlCompiledStyles,
    getSegmentedControlRecipeCase,
    serializeSegmentedControlSlotStyles
  } from './segmented-control.recipe.js';
  import type { SegmentedControlSize } from './segmented-control.spec.js';

  const dispatch = createEventDispatcher<{ change: { value: string } }>();

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onchange'> {
    items?: SegmentedControlItem[];
    value?: string | undefined;
    size?: SegmentedControlSize;
    theme?: ThemeContract;
    onChange?: ((detail: { value: string }) => void) | undefined;
  }

  let {
    items = [],
    value = $bindable(undefined),
    size = 'md',
    theme = undefined,
    onChange = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();

  let currentValue = $state<string | undefined>(
    untrack(() => value ?? items.find((item) => !item.disabled)?.value)
  );
  let previousValue = $state<string | undefined>(untrack(() => value));
  let focusedIndex = $state(
    untrack(() => {
      const initial = value ?? items.find((item) => !item.disabled)?.value;
      return items.some((item) => item.value === initial && !item.disabled)
        ? items.findIndex((item) => item.value === initial && !item.disabled)
        : firstEnabledIndex(items);
    })
  );
  let itemRefs = $state<HTMLButtonElement[]>([]);

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_SEGMENTED_CONTROL_THEME));
  const styles = $derived(getSegmentedControlCompiledStyles(activeTheme));
  const compiledCase = $derived(getSegmentedControlRecipeCase(styles, { size }));
  const slotStyles = $derived(serializeSegmentedControlSlotStyles(compiledCase));

  $effect.pre(() => {
    if (value !== previousValue) {
      currentValue = value;
      previousValue = value;
    }
    if (currentValue === undefined) {
      currentValue = items.find((item) => !item.disabled)?.value;
    }
    focusedIndex = items.some((item) => item.value === currentValue && !item.disabled)
      ? items.findIndex((item) => item.value === currentValue && !item.disabled)
      : firstEnabledIndex(items);
  });

  async function focusItem(index: number): Promise<void> {
    await tick();
    itemRefs[index]?.focus();
  }

  function selectValue(nextValue: string): void {
    if (nextValue === currentValue) {
      return;
    }
    currentValue = nextValue;
    value = nextValue;
    previousValue = nextValue;
    onChange?.({ value: nextValue });
    dispatch('change', { value: nextValue });
  }

  function handleKeydown(event: KeyboardEvent): void {
    const nextIndex = moveRovingIndex(items, focusedIndex, event.key, 'horizontal');
    if (nextIndex === focusedIndex) {
      if (event.key === 'Enter' || event.key === ' ') {
        const nextValue = items[focusedIndex]?.value;
        if (nextValue) {
          selectValue(nextValue);
          event.preventDefault();
        }
      }
      return;
    }

    focusedIndex = nextIndex;
    const nextValue = items[nextIndex]?.value;
    if (nextValue) {
      selectValue(nextValue);
      void focusItem(nextIndex);
      event.preventDefault();
    }
  }
</script>

<div
  class={['dk-segmented', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  {...restProps}
>
  <div
    class="segmented-group"
    style={slotStyles.group}
    role="radiogroup"
    aria-label="Segmented control"
    tabindex="-1"
    onkeydown={handleKeydown}
  >
    {#each items as item, index (item.value)}
      {@const selected = currentValue === item.value}
      <button
        bind:this={itemRefs[index]}
        class="segmented-item"
        style={slotStyles.item}
        type="button"
        role="radio"
        aria-checked={selected ? 'true' : 'false'}
        data-selected={selected}
        disabled={item.disabled}
        tabindex={index === focusedIndex && !item.disabled ? 0 : -1}
        onfocus={() => { focusedIndex = index; }}
        onclick={() => {
          focusedIndex = index;
          selectValue(item.value);
        }}
      >
        <span class="segmented-label" style={slotStyles.label}>{item.label}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .dk-segmented {
    display: grid;
    gap: var(--dk-segmented-gap);
  }

  .segmented-group {
    align-items: stretch;
    background: var(--dk-segmented-group-bg);
    border: 1px solid var(--dk-segmented-group-border);
    border-radius: var(--dk-segmented-group-radius);
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--dk-segmented-group-gap);
    padding: var(--dk-segmented-group-padding);
  }

  .segmented-item {
    align-items: center;
    background: var(--dk-segmented-item-bg);
    border: 0;
    border-radius: var(--dk-segmented-item-radius);
    color: var(--dk-segmented-item-fg);
    cursor: pointer;
    display: inline-flex;
    justify-content: center;
    min-block-size: var(--dk-segmented-item-block-size);
    padding: 0 var(--dk-segmented-item-inline-padding);
  }

  .segmented-item[data-selected='true'] {
    background: var(--dk-segmented-item-bg-selected, var(--dk-segmented-item-bg));
    color: var(--dk-segmented-item-fg-selected, var(--dk-segmented-item-fg));
  }

  .segmented-item:disabled {
    color: var(--dk-segmented-item-fg-disabled, var(--dk-segmented-item-fg));
    cursor: not-allowed;
  }

  .segmented-item:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-segmented-item-fg-selected, var(--dk-segmented-item-fg)) 35%, transparent);
    outline-offset: 2px;
  }

  .segmented-label {
    font-size: var(--dk-segmented-label-size);
    font-weight: var(--dk-segmented-item-font-weight);
  }
</style>
