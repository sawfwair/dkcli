<script lang="ts">
  import { createBubbler } from 'svelte/legacy';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_BUTTON_THEME,
    getButtonCompiledStyles,
    getButtonRecipeCase,
    serializeButtonSlotStyles
  } from './button.recipe.js';
  import { sanitizeHref } from '../shared/url.js';
  import type { ButtonContentMode, ButtonSize, ButtonVariant } from './button.spec.js';

  interface $$Events {
    click: MouseEvent;
  }

  interface Props {
    variant?: ButtonVariant;
    size?: ButtonSize;
    href?: string | undefined;
    as?: 'button' | 'a' | undefined;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    loading?: boolean;
    iconOnly?: boolean;
    ariaLabel?: string | undefined;
    target?: string | undefined;
    rel?: string | undefined;
    theme?: ThemeContract;
    onClick?: ((event: MouseEvent) => void) | undefined;
    onclick?: ((event: MouseEvent) => void) | undefined;
    class?: string;
    style?: string;
    [key: string]: unknown;
  }

  let {
    variant = 'solid',
    size = 'md',
    href = undefined,
    as = undefined,
    type = 'button',
    disabled = false,
    loading = false,
    iconOnly = false,
    ariaLabel = undefined,
    target = undefined,
    rel = undefined,
    theme = undefined,
    onClick = undefined,
    onclick = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const bubble = createBubbler();
  const inheritedTheme = getThemeContext();

  function resolveContentMode(
    isIconOnly: boolean,
    hasLeading: boolean,
    hasTrailing: boolean
  ): ButtonContentMode {
    if (isIconOnly) {
      return 'icon-only';
    }
    if (hasLeading && hasTrailing) {
      return 'leading-trailing';
    }
    if (hasLeading) {
      return 'leading';
    }
    if (hasTrailing) {
      return 'trailing';
    }
    return 'label';
  }

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_BUTTON_THEME));
  const safeHref = $derived(sanitizeHref(href));
  const elementTag = $derived<'a' | 'button'>(safeHref || as === 'a' ? 'a' : 'button');
  const contentMode = $derived(resolveContentMode(iconOnly, Boolean($$slots.leading), Boolean($$slots.trailing)));
  const styles = $derived(getButtonCompiledStyles(activeTheme));
  const compiledCase = $derived(getButtonRecipeCase(styles, { variant, size, content: contentMode }));
  const slotStyles = $derived(serializeButtonSlotStyles(compiledCase));
  const busy = $derived(disabled || loading);
  const anchorRel = $derived(target === '_blank' ? rel ?? 'noreferrer noopener' : rel);
  const rootClass = $derived(['dk-button', className].filter(Boolean).join(' '));
  const rootStyle = $derived([slotStyles.root, style].filter(Boolean).join(' '));

  $effect.pre(() => {
    if (iconOnly && !ariaLabel) {
      throw new Error('Button with iconOnly=true requires ariaLabel.');
    }
  });

  function handleClick(event: MouseEvent): void {
    if (busy) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
    onclick?.(event);
    bubble('click')(event);
  }
</script>

<svelte:element
  this={elementTag}
  class={rootClass}
  style={rootStyle}
  data-variant={variant}
  data-size={size}
  data-loading={loading}
  data-disabled={busy}
  aria-busy={loading ? 'true' : undefined}
  aria-disabled={elementTag === 'a' && busy ? 'true' : undefined}
  aria-label={iconOnly ? ariaLabel : undefined}
  href={elementTag === 'a' ? safeHref : undefined}
  target={elementTag === 'a' ? target : undefined}
  rel={elementTag === 'a' ? anchorRel : undefined}
  tabindex={elementTag === 'a' && busy ? -1 : undefined}
  type={elementTag === 'button' ? type : undefined}
  disabled={elementTag === 'button' ? busy : undefined}
  onclick={handleClick}
  {...restProps}
