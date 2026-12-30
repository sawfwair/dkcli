<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_BADGE_THEME,
    getBadgeCompiledStyles,
    getBadgeRecipeCase,
    serializeBadgeSlotStyles
  } from './badge.recipe.js';
  import type { BadgeEmphasis, BadgeSize, BadgeTone } from './badge.spec.js';

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    tone?: BadgeTone;
    emphasis?: BadgeEmphasis;
    size?: BadgeSize;
    theme?: ThemeContract;
  }

  let {
    tone = 'neutral',
    emphasis = 'soft',
    size = 'md',
    theme = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_BADGE_THEME));
  const styles = $derived(getBadgeCompiledStyles(activeTheme));
  const compiledCase = $derived(getBadgeRecipeCase(styles, { tone, emphasis, size }));
  const slotStyles = $derived(serializeBadgeSlotStyles(compiledCase));
</script>

<span
  class={['dk-badge', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-tone={tone}
  data-emphasis={emphasis}
  data-size={size}
  {...restProps}
>
  {#if $$slots.leading}
    <span class="badge-leading" style={slotStyles.leading}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="leading" />
    </span>
  {/if}
  <span class="badge-label" style={slotStyles.label}>
    <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
    <slot />
  </span>
</span>

<style>
  .dk-badge {
    align-items: center;
    background: var(--dk-badge-bg);
    border: var(--dk-badge-border-width) solid var(--dk-badge-border);
    border-radius: var(--dk-badge-radius);
    box-sizing: border-box;
    color: var(--dk-badge-fg);
    display: inline-flex;
    gap: var(--dk-badge-gap);
    min-block-size: calc(var(--dk-badge-block-size) + 2 * var(--dk-badge-border-width));
    max-inline-size: 100%;
    padding: 0 var(--dk-badge-inline-padding);
    white-space: normal;
  }

  .badge-leading {
    align-items: center;
    display: inline-flex;
    font-size: var(--dk-badge-leading-size);
    justify-content: center;
    line-height: 1;
  }

  .badge-label {
    color: var(--dk-badge-label-color);
    font-size: var(--dk-badge-label-size);
    font-weight: var(--dk-badge-label-weight);
    line-height: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
</style>
