<script module lang="ts">
  export type TreeViewItem = {
    id: string;
    label: string;
    description?: string;
    disabled?: boolean;
    children?: TreeViewItem[];
  };
</script>

<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import {
    flattenHierarchy,
    nextListIndex,
    toggleExpandedIds,
    type FlatHierarchyItem,
    type HierarchyItem
  } from '../internal/behavior/index.js';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_TREE_VIEW_THEME,
    getTreeViewCompiledStyles,
    getTreeViewRecipeCase,
    serializeTreeViewSlotStyles
  } from './tree-view.recipe.js';

  const dispatch = createEventDispatcher<{
    change: { value: string | undefined };
    expandedchange: { ids: string[] };
  }>();

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onchange'> {
    items?: TreeViewItem[];
    value?: string | undefined;
    expandedIds?: string[];
    theme?: ThemeContract;
    onChange?: ((detail: { value: string | undefined }) => void) | undefined;
    onExpandedChange?: ((detail: { ids: string[] }) => void) | undefined;
  }

  let {
    items = [],
    value = $bindable(undefined),
    expandedIds = $bindable([]),
    theme = undefined,
    onChange = undefined,
    onExpandedChange = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();

  let internalValue = $state<string | undefined>(untrack(() => value));
  let internalExpandedIds = $state<string[]>(untrack(() => [...expandedIds]));
  let previousValue = $state<string | undefined>(untrack(() => value));
  let previousExpandedKey = $state(untrack(() => expandedIds.join('|')));
  let itemRefs = $state<HTMLButtonElement[]>([]);
  let focusedId = $state<string | undefined>(untrack(() => value));

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_TREE_VIEW_THEME));
  const styles = $derived(getTreeViewCompiledStyles(activeTheme));
  const compiledCase = $derived(getTreeViewRecipeCase(styles));
  const slotStyles = $derived(serializeTreeViewSlotStyles(compiledCase));
  const nextExpandedKey = $derived(expandedIds.join('|'));

  $effect.pre(() => {
    if (value !== previousValue) {
      internalValue = value;
      previousValue = value;
      focusedId = value;
    }
  });
  $effect.pre(() => {
    if (nextExpandedKey !== previousExpandedKey) {
      internalExpandedIds = [...expandedIds];
      previousExpandedKey = nextExpandedKey;
    }
  });

  const visibleItems = $derived(flattenHierarchy(items as HierarchyItem[], internalExpandedIds, 0));
  const focusedIndex = $derived(visibleItems.findIndex((entry) => entry.id === focusedId && !entry.item.disabled));
  const tabStopIndex = $derived(focusedIndex >= 0 ? focusedIndex : visibleItems.findIndex((entry) => !entry.item.disabled));

  function emitExpanded(ids: string[]): void {
    internalExpandedIds = ids;
    expandedIds = ids;
    previousExpandedKey = ids.join('|');
    onExpandedChange?.({ ids });
    dispatch('expandedchange', { ids });
  }

  function emitChange(nextValue: string | undefined): void {
    internalValue = nextValue;
    value = nextValue;
    previousValue = nextValue;
    focusedId = nextValue;
    onChange?.({ value: nextValue });
    dispatch('change', { value: nextValue });
  }

  function toggleBranch(item: TreeViewItem): void {
    if (item.disabled || !item.children?.length) {
      return;
    }
    emitExpanded(toggleExpandedIds(internalExpandedIds, item.id));
  }

  function focusVisible(index: number): void {
    if (!visibleItems[index] || visibleItems[index].item.disabled) return;
    focusedId = visibleItems[index].id;
    void tick().then(() => {
      itemRefs[index]?.focus();
    });
  }

  function handleKeydown(event: KeyboardEvent, entry: FlatHierarchyItem<HierarchyItem>, index: number): void {
    if (entry.item.disabled) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Home' || event.key === 'End') {
      const nextIndex = nextListIndex(visibleItems.map((item) => item.item), index, event.key, { orientation: 'vertical' });
      focusVisible(nextIndex);
      event.preventDefault();
      return;
    }

    if (event.key === 'ArrowRight') {
      if (entry.hasChildren && !entry.expanded) {
        toggleBranch(entry.item as TreeViewItem);
      } else if (entry.hasChildren) {
        const childIndex = visibleItems.findIndex((item) => item.parentId === entry.id && !item.item.disabled);
        if (childIndex >= 0) focusVisible(childIndex);
      }
      event.preventDefault();
      return;
    }

    if (event.key === 'ArrowLeft') {
      if (entry.hasChildren && entry.expanded) {
        toggleBranch(entry.item as TreeViewItem);
      } else if (entry.parentId) {
        const parentIndex = visibleItems.findIndex((item) => item.id === entry.parentId);
        if (parentIndex >= 0) {
          focusVisible(parentIndex);
        }
      }
      event.preventDefault();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      emitChange(entry.id);
      event.preventDefault();
    }
  }
