<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { ThemeContract } from '@dkcli/core';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';

  import {
    addMonths,
    buildCalendarMonth,
    computeAnchoredPosition,
    formatDateLabel,
    isDateDisabled,
    isEventOutside,
    monthStartIso,
    moveDateWithinGrid,
    todayIso,
    type Placement
  } from '../internal/behavior/index.js';
  import { FieldFrame } from '../primitives/index.js';
  import RequiredSelection from '../primitives/RequiredSelection.svelte';
  import {
    DEFAULT_DATE_PICKER_THEME,
    getDatePickerCompiledStyles,
    getDatePickerRecipeCase,
    serializeDatePickerSlotStyles
  } from './date-picker.recipe.js';
  import type { DatePickerSize } from './date-picker.spec.js';

  const uid = $props.id();

  const dispatch = createEventDispatcher<{ change: { value: string | undefined } }>();

  interface Props {
    value?: string | undefined;
    label?: string | undefined;
    description?: string | undefined;
    error?: string | undefined;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
    name?: string | undefined;
    id?: string | undefined;
    size?: DatePickerSize;
    min?: string | undefined;
    max?: string | undefined;
    disabledDates?: string[];
    weekStartsOn?: 0 | 1;
    theme?: ThemeContract;
    onChange?: ((detail: { value: string | undefined }) => void) | undefined;
  }

  let {
    value = $bindable(undefined),
    label = $bindable(undefined),
    description = $bindable(undefined),
    error = $bindable(undefined),
    placeholder = $bindable('Select a date'),
    required = $bindable(false),
    disabled = $bindable(false),
    name = $bindable(undefined),
    id = $bindable(undefined),
    size = $bindable('md'),
    min = $bindable(undefined),
    max = $bindable(undefined),
    disabledDates = $bindable([]),
    weekStartsOn = $bindable(0),
    theme = $bindable(undefined),
    onChange = $bindable(undefined)
  }: Props = $props();
  const inheritedTheme = getThemeContext();
  const localId = `dk-date-picker-${uid}`;

  let currentValue = $state(untrack(() => value));
  let previousValue = $state(untrack(() => value));

  let internalOpen = $state(false);
  let visibleMonth = $state(untrack(() => monthStartIso(value)));
  let focusedDate = $state(untrack(() => value ?? todayIso()));
  let triggerEl: HTMLButtonElement | null = $state(null);
  let surfaceEl: HTMLDivElement | null = $state(null);
  let dayRefs: Record<string, HTMLButtonElement | undefined> = {};
  let viewportInlineSize = $state('100vw');
  let position = $state({ left: 0, top: 0, placement: 'bottom' as Placement });

  function registerDay(node: HTMLButtonElement, iso: string) {
    dayRefs[iso] = node;
    return {
      destroy() {
        delete dayRefs[iso];
      }
    };
  }

  async function syncPositionAndFocus(): Promise<void> {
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
      surface: { width: surface.width || 320, height: surface.height || 324 },
      placement: 'bottom',
      offset: 8,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      coordinateScale
    });
    dayRefs[focusedDate]?.focus();
  }

  function openCalendar(): void {
    if (disabled) {
      return;
    }
    internalOpen = true;
    focusedDate = currentValue ?? focusedDate ?? todayIso();
    visibleMonth = monthStartIso(focusedDate);
  }

  function closeCalendar(restoreFocus = true): void {
    internalOpen = false;
    if (restoreFocus) {
      void tick().then(() => {
        triggerEl?.focus();
      });
    }
  }

  function emitChange(nextValue: string | undefined): void {
    currentValue = nextValue;
    value = nextValue;
    onChange?.({ value: nextValue });
    dispatch('change', { value: nextValue });
  }

  function chooseDate(nextValue: string): void {
    if (
      disabled || isDateDisabled({
        value: nextValue,
        min,
        max,
        disabledDates
      })
    ) {
      return;
    }

    focusedDate = nextValue;
    visibleMonth = monthStartIso(nextValue);
    emitChange(nextValue);
    closeCalendar();
  }

  function moveMonth(delta: number): void {
    visibleMonth = monthStartIso(addMonths(visibleMonth, delta));
    focusedDate = addMonths(focusedDate, delta);
    void syncPositionAndFocus();
  }

  function handleWindowClick(event: MouseEvent): void {
    if (!internalOpen) {
      return;
    }
    if (isEventOutside(surfaceEl, event.target) && isEventOutside(triggerEl, event.target)) {
      closeCalendar(Boolean(surfaceEl?.contains(document.activeElement)));
    }
  }

  function handleTriggerKeydown(event: KeyboardEvent): void {
    if (disabled) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      openCalendar();
      event.preventDefault();
    }
  }

  function handleDayKeydown(event: KeyboardEvent, dateIso: string): void {
    if (event.key === 'Escape') {
      closeCalendar();
      triggerEl?.focus();
      event.preventDefault();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      chooseDate(dateIso);
      event.preventDefault();
      return;
    }

    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'Home' ||
      event.key === 'End' ||
      event.key === 'PageUp' ||
      event.key === 'PageDown'
    ) {
      focusedDate = moveDateWithinGrid(dateIso, event.key, weekStartsOn);
      visibleMonth = monthStartIso(focusedDate);
      event.preventDefault();
      void syncPositionAndFocus();
    }
  }
  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_DATE_PICKER_THEME));
  const styles = $derived(getDatePickerCompiledStyles(activeTheme));
  let fieldId = $derived(id ?? localId);
  $effect.pre(() => {
    if (value !== previousValue) {
      currentValue = value;
      previousValue = value;
      if (value) {
        visibleMonth = monthStartIso(value);
        focusedDate = value;
      }
    }
  });
  let invalid = $derived(Boolean(error));
  let compiledCase = $derived(getDatePickerRecipeCase(styles, { size }));
  let slotStyles = $derived(serializeDatePickerSlotStyles(compiledCase));
  let describedBy = $derived(error ? `${fieldId}-error` : description ? `${fieldId}-description` : undefined);
  let calendar = $derived(buildCalendarMonth({
    visibleMonth,
    value: currentValue,
    min,
    max,
    disabledDates,
    focusedDate,
    weekStartsOn
  }));
  $effect.pre(() => {
    if (internalOpen) {
      void syncPositionAndFocus();
    }
  });
  $effect.pre(() => {
    if (disabled) internalOpen = false;
  });
