<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_CARD_THEME,
    getCardCompiledStyles,
    getCardRecipeCase,
    serializeCardSlotStyles
  } from './card.recipe.js';
  import type { CardPadding, CardSurface } from './card.spec.js';

  interface Props extends HTMLAttributes<HTMLElement> {
    padding?: CardPadding;
    surface?: CardSurface;
    theme?: ThemeContract;
  }

  let {
    padding = 'md',
    surface = 'default',
    theme = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_CARD_THEME));
  const styles = $derived(getCardCompiledStyles(activeTheme));
  const compiledCase = $derived(getCardRecipeCase(styles, { padding, surface }));
  const slotStyles = $derived(serializeCardSlotStyles(compiledCase));
</script>

<article
  class={['dk-card', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-padding={padding}
  data-surface={surface}
  {...restProps}
>
  {#if $$slots.media}
    <div class="card-media" style={slotStyles.media}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="media" />
    </div>
  {/if}

  {#if $$slots.header}
    <header class="card-header" style={slotStyles.header}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="header" />
    </header>
  {/if}

  <div class="card-body" style={slotStyles.body}>
    <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
    <slot />
  </div>

  {#if $$slots.footer}
    <footer class="card-footer" style={slotStyles.footer}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="footer" />
    </footer>
  {/if}
</article>

<style>
  .dk-card {
    background: var(--dk-card-bg);
    border: 1px solid var(--dk-card-border);
    border-radius: var(--dk-card-radius);
    box-shadow: var(--dk-card-shadow);
    color: var(--dk-card-fg);
    display: grid;
    gap: var(--dk-card-padding);
    padding: var(--dk-card-padding);
  }

  .card-media {
    border-radius: var(--dk-card-media-radius);
    min-block-size: var(--dk-card-media-min-height);
    overflow: hidden;
  }

  .card-header {
    display: grid;
    gap: var(--dk-card-header-gap);
  }

  .card-body {
    font-size: var(--dk-card-body-size);
    line-height: var(--dk-card-body-line-height);
  }

  .card-footer {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-card-footer-gap);
  }
</style>
