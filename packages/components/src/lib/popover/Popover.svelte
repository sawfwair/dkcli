<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { ThemeContract } from '@dkcli/core';

  import { computeAnchoredPosition, getFocusableElements, isEventOutside, trapFocus, type Placement } from '../internal/behavior/index.js';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_POPOVER_THEME,
    getPopoverCompiledStyles,
    getPopoverRecipeCase,
    serializePopoverSlotStyles
  } from './popover.recipe.js';
  import type { PopoverSize } from './popover.spec.js';

  const dispatch = createEventDispatcher<{ openchange: { open: boolean } }>();

  interface Props {
    open?: boolean;
    placement?: Placement;
    offset?: number;
    closeOnEscape?: boolean;
    closeOnOutsidePress?: boolean;
    size?: PopoverSize;
    theme?: ThemeContract;
    onOpenChange?: ((detail: { open: boolean }) => void) | undefined;
    class?: string;
  }

  let {
    open = $bindable(false),
    placement = 'bottom',
    offset = 12,
    closeOnEscape = true,
    closeOnOutsidePress = true,
    size = 'md',
    theme = undefined,
    onOpenChange = undefined,
    class: className = ''
  }: Props = $props();

  const inheritedTheme = getThemeContext();

  let internalOpen = $state(untrack(() => open));
  let previousOpen = $state(untrack(() => open));
  let triggerEl: HTMLElement | null = $state(null);
  let surfaceEl: HTMLElement | null = $state(null);
  let viewportInlineSize = $state('100vw');
  let position = $state({ left: 0, top: 0, placement: untrack(() => placement) });

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_POPOVER_THEME));
  const styles = $derived(getPopoverCompiledStyles(activeTheme));
  const compiledCase = $derived(getPopoverRecipeCase(styles, { size }));
  const slotStyles = $derived(serializePopoverSlotStyles(compiledCase));

  $effect.pre(() => {
    if (open !== previousOpen) {
      internalOpen = open;
      previousOpen = open;
    }
  });

  $effect.pre(() => {
    if (internalOpen) {
      void syncPosition();
    }
  });

  async function syncPosition(): Promise<void> {
    await tick();
    if (!triggerEl || !surfaceEl || typeof window === 'undefined') {
      return;
    }
    const rootZoom = Number.parseFloat(getComputedStyle(document.documentElement).zoom);
    const coordinateScale = Number.isFinite(rootZoom) && rootZoom > 0 ? rootZoom : 1;
    viewportInlineSize = `${window.innerWidth / coordinateScale}px`;
    await tick();
    if (!internalOpen || !triggerEl || !surfaceEl) return;
    const anchor = triggerEl.getBoundingClientRect();
    const surface = surfaceEl.getBoundingClientRect();
    position = computeAnchoredPosition({
      anchor,
      surface: { width: surface.width || 260, height: surface.height || 220 },
      placement,
      offset,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      coordinateScale
    });
    (getFocusableElements(surfaceEl)[0] ?? surfaceEl).focus();
  }

  function setOpen(nextOpen: boolean, restoreFocus = true): void {
    if (internalOpen === nextOpen) {
      return;
    }
    internalOpen = nextOpen;
    open = nextOpen;
    previousOpen = nextOpen;
    onOpenChange?.({ open: nextOpen });
    dispatch('openchange', { open: nextOpen });
    if (!nextOpen && restoreFocus) {
      void tick().then(() => {
        triggerEl?.focus();
      });
    }
  }

  function handleWindowClick(event: MouseEvent): void {
    if (!internalOpen || !closeOnOutsidePress) {
      return;
    }
    const outsideSurface = isEventOutside(surfaceEl, event.target);
    const outsideTrigger = isEventOutside(triggerEl, event.target);
    if (outsideSurface && outsideTrigger) {
      setOpen(false, Boolean(surfaceEl?.contains(document.activeElement)));
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!internalOpen) {
      return;
    }
    if (closeOnEscape && event.key === 'Escape') {
      setOpen(false);
      return;
    }
    trapFocus(event, surfaceEl);
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<button
  bind:this={triggerEl}
  type="button"
  class={['popover-trigger', className].filter(Boolean).join(' ')}
  aria-haspopup="dialog"
  aria-expanded={internalOpen ? 'true' : 'false'}
  onclick={() => {
    setOpen(!internalOpen);
  }}
>
  <!-- svelte-ignore slot_element_deprecated (Preserve the legacy named-slot API.) -->
  <slot name="trigger">Open popover</slot>
</button>

{#if internalOpen}
  <section
    bind:this={surfaceEl}
    class="popover-surface"
    style={`${slotStyles.surface}; --dk-viewport-inline-size:${viewportInlineSize}; left:${position.left}px; top:${position.top}px;`}
    tabindex="-1"
    role="dialog"
  >
    <div class="popover-content" style={slotStyles.content}>
      <!-- svelte-ignore slot_element_deprecated (Preserve the legacy slot API.) -->
      <slot />
    </div>
  </section>
{/if}

<style>
  .popover-trigger {
    background: transparent;
    border: 0;
    min-block-size: 44px;
    min-inline-size: 44px;
    padding: 0 .75rem;
  }

  .popover-surface {
    box-sizing: border-box;
    max-inline-size: calc(var(--dk-viewport-inline-size, 100vw) - 2rem);
    background: var(--dk-popover-surface-bg);
    border: 1px solid var(--dk-popover-surface-border);
    border-radius: var(--dk-popover-surface-radius);
    box-shadow: var(--dk-popover-surface-shadow);
    color: var(--dk-popover-surface-fg);
    inline-size: min(var(--dk-popover-surface-width), calc(var(--dk-viewport-inline-size, 100vw) - 2rem));
    padding: var(--dk-popover-surface-padding);
    position: fixed;
    z-index: 40;
  }

  .popover-content {
    font-size: var(--dk-popover-content-size);
    line-height: 1.5;
  }
</style>
