<script module lang="ts">
  export type StepperItem = {
    id: string;
    label: string;
    description?: string;
    status?: 'complete' | 'current' | 'upcoming' | 'error';
  };
</script>

<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { moveRovingIndex } from '../internal/behavior/index.js';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_STEPPER_THEME,
    getStepperCompiledStyles,
    getStepperRecipeCase,
    serializeStepperSlotStyles
  } from './stepper.recipe.js';
  import type { StepperOrientation, StepperSize } from './stepper.spec.js';

  const dispatch = createEventDispatcher<{ change: { value: string } }>();

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'onchange'> {
    items?: StepperItem[];
    value?: string | undefined;
    orientation?: StepperOrientation;
    interactive?: boolean;
    size?: StepperSize;
    theme?: ThemeContract;
    onChange?: ((detail: { value: string }) => void) | undefined;
  }

  let {
    items = [],
    value = $bindable(undefined),
    orientation = 'horizontal',
    interactive = true,
    size = 'md',
    theme = undefined,
    onChange = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();

  let currentValue = $state<string | undefined>(
    untrack(() => value ?? items.find((item) => item.status === 'current')?.id ?? items[0]?.id)
  );
  let previousValue = $state<string | undefined>(untrack(() => value));
  let focusedIndex = $state(
    untrack(() => {
      const initial = value ?? items.find((item) => item.status === 'current')?.id ?? items[0]?.id;
      return Math.max(0, items.findIndex((item) => item.id === initial));
    })
  );
  let itemRefs = $state<HTMLButtonElement[]>([]);

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_STEPPER_THEME));
  const styles = $derived(getStepperCompiledStyles(activeTheme));
  const compiledCase = $derived(getStepperRecipeCase(styles, { size, orientation }));
  const slotStyles = $derived(serializeStepperSlotStyles(compiledCase));

  $effect.pre(() => {
    if (value !== previousValue) {
      currentValue = value;
      previousValue = value;
    }
    if (currentValue === undefined) {
      currentValue = items.find((item) => item.status === 'current')?.id ?? items[0]?.id;
    }
    focusedIndex = Math.max(0, items.findIndex((item) => item.id === currentValue));
  });

  async function focusItem(index: number): Promise<void> {
    await tick();
    itemRefs[index]?.focus();
  }

  function selectValue(nextValue: string): void {
    if (!interactive || nextValue === currentValue) {
      return;
    }
    currentValue = nextValue;
    value = nextValue;
    previousValue = nextValue;
    onChange?.({ value: nextValue });
    dispatch('change', { value: nextValue });
  }

  function indicatorSymbol(item: StepperItem, selected: boolean): string {
    if (item.status === 'complete') return '✓';
    if (item.status === 'error') return '!';
    return selected ? String(focusedIndex + 1) : String(items.findIndex((entry) => entry.id === item.id) + 1);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!interactive) {
      return;
    }

    const nextIndex = moveRovingIndex(items.map((item) => ({ value: item.id, disabled: false })), focusedIndex, event.key, orientation === 'vertical' ? 'vertical' : 'horizontal');
    if (nextIndex === focusedIndex) {
      if (event.key === 'Enter' || event.key === ' ') {
        const nextValue = items[focusedIndex]?.id;
        if (nextValue) {
          selectValue(nextValue);
          event.preventDefault();
        }
      }
      return;
    }

    focusedIndex = nextIndex;
    const nextValue = items[nextIndex]?.id;
    if (nextValue) {
      selectValue(nextValue);
      void focusItem(nextIndex);
      event.preventDefault();
    }
  }
</script>

<nav
  class={['dk-stepper', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-orientation={orientation}
  aria-label="Progress"
  {...restProps}
>
  <ol
    class="stepper-track"
    style={slotStyles.track}
    role={interactive ? 'tablist' : 'list'}
    aria-orientation={orientation}
    onkeydown={handleKeydown}
  >
    {#each items as item, index (item.id)}
      {@const selected = currentValue === item.id}
      <li class="stepper-cell">
        <button
          bind:this={itemRefs[index]}
          class="stepper-item"
          style={`${slotStyles.item} ${slotStyles.label} ${slotStyles.description} ${slotStyles.indicator}`}
          type="button"
          disabled={!interactive}
          tabindex={interactive && index === focusedIndex ? 0 : -1}
          role={interactive ? 'tab' : 'button'}
          aria-selected={interactive ? (selected ? 'true' : 'false') : undefined}
          data-selected={selected}
          data-status={item.status ?? (selected ? 'current' : 'upcoming')}
          onfocus={() => { focusedIndex = index; }}
          onclick={() => selectValue(item.id)}
        >
          <span class="stepper-indicator" style={slotStyles.indicator} aria-hidden="true">
            {indicatorSymbol(item, selected)}
          </span>
          <span class="stepper-copy">
            <span class="stepper-label" style={slotStyles.label}>{item.label}</span>
            {#if item.description}
              <span class="stepper-description" style={slotStyles.description}>{item.description}</span>
            {/if}
          </span>
        </button>
      </li>
    {/each}
  </ol>
</nav>

<style>
  .dk-stepper,
  .stepper-track,
  .stepper-copy {
    display: grid;
  }

  .stepper-track {
    gap: var(--dk-stepper-track-gap);
    grid-auto-flow: column;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .dk-stepper[data-orientation='vertical'] .stepper-track {
    grid-auto-flow: row;
  }

  .stepper-item {
    align-items: center;
    background: var(--dk-stepper-item-bg);
    border: 0;
    border-radius: var(--dk-stepper-item-radius);
    color: var(--dk-stepper-item-fg);
    cursor: pointer;
    display: inline-grid;
    gap: 0.75rem;
    grid-template-columns: auto 1fr;
    min-block-size: var(--dk-stepper-item-block-size);
    padding: 0.5rem var(--dk-stepper-item-inline-padding);
    text-align: left;
    width: 100%;
  }

  .stepper-item:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-stepper-item-fg) 28%, transparent);
    outline-offset: 2px;
  }

  .stepper-indicator {
    align-items: center;
    background: var(--dk-stepper-indicator-bg);
    border-radius: 999px;
    color: var(--dk-stepper-indicator-fg);
    display: inline-flex;
    font-size: 0.825rem;
    font-weight: 700;
    inline-size: var(--dk-stepper-indicator-size);
    justify-content: center;
    min-inline-size: var(--dk-stepper-indicator-size);
  }

  .stepper-label {
    font-size: var(--dk-stepper-label-size);
    font-weight: var(--dk-stepper-label-weight);
  }

  .stepper-description {
    color: var(--dk-stepper-description-color);
    font-size: var(--dk-stepper-description-size);
    line-height: 1.4;
  }
</style>