</script>

<svelte:window onclick={handleWindowClick} />

<FieldFrame
  {label}
  {description}
  {error}
  {required}
  {disabled}
  {invalid}
  fieldId={fieldId}
  rootStyle={slotStyles.root}
  labelStyle={slotStyles.label}
  descriptionStyle={slotStyles.description}
  errorStyle={slotStyles.error}
>
  <input type="hidden" {name} value={currentValue ?? ''} {disabled} />
  <RequiredSelection {required} {disabled} value={currentValue ?? ''} focusTarget={triggerEl} />

  <button
    bind:this={triggerEl}
    id={fieldId}
    class="date-picker-trigger"
    style={`${slotStyles.trigger} ${slotStyles.icon}`}
    type="button"
    aria-haspopup="dialog"
    aria-expanded={internalOpen ? 'true' : 'false'}
    aria-controls={`${fieldId}-dialog`}
    aria-describedby={describedBy}
    data-invalid={invalid}
    {disabled}
    onclick={() => (internalOpen ? closeCalendar() : openCalendar())}
    onkeydown={handleTriggerKeydown}
  >
    <span class:selected={!currentValue}>
      {formatDateLabel(currentValue, placeholder)}
    </span>
    <span class="date-picker-icon" aria-hidden="true">◷</span>
  </button>
</FieldFrame>