>
  {#if loading}
    <span class="slot slot-spinner" class:has-fallback-spinner={!$$slots.spinner} style={slotStyles.spinner}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="spinner">
        <span class="spinner-fallback" aria-hidden="true"></span>
      </slot>
    </span>
  {:else if iconOnly}
    <span class="slot slot-icon" style={slotStyles.icon}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="icon"></slot>
    </span>
  {:else if $$slots.leading}
    <span class="slot slot-leading" style={slotStyles.leading}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
      <slot name="leading"></slot>
    </span>
  {/if}

  {#if !iconOnly}
    <span class="label" style={slotStyles.label}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
      <slot></slot>
    </span>

    {#if $$slots.trailing}
      <span class="slot slot-trailing" style={slotStyles.trailing}>
        <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
        <slot name="trailing"></slot>
      </span>
    {/if}
  {/if}
</svelte:element>

<style>
  .dk-button {
    align-items: center;
    background: var(--dk-button-bg);
    box-sizing: border-box;
    border: var(--dk-button-border-width) solid var(--dk-button-border);
    border-radius: var(--dk-button-radius);
    box-shadow: var(--dk-button-shadow);
    color: var(--dk-button-fg);
    cursor: var(--dk-button-cursor);
    display: inline-flex;
    gap: var(--dk-button-gap);
    inline-size: auto;
    justify-content: center;
    max-inline-size: 100%;
    min-block-size: max(var(--dk-button-block-size), var(--dk-button-min-size));
    min-inline-size: var(--dk-button-min-size);
    opacity: var(--dk-button-opacity);
    padding-block: 0;
    padding-inline: var(--dk-button-inline-padding);
    position: relative;
    text-decoration: none;
    transform: translateY(var(--dk-button-translate-y));
    transition:
      background-color var(--dk-button-transition-duration) ease,
      border-color var(--dk-button-transition-duration) ease,
      box-shadow var(--dk-button-transition-duration) ease,
      color var(--dk-button-transition-duration) ease,
      opacity var(--dk-button-transition-duration) ease,
      transform var(--dk-button-transition-duration) ease;
    user-select: none;
    white-space: normal;
  }

  .dk-button:hover:not([data-disabled='true']):not([data-loading='true']) {
    background: var(--dk-button-bg-hover, var(--dk-button-bg));
    border-color: var(--dk-button-border-hover, var(--dk-button-border));
    box-shadow: var(--dk-button-shadow-hover, var(--dk-button-shadow));
    color: var(--dk-button-fg-hover, var(--dk-button-fg));
  }

  .dk-button:focus-visible {
    background: var(--dk-button-bg-focus-visible, var(--dk-button-bg-hover, var(--dk-button-bg)));
    border-color: var(--dk-button-border-focus-visible, var(--dk-button-border-hover, var(--dk-button-border)));
    box-shadow:
      0 0 0 var(--dk-button-focus-ring-width) color-mix(in srgb, var(--dk-button-focus-ring-color) 22%, transparent),
      var(--dk-button-shadow-focus-visible, var(--dk-button-shadow-hover, var(--dk-button-shadow)));
    color: var(--dk-button-fg-focus-visible, var(--dk-button-fg-hover, var(--dk-button-fg)));
    outline: none;
  }

  .dk-button:active:not([data-disabled='true']):not([data-loading='true']) {
    background: var(--dk-button-bg-pressed, var(--dk-button-bg-hover, var(--dk-button-bg)));
    border-color: var(--dk-button-border-pressed, var(--dk-button-border-hover, var(--dk-button-border)));
    box-shadow: var(--dk-button-shadow-pressed, var(--dk-button-shadow));
    color: var(--dk-button-fg-pressed, var(--dk-button-fg-hover, var(--dk-button-fg)));
    transform: translateY(var(--dk-button-translate-y-pressed, var(--dk-button-translate-y)));
  }

  .dk-button[data-disabled='true'] {
    background: var(--dk-button-bg-disabled, var(--dk-button-bg));
    border-color: var(--dk-button-border-disabled, var(--dk-button-border));
    box-shadow: var(--dk-button-shadow-disabled, var(--dk-button-shadow));
    color: var(--dk-button-fg-disabled, var(--dk-button-fg));
    cursor: var(--dk-button-cursor-disabled, var(--dk-button-cursor));
    opacity: var(--dk-button-opacity-disabled, var(--dk-button-opacity));
    transform: translateY(var(--dk-button-translate-y-disabled, 0px));
  }

  .dk-button[data-loading='true'] {
    background: var(--dk-button-bg-loading, var(--dk-button-bg));
    border-color: var(--dk-button-border-loading, var(--dk-button-border));
    box-shadow: var(--dk-button-shadow-loading, var(--dk-button-shadow));
    color: var(--dk-button-fg-loading, var(--dk-button-fg));
    cursor: var(--dk-button-cursor-loading, var(--dk-button-cursor));
  }

  .label {
    color: inherit;
    font-size: var(--dk-button-label-font-size);
    font-weight: var(--dk-button-label-font-weight);
    line-height: var(--dk-button-label-line-height);
    min-inline-size: 0;
    overflow-wrap: anywhere;
    opacity: var(--dk-button-label-opacity);
    text-decoration: var(--dk-button-label-decoration);
    text-decoration-thickness: 0.08em;
    text-underline-offset: 0.16em;
  }

  .dk-button:hover .label {
    opacity: var(--dk-button-label-opacity-hover, var(--dk-button-label-opacity));
    text-decoration: var(--dk-button-label-decoration-hover, var(--dk-button-label-decoration));
  }

  .dk-button[data-loading='true'] .label {
    opacity: var(--dk-button-label-opacity-loading, var(--dk-button-label-opacity));
  }

  .slot {
    align-items: center;
    color: inherit;
    display: inline-flex;
    flex: none;
    justify-content: center;
  }

  .slot-leading,
  .slot-trailing,
  .slot-icon {
    block-size: var(--dk-button-icon-size);
    inline-size: var(--dk-button-icon-size);
  }

  .slot-spinner {
    block-size: var(--dk-button-spinner-size);
    inline-size: var(--dk-button-spinner-size);
  }

  .has-fallback-spinner {
    animation: dk-button-spin 0.9s linear infinite;
  }

  .spinner-fallback {
    block-size: var(--dk-button-spinner-size);
    box-sizing: border-box;
    border: 2px solid currentColor;
    border-inline-end-color: transparent;
    border-radius: 999px;
    inline-size: var(--dk-button-spinner-size);
    opacity: var(--dk-button-loading-opacity);
  }

  @keyframes dk-button-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
