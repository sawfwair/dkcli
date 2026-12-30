<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_EMPTY_STATE_THEME,
    getEmptyStateCompiledStyles,
    getEmptyStateRecipeCase,
    serializeEmptyStateSlotStyles
  } from './empty-state.recipe.js';
  import type { EmptyStateSize, EmptyStateTone } from './empty-state.spec.js';

  interface Props extends HTMLAttributes<HTMLElement> {
    title?: string;
    description?: string;
    tone?: EmptyStateTone;
    size?: EmptyStateSize;
    theme?: ThemeContract;
  }

  let {
    title = 'No items',
    description = '',
    tone = 'neutral',
    size = 'md',
    theme = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_EMPTY_STATE_THEME));
  const styles = $derived(getEmptyStateCompiledStyles(activeTheme));
  const compiledCase = $derived(getEmptyStateRecipeCase(styles, { tone, size }));
  const slotStyles = $derived(serializeEmptyStateSlotStyles(compiledCase));
</script>

<section
  class={['dk-empty-state', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-tone={tone}
  {...restProps}
>
  {#if $$slots.icon}
    <div class="empty-icon" style={slotStyles.icon}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="icon" />
    </div>
  {/if}

  <div class="empty-copy">
    <h2 class="empty-title" style={slotStyles.title}>{title}</h2>
    {#if description}
      <p class="empty-description" style={slotStyles.description}>{description}</p>
    {/if}
  </div>

  {#if $$slots.actions}
    <div class="empty-actions" style={slotStyles.actions}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="actions" />
    </div>
  {/if}
</section>

<style>
  .dk-empty-state {
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
    min-inline-size: 0;
    max-inline-size: 100%;
    background: var(--dk-empty-bg);
    border: 1px solid var(--dk-empty-border);
    border-radius: var(--dk-empty-radius);
    color: var(--dk-empty-fg);
    display: grid;
    gap: var(--dk-empty-gap);
    justify-items: start;
    padding: var(--dk-empty-padding);
  }

  .empty-icon {
    align-items: center;
    background: var(--dk-empty-icon-shell-bg);
    border-radius: 999px;
    color: var(--dk-empty-icon-color);
    display: inline-flex;
    font-size: var(--dk-empty-icon-size);
    justify-content: center;
    min-block-size: calc(var(--dk-empty-icon-size) + 1.25rem);
    min-inline-size: calc(var(--dk-empty-icon-size) + 1.25rem);
  }

  .empty-copy {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.4rem;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .empty-title,
  .empty-description {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .empty-title {
    color: var(--dk-empty-title-color);
    font-size: var(--dk-empty-title-size);
    font-weight: var(--dk-empty-title-weight);
    line-height: 1.2;
  }

  .empty-description {
    color: var(--dk-empty-description-color);
    font-size: var(--dk-empty-description-size);
    line-height: 1.6;
    max-inline-size: 42ch;
  }

  .empty-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-empty-actions-gap);
  }
</style>