</script>

<div
  class={['tree-view', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  role="tree"
  aria-label="Tree view"
  {...restProps}
>
  {#each visibleItems as entry, index (entry.id)}
    <div
      class="tree-row"
      role="treeitem"
      aria-level={entry.depth + 1}
      aria-expanded={entry.hasChildren ? (entry.expanded ? 'true' : 'false') : undefined}
      aria-selected={internalValue === entry.id ? 'true' : 'false'}
      aria-disabled={entry.item.disabled ? 'true' : undefined}
      data-depth={entry.depth}
    >
      <div class="tree-item-shell">
        {#if entry.hasChildren}
          <button
            class="tree-branch"
            style={slotStyles.branch}
            type="button"
            disabled={entry.item.disabled}
            tabindex="-1"
            aria-label={entry.expanded ? `Collapse ${entry.item.label}` : `Expand ${entry.item.label}`}
            onclick={(event) => {
              event.stopPropagation();
              toggleBranch(entry.item as TreeViewItem);
            }}
          >
            {entry.expanded ? '▾' : '▸'}
          </button>
        {/if}

        <button
          bind:this={itemRefs[index]}
          class="tree-item"
          style={slotStyles.item}
          type="button"
          data-selected={internalValue === entry.id ? 'true' : 'false'}
          disabled={entry.item.disabled}
          tabindex={index === tabStopIndex && !entry.item.disabled ? 0 : -1}
          onfocus={() => { focusedId = entry.id; }}
          onclick={() => emitChange(entry.id)}
          onkeydown={(event) => handleKeydown(event, entry, index)}
        >
          <span class="tree-copy">
            <span class="tree-label" style={slotStyles.label}>{entry.item.label}</span>
            {#if entry.item.description}
              <span class="tree-description" style={slotStyles.description}>{entry.item.description}</span>
            {/if}
          </span>
        </button>
      </div>
    </div>
  {/each}
</div>

<style>
  .tree-view {
    display: grid;
    gap: var(--dk-tree-gap);
  }

  .tree-item-shell {
    align-items: center;
    display: grid;
    gap: 0.35rem;
    grid-template-columns: auto minmax(0, 1fr);
  }

  .tree-row[data-depth='1'] {
    margin-left: 1rem;
  }

  .tree-item {
    align-items: center;
    background: var(--dk-tree-item-bg);
    border: 0;
    border-radius: var(--dk-tree-item-radius);
    color: var(--dk-tree-item-fg);
    display: flex;
    gap: 0.5rem;
    min-block-size: var(--dk-tree-item-min-height);
    min-inline-size: 0;
    padding-inline: var(--dk-tree-item-inline-padding);
    text-align: left;
    width: 100%;
  }

  .tree-item[data-selected='true'] {
    background: var(--dk-tree-item-bg-selected, var(--dk-tree-item-bg));
    color: var(--dk-tree-item-fg-selected, var(--dk-tree-item-fg));
  }

  .tree-branch {
    background: transparent;
    border: 0;
    color: inherit;
    font-size: var(--dk-tree-branch-size);
    min-block-size: 44px;
    min-inline-size: 44px;
    padding: 0;
  }

  .tree-copy {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  .tree-label {
    font-size: var(--dk-tree-label-size);
    font-weight: var(--dk-tree-label-weight);
    overflow-wrap: anywhere;
  }

  .tree-description {
    color: var(--dk-tree-description-fg);
    font-size: var(--dk-tree-description-size);
  }
</style>
