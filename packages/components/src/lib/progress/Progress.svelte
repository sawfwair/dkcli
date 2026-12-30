<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_PROGRESS_THEME,
    getProgressCompiledStyles,
    getProgressRecipeCase,
    serializeProgressSlotStyles
  } from './progress.recipe.js';
  import type { ProgressSize, ProgressTone } from './progress.spec.js';

  interface Props extends HTMLAttributes<HTMLDivElement> {
    value?: number;
    label?: string;
    showValue?: boolean;
    tone?: ProgressTone;
    size?: ProgressSize;
    theme?: ThemeContract;
  }

  let {
    value = 0,
    label = 'Progress',
    showValue = true,
    tone = 'brand',
    size = 'md',
    theme = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_PROGRESS_THEME));
  const styles = $derived(getProgressCompiledStyles(activeTheme));
  const compiledCase = $derived(getProgressRecipeCase(styles, { tone, size }));
  const slotStyles = $derived(serializeProgressSlotStyles(compiledCase));
  const clampedValue = $derived(Math.max(0, Math.min(100, value)));
</script>

<div
  class={['dk-progress', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  {...restProps}
>
  <div class="progress-header" style={slotStyles.header}>
    <span class="progress-label" style={slotStyles.label}>{label}</span>
    {#if showValue}
      <span class="progress-value" style={slotStyles.value}>{clampedValue}%</span>
    {/if}
  </div>

  <div
    class="progress-track"
    style={slotStyles.track}
    role="progressbar"
    aria-label={label}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={clampedValue}
  >
    <span
      class="progress-indicator"
      style={`${slotStyles.indicator}; inline-size: ${clampedValue}%;`}
    ></span>
  </div>
</div>

<style>
  .dk-progress {
    display: grid;
    gap: var(--dk-progress-gap);
  }

  .progress-header {
    align-items: baseline;
    display: flex;
    gap: var(--dk-progress-header-gap);
    justify-content: space-between;
  }

  .progress-label {
    color: var(--dk-progress-label-color);
    font-size: var(--dk-progress-label-size);
    font-weight: var(--dk-progress-label-weight);
  }

  .progress-value {
    color: var(--dk-progress-value-color);
    font-size: var(--dk-progress-value-size);
  }

  .progress-track {
    background: var(--dk-progress-track-bg);
    border-radius: var(--dk-progress-track-radius);
    block-size: var(--dk-progress-track-block-size);
    overflow: hidden;
  }

  .progress-indicator {
    background: var(--dk-progress-indicator-bg);
    block-size: 100%;
    border-radius: var(--dk-progress-indicator-radius);
    display: block;
  }
</style>