{#if internalOpen}
  <div
    bind:this={surfaceEl}
    class="date-picker-surface"
    style={`${slotStyles.surface}; --dk-viewport-inline-size:${viewportInlineSize}; left:${position.left}px; top:${position.top}px;`}
    id={`${fieldId}-dialog`}
    role="dialog"
    aria-label="Choose date"
  >
    <div class="calendar-header">
      <button
        class="calendar-nav"
        style={slotStyles.navButton}
        type="button"
        aria-label="Previous month"
        onclick={() => moveMonth(-1)}
      >
        ‹
      </button>
      <div class="calendar-caption" style={slotStyles.caption}>{calendar.monthLabel}</div>
      <button
        class="calendar-nav"
        style={slotStyles.navButton}
        type="button"
        aria-label="Next month"
        onclick={() => moveMonth(1)}
      >
        ›
      </button>
    </div>

    <div class="calendar-grid" role="grid" aria-label={calendar.monthLabel}>
      {#each calendar.weekdayLabels as weekday (weekday)}
        <span class="weekday" role="columnheader" style={slotStyles.weekday}>{weekday}</span>
      {/each}

      {#each calendar.weeks as week (week.index)}
        {#each week.days as day (day.iso)}
          <button
            use:registerDay={day.iso}
            class="day"
            style={slotStyles.day}
            type="button"
            aria-label={formatDateLabel(day.iso)}
            aria-current={day.today ? 'date' : undefined}
            aria-pressed={day.selected ? 'true' : 'false'}
            data-selected={day.selected}
            data-disabled={day.disabled}
            data-outside={day.outsideMonth}
            data-today={day.today}
            tabindex={day.focused ? 0 : -1}
            disabled={day.disabled}
            onclick={() => chooseDate(day.iso)}
            onkeydown={(event) => handleDayKeydown(event, day.iso)}
          >
            {day.day}
          </button>
        {/each}
      {/each}
    </div>
  </div>
{/if}

<style>
  .date-picker-trigger {
    align-items: center;
    appearance: none;
    background: var(--dk-date-picker-trigger-bg);
    border: 1px solid var(--dk-date-picker-trigger-border);
    border-radius: var(--dk-date-picker-trigger-radius);
    color: var(--dk-date-picker-trigger-fg);
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    min-block-size: var(--dk-date-picker-trigger-block-size);
    padding: 0 var(--dk-date-picker-trigger-inline-padding);
    width: 100%;
  }

  .date-picker-trigger:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-date-picker-trigger-border) 24%, transparent);
    outline-offset: 2px;
  }

  .date-picker-trigger .selected {
    color: color-mix(in srgb, var(--dk-date-picker-trigger-fg) 64%, transparent);
  }

  .date-picker-icon {
    color: var(--dk-date-picker-icon-color);
    font-size: var(--dk-date-picker-icon-size);
  }

  .date-picker-surface {
    box-sizing: border-box;
    background: var(--dk-date-picker-surface-bg);
    border: 1px solid var(--dk-date-picker-surface-border);
    border-radius: var(--dk-date-picker-surface-radius);
    box-shadow: var(--dk-date-picker-surface-shadow);
    color: var(--dk-date-picker-surface-fg);
    inline-size: min(var(--dk-date-picker-surface-width), calc(var(--dk-viewport-inline-size, 100vw) - 2rem));
    padding: var(--dk-date-picker-surface-padding);
    position: fixed;
    z-index: 45;
  }

  .calendar-header {
    align-items: center;
    display: grid;
    gap: 0.75rem;
    grid-template-columns: auto 1fr auto;
    margin-bottom: 0.75rem;
  }

  .calendar-caption {
    color: var(--dk-date-picker-caption-color);
    font-size: var(--dk-date-picker-caption-size);
    font-weight: var(--dk-date-picker-caption-weight);
    text-align: center;
  }

  .calendar-nav {
    align-items: center;
    background: var(--dk-date-picker-nav-bg);
    border: 0;
    border-radius: 999px;
    color: var(--dk-date-picker-nav-fg);
    cursor: pointer;
    display: inline-flex;
    font-size: 1.1rem;
    inline-size: max(44px, var(--dk-date-picker-nav-size));
    justify-content: center;
    min-block-size: max(44px, var(--dk-date-picker-nav-size));
    padding: 0;
  }

  .calendar-nav:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-date-picker-nav-fg) 24%, transparent);
    outline-offset: 2px;
  }

  .calendar-grid {
    display: grid;
    gap: 0.25rem;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .weekday {
    color: var(--dk-date-picker-weekday-color);
    font-size: var(--dk-date-picker-weekday-size);
    min-inline-size: 0;
    overflow-wrap: anywhere;
    padding-block: 0.2rem 0.35rem;
    text-align: center;
  }

  .day {
    align-items: center;
    background: var(--dk-date-picker-day-bg);
    border: 0;
    border-radius: var(--dk-date-picker-day-radius);
    color: var(--dk-date-picker-day-fg);
    cursor: pointer;
    display: inline-flex;
    font-size: var(--dk-date-picker-day-size);
    justify-content: center;
    min-block-size: var(--dk-date-picker-day-target);
    min-inline-size: 0;
    padding: 0;
  }

  .day[data-selected='true'] {
    background: var(--dk-date-picker-day-bg-selected, var(--dk-date-picker-day-bg));
    color: var(--dk-date-picker-day-fg-selected, var(--dk-date-picker-day-fg));
  }

  .day[data-outside='true'] {
    color: var(--dk-date-picker-day-outside-fg);
  }

  .day[data-disabled='true'] {
    color: var(--dk-date-picker-day-disabled-fg);
    cursor: not-allowed;
  }

  .day[data-today='true'] {
    box-shadow: inset 0 0 0 1px var(--dk-date-picker-day-today-ring);
  }

  .day:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--dk-date-picker-day-today-ring) 30%, transparent);
    outline-offset: 2px;
  }
</style>
