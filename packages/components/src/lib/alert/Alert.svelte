<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_ALERT_THEME,
    getAlertCompiledStyles,
    getAlertRecipeCase,
    serializeAlertSlotStyles
  } from './alert.recipe.js';
  import type { AlertTone } from './alert.spec.js';

  const dispatch = createEventDispatcher<{ dismiss: void }>();

  interface Props extends HTMLAttributes<HTMLDivElement> {
    tone?: AlertTone;
    title?: string | undefined;
    description?: string | undefined;
    dismissible?: boolean;
    theme?: ThemeContract;
    onDismiss?: (() => void) | undefined;
  }

  let {
    tone = 'neutral',
    title = undefined,
    description = undefined,
    dismissible = false,
    theme = undefined,
    onDismiss = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();
  let dismissed = $state(false);

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_ALERT_THEME));
  const styles = $derived(getAlertCompiledStyles(activeTheme));
  const compiledCase = $derived(getAlertRecipeCase(styles, { tone }));
  const slotStyles = $derived(serializeAlertSlotStyles(compiledCase));
  const isDismissed = $derived(dismissible && dismissed);

  function handleDismiss(): void {
    dismissed = true;
    onDismiss?.();
    dispatch('dismiss');
  }
</script>

{#if !isDismissed}
  <div
    class={['dk-alert', className].filter(Boolean).join(' ')}
    style={[slotStyles.root, style].filter(Boolean).join(' ')}
    data-tone={tone}
    role="status"
    {...restProps}
  >
    {#if $$slots.icon}
      <div class="alert-icon" style={slotStyles.icon}>
        <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
        <slot name="icon" />
      </div>
    {/if}

    <div class="alert-copy">
      {#if title}
        <h3 class="alert-title" style={slotStyles.title}>{title}</h3>
      {/if}

      {#if description}
        <p class="alert-description" style={slotStyles.description}>{description}</p>
      {/if}

      {#if $$slots.actions}
        <div class="alert-actions" style={slotStyles.actions}>
          <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
          <slot name="actions" />
        </div>
      {/if}
    </div>

    {#if dismissible}
      <button
        class="alert-dismiss"
        style={slotStyles.dismiss}
        type="button"
        aria-label="Dismiss alert"
        onclick={handleDismiss}
      >
        ×
      </button>
    {/if}
  </div>
{/if}

<style>
  .dk-alert {
    align-items: start;
    background: var(--dk-alert-bg);
    border: var(--dk-alert-border-width) solid var(--dk-alert-border);
    border-radius: var(--dk-alert-radius);
    color: var(--dk-alert-fg);
    display: grid;
    gap: var(--dk-alert-gap);
    grid-template-columns: auto minmax(0, 1fr) auto;
    padding: var(--dk-alert-padding);
  }

  .alert-icon {
    align-items: center;
    display: inline-flex;
    font-size: var(--dk-alert-icon-size);
    justify-content: center;
    line-height: 1;
    margin-top: 0.1rem;
  }

  .alert-copy {
    display: grid;
    gap: 0.35rem;
  }

  .alert-title,
  .alert-description {
    margin: 0;
  }

  .alert-title {
    color: var(--dk-alert-title-color);
    font-size: var(--dk-alert-title-size);
    font-weight: var(--dk-alert-title-weight);
    line-height: 1.25;
  }

  .alert-description {
    color: var(--dk-alert-description-color);
    font-size: var(--dk-alert-description-size);
    line-height: 1.5;
  }

  .alert-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-alert-actions-gap);
    margin-top: 0.35rem;
  }

  .alert-dismiss {
    align-items: center;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    display: inline-flex;
    font-size: 1.2rem;
    inline-size: var(--dk-alert-dismiss-size);
    justify-content: center;
    min-block-size: var(--dk-alert-dismiss-size);
    padding: 0;
  }
</style>
