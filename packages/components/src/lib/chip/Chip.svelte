<script lang="ts">
  import { createEventDispatcher, untrack } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_CHIP_THEME,
    getChipCompiledStyles,
    getChipRecipeCase,
    serializeChipSlotStyles
  } from './chip.recipe.js';
  import type { ChipSize, ChipTone } from './chip.spec.js';

  const dispatch = createEventDispatcher<{ change: { selected: boolean }; dismiss: void }>();

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onchange'> {
    label?: string;
    tone?: ChipTone;
    size?: ChipSize;
    selected?: boolean;
    dismissible?: boolean;
    disabled?: boolean;
    theme?: ThemeContract;
    onChange?: ((detail: { selected: boolean }) => void) | undefined;
    onDismiss?: (() => void) | undefined;
  }

  let {
    label = 'Chip',
    tone = 'neutral',
    size = 'md',
    selected = $bindable(false),
    dismissible = false,
    disabled = false,
    theme = undefined,
    onChange = undefined,
    onDismiss = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  let internalSelected = $state(untrack(() => selected));
  let previousSelected = $state(untrack(() => selected));

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_CHIP_THEME));
  const styles = $derived(getChipCompiledStyles(activeTheme));
  const compiledCase = $derived(getChipRecipeCase(styles, { tone, size }));
  const slotStyles = $derived(serializeChipSlotStyles(compiledCase));

  $effect.pre(() => {
    if (selected !== previousSelected) {
      internalSelected = selected;
      previousSelected = selected;
    }
  });

  function toggle(): void {
    if (disabled) {
      return;
    }
    internalSelected = !internalSelected;
    selected = internalSelected;
    previousSelected = internalSelected;
    onChange?.({ selected: internalSelected });
    dispatch('change', { selected: internalSelected });
  }

  function dismiss(): void {
    onDismiss?.();
    dispatch('dismiss');
  }
</script>

<div
  class={['dk-chip', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-selected={internalSelected}
  {...restProps}
>
  <button
    class="chip-button"
    type="button"
    style={slotStyles.button}
    data-selected={internalSelected}
    {disabled}
    aria-pressed={internalSelected ? 'true' : 'false'}
    onclick={toggle}
  >
    {#if $$slots.leading}
      <span class="chip-leading" style={slotStyles.leading}>
        <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
        <slot name="leading" />
      </span>
    {/if}
    <span class="chip-label" style={slotStyles.label}>{label}</span>
  </button>

  {#if dismissible}
    <button
      class="chip-dismiss"
      type="button"
      style={slotStyles.dismiss}
      aria-label={`Dismiss ${label}`}
      onclick={dismiss}
      {disabled}
    >
      ×
    </button>
  {/if}
</div>

<style>
  .dk-chip {
    align-items: center;
    display: inline-flex;
    gap: var(--dk-chip-gap);
  }

  .chip-button {
    align-items: center;
    background: var(--dk-chip-bg);
    border: 1px solid var(--dk-chip-border);
    border-radius: var(--dk-chip-radius);
    color: var(--dk-chip-fg);
    cursor: pointer;
    display: inline-flex;
    gap: var(--dk-chip-gap);
    min-block-size: var(--dk-chip-block-size);
    padding: 0 var(--dk-chip-inline-padding);
  }

  .chip-button[data-selected='true'] {
    background: var(--dk-chip-bg-selected, var(--dk-chip-bg));
    color: var(--dk-chip-fg-selected, var(--dk-chip-fg));
    border-color: var(--dk-chip-border-selected, var(--dk-chip-border));
  }

  .chip-button:disabled,
  .chip-dismiss:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }

  .chip-button:focus-visible,
  .chip-dismiss:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-chip-border) 30%, transparent);
    outline-offset: 2px;
  }

  .chip-leading {
    align-items: center;
    display: inline-flex;
    font-size: var(--dk-chip-leading-size);
    justify-content: center;
  }

  .chip-label {
    font-size: var(--dk-chip-label-size);
    font-weight: var(--dk-chip-label-weight);
  }

  .chip-dismiss {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    display: inline-flex;
    font-size: 1rem;
    inline-size: var(--dk-chip-dismiss-size);
    justify-content: center;
    min-block-size: var(--dk-chip-dismiss-size);
    padding: 0;
  }
</style>
