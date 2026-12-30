<script module lang="ts">
  export type DataGridLiteRow = { id: string } & Record<string, unknown>;
  export type DataGridLiteColumn = {
    key: string;
    header: string;
    align?: 'start' | 'center' | 'end';
    width?: string;
    sortable?: boolean;
    accessor?: string | ((row: DataGridLiteRow) => string | number | null | undefined);
    format?: (value: unknown, row: DataGridLiteRow) => string;
  };

  export type ActiveGridCell = {
    row: number;
    col: number;
  };
</script>

<script lang="ts">
  import { createEventDispatcher, tick, untrack } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ThemeContract } from '@dkcli/core';

  import {
    formatTableValue,
    moveGridCell,
    sortTableRows,
    toggleAllSelection,
    toggleSelection,
    toggleSortDirection,
    type TableSortDirection
  } from '../internal/behavior/index.js';
  import { getThemeContext, resolveComponentTheme } from '../shared/theme-context.js';
  import {
    DEFAULT_DATA_GRID_LITE_THEME,
    getDataGridLiteCompiledStyles,
    getDataGridLiteRecipeCase,
    serializeDataGridLiteSlotStyles
  } from './data-grid-lite.recipe.js';
  import type { DataGridLiteSize } from './data-grid-lite.spec.js';

  const dispatch = createEventDispatcher<{
    sortchange: { sortBy: string; sortDirection: TableSortDirection };
    selectionchange: { ids: string[] };
    activecellchange: { activeCell: ActiveGridCell };
  }>();

  interface Props extends HTMLAttributes<HTMLDivElement> {
    columns?: DataGridLiteColumn[];
    rows?: DataGridLiteRow[];
    caption?: string | undefined;
    description?: string | undefined;
    size?: DataGridLiteSize;
    sortable?: boolean;
    selectable?: boolean;
    pinnedColumns?: number;
    activeCell?: ActiveGridCell | undefined;
    sortBy?: string | undefined;
    sortDirection?: TableSortDirection;
    selectedRowIds?: string[];
    emptyTitle?: string;
    emptyDescription?: string;
    theme?: ThemeContract;
    onSortChange?:
      | ((detail: { sortBy: string; sortDirection: TableSortDirection }) => void)
      | undefined;
    onSelectionChange?: ((detail: { ids: string[] }) => void) | undefined;
    onActiveCellChange?: ((detail: { activeCell: ActiveGridCell }) => void) | undefined;
  }

  let {
    columns = [],
    rows = [],
    caption = undefined,
    description = undefined,
    size = 'md',
    sortable = false,
    selectable = false,
    pinnedColumns = 0,
    activeCell = undefined,
    sortBy = $bindable(undefined),
    sortDirection = $bindable('asc'),
    selectedRowIds = $bindable([]),
    emptyTitle = 'No rows',
    emptyDescription = '',
    theme = undefined,
    onSortChange = undefined,
    onSelectionChange = undefined,
    onActiveCellChange = undefined,
    class: className = '',
    style = '',
    ...restProps
  }: Props = $props();

  const inheritedTheme = getThemeContext();

  let internalSortBy = $state(untrack(() => sortBy));
  let internalSortDirection = $state<TableSortDirection>(untrack(() => sortDirection));
  let internalSelectedRowIds = $state<string[]>(untrack(() => [...selectedRowIds]));
  let previousSelectedKey = $state(untrack(() => selectedRowIds.join('|')));
  let previousSortKey = $state(untrack(() => `${sortBy ?? ''}:${sortDirection}`));
  let internalActiveCell = $state<ActiveGridCell>(untrack(() => activeCell ?? { row: 0, col: selectable ? 1 : 0 }));
  let previousActiveKey = $state(untrack(() => `${activeCell?.row ?? 0}:${activeCell?.col ?? 0}`));
  let headerCheckbox: HTMLInputElement | null = $state(null);
  const cellRefs: HTMLTableCellElement[][] = [];

  const activeTheme = $derived(resolveComponentTheme(theme, inheritedTheme, DEFAULT_DATA_GRID_LITE_THEME));
  const styles = $derived(getDataGridLiteCompiledStyles(activeTheme));
  const compiledCase = $derived(getDataGridLiteRecipeCase(styles, { size }));
  const slotStyles = $derived(serializeDataGridLiteSlotStyles(compiledCase));
  const nextSortKey = $derived(`${sortBy ?? ''}:${sortDirection}`);
  const nextSelectedKey = $derived(selectedRowIds.join('|'));
  const nextActiveKey = $derived(`${activeCell?.row ?? 0}:${activeCell?.col ?? 0}`);

  $effect.pre(() => {
    if (nextSortKey !== previousSortKey) {
      internalSortBy = sortBy;
      internalSortDirection = sortDirection;
      previousSortKey = nextSortKey;
    }
  });
  $effect.pre(() => {
    if (nextSelectedKey !== previousSelectedKey) {
      internalSelectedRowIds = [...selectedRowIds];
      previousSelectedKey = nextSelectedKey;
    }
  });
  $effect.pre(() => {
    if (nextActiveKey !== previousActiveKey) {
      internalActiveCell = activeCell ?? { row: 0, col: selectable ? 1 : 0 };
      previousActiveKey = nextActiveKey;
    }
  });

  const sortedRows = $derived(
    internalSortBy ? sortTableRows(rows, columns, internalSortBy, internalSortDirection) : rows
  );
  const selectableRowIds = $derived(selectable ? sortedRows.map((row: DataGridLiteRow) => row.id) : []);
  const allSelected = $derived(
    selectableRowIds.length > 0 &&
      selectableRowIds.every((rowId: string) => internalSelectedRowIds.includes(rowId))
  );
  const partiallySelected = $derived(
    selectableRowIds.some((rowId: string) => internalSelectedRowIds.includes(rowId)) && !allSelected
  );
  const sortableColumnKeys = $derived(
    new Set(columns.filter((column) => column.sortable ?? sortable).map((column) => column.key))
  );
  const sortStateByColumn = $derived<Record<string, { ariaSort: 'ascending' | 'descending' | 'none'; indicator: string }>>(
    Object.fromEntries(
      columns.map((column) => {
        const sortableColumn = sortableColumnKeys.has(column.key);
        const active = sortableColumn && internalSortBy === column.key;

        return [
          column.key,
          {
            ariaSort: !active ? 'none' : internalSortDirection === 'asc' ? 'ascending' : 'descending',
            indicator: !active ? '↕' : internalSortDirection === 'asc' ? '↑' : '↓'
          }
        ];
      })
    )
  );

  $effect.pre(() => {
    if (headerCheckbox) {
      headerCheckbox.indeterminate = partiallySelected;
    }
  });

  function updateSort(column: DataGridLiteColumn): void {
    if (!sortableColumnKeys.has(column.key)) {
      return;
    }

    const next = toggleSortDirection({
      currentSortBy: internalSortBy,
      currentDirection: internalSortDirection,
      nextColumn: column.key
    });

    internalSortBy = next.sortBy;
    internalSortDirection = next.sortDirection;
    sortBy = next.sortBy;
    sortDirection = next.sortDirection;
    previousSortKey = `${next.sortBy}:${next.sortDirection}`;
    onSortChange?.(next);
    dispatch('sortchange', next);
  }

  function updateSelection(ids: string[]): void {
    internalSelectedRowIds = ids;
    selectedRowIds = ids;
    previousSelectedKey = ids.join('|');
    onSelectionChange?.({ ids });
    dispatch('selectionchange', { ids });
  }

  function updateActiveCell(nextCell: ActiveGridCell, options: { focusTarget?: boolean } = {}): void {
    if (nextCell.row === internalActiveCell.row && nextCell.col === internalActiveCell.col) {
      return;
    }

    internalActiveCell = nextCell;
    onActiveCellChange?.({ activeCell: nextCell });
    dispatch('activecellchange', { activeCell: nextCell });
    if (options.focusTarget ?? true) {
      void tick().then(() => {
        cellRefs[nextCell.row]?.[nextCell.col]?.focus();
      });
    }
  }

  function rowLabel(row: DataGridLiteRow): string {
    const firstColumn = columns[0];
    if (!firstColumn) {
      return row.id;
    }
    return formatTableValue(row, firstColumn);
  }

  function toggleRow(rowId: string): void {
    updateSelection(toggleSelection(internalSelectedRowIds, rowId));
  }

  function toggleAllRows(): void {
    updateSelection(toggleAllSelection(internalSelectedRowIds, selectableRowIds));
  }

  function handleCellKeydown(event: KeyboardEvent): void {
    const nextCell = moveGridCell(
      internalActiveCell,
      event.key,
      Math.max(1, sortedRows.length),
      Math.max(1, columns.length + (selectable ? 1 : 0))
    );
    if (nextCell.row !== internalActiveCell.row || nextCell.col !== internalActiveCell.col) {
      updateActiveCell(nextCell, { focusTarget: true });
      event.preventDefault();
    }
  }

  function stickyOffset(cellIndex: number): string | undefined {
    if (pinnedColumns <= 0 || cellIndex >= pinnedColumns) {
      return undefined;
    }
    return cellIndex === 0 ? '0px' : undefined;
  }

  function registerCell(node: HTMLTableCellElement, position: { row: number; col: number }) {
    cellRefs[position.row] ??= [];
    cellRefs[position.row][position.col] = node;
    return {
      destroy() {
        if (cellRefs[position.row]) {
          delete cellRefs[position.row][position.col];
        }
      }
    };
  }
</script>

<div
  class={['dk-grid', className].filter(Boolean).join(' ')}
  style={[slotStyles.root, style].filter(Boolean).join(' ')}
  data-size={size}
  {...restProps}
>
  {#if caption || description}
    <div class="grid-copy">
      {#if caption}
        <h3 class="grid-caption" style={slotStyles.caption}>{caption}</h3>
      {/if}
      {#if description}
        <p class="grid-description" style={slotStyles.description}>{description}</p>
      {/if}
    </div>
  {/if}

  <div class="grid-shell" style={slotStyles.shell} role="region" aria-label={caption ?? 'Data grid'}>
    <table class="grid-table" role="grid" aria-rowcount={sortedRows.length} aria-colcount={columns.length + (selectable ? 1 : 0)}>
      {#if caption || description}
        <caption class="sr-only">{caption ?? 'Data grid'}{#if description} — {description}{/if}</caption>
      {/if}
      <thead>
        <tr>
          {#if selectable}
            <th
              class="grid-header-cell checkbox-column"
              scope="col"
              role="columnheader"
              style={slotStyles.headerCell}
              style:left={stickyOffset(0)}
              class:pinned={pinnedColumns > 0}
            >
              <label class="checkbox-hit">
                <input
                  bind:this={headerCheckbox}
                  type="checkbox"
                  aria-label="Select all rows"
                  aria-checked={partiallySelected ? 'mixed' : allSelected ? 'true' : 'false'}
                  checked={allSelected}
                  onchange={toggleAllRows}
                />
              </label>
            </th>
          {/if}
          {#each columns as column, columnIndex (column.key)}
            {@const gridColIndex = columnIndex + (selectable ? 1 : 0)}
            <th
              class="grid-header-cell"
              role="columnheader"
              style={slotStyles.headerCell}
              style:width={column.width}
              scope="col"
              aria-sort={sortStateByColumn[column.key]?.ariaSort ?? 'none'}
              data-align={column.align ?? 'start'}
              style:left={stickyOffset(gridColIndex)}
              class:pinned={pinnedColumns > 0 && gridColIndex < pinnedColumns}
            >
              {#if sortableColumnKeys.has(column.key)}
                <button class="sort-button" type="button" style={slotStyles.sortButton} onclick={() => updateSort(column)}>
                  <span>{column.header}</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortStateByColumn[column.key]?.indicator ?? '↕'}
                  </span>
                </button>
              {:else}
                <span>{column.header}</span>
              {/if}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#if sortedRows.length === 0}
          <tr>
            <td class="grid-empty-cell" style={slotStyles.empty} colspan={columns.length + (selectable ? 1 : 0)}>
              <div class="grid-empty">
                <strong>{emptyTitle}</strong>
                {#if emptyDescription}
                  <p>{emptyDescription}</p>
                {/if}
              </div>
            </td>
          </tr>
        {:else}
          {#each sortedRows as row, rowIndex (row.id)}
            <tr class="grid-row" data-selected={internalSelectedRowIds.includes(row.id)}>
              {#if selectable}
                <td
                  use:registerCell={{ row: rowIndex, col: 0 }}
                  class="grid-cell checkbox-column"
                  style={slotStyles.cell}
                  role="gridcell"
                  tabindex={internalActiveCell.row === rowIndex && internalActiveCell.col === 0 ? 0 : -1}
                  onfocus={() => updateActiveCell({ row: rowIndex, col: 0 }, { focusTarget: false })}
                  onkeydown={handleCellKeydown}
                  style:left={stickyOffset(0)}
                  class:pinned={pinnedColumns > 0}
                >
                  <label class="checkbox-hit">
                    <input
                      type="checkbox"
                      checked={internalSelectedRowIds.includes(row.id)}
                      aria-label={`Select row ${rowLabel(row)}`}
                      onchange={() => toggleRow(row.id)}
                    />
                  </label>
                </td>
              {/if}
              {#each columns as column, columnIndex (column.key)}
                {@const gridColIndex = columnIndex + (selectable ? 1 : 0)}
                <td
                  use:registerCell={{ row: rowIndex, col: gridColIndex }}
                  class="grid-cell"
                  role="gridcell"
                  style={slotStyles.cell}
                  tabindex={internalActiveCell.row === rowIndex && internalActiveCell.col === gridColIndex ? 0 : -1}
                  data-selected={internalActiveCell.row === rowIndex && internalActiveCell.col === gridColIndex}
                  data-align={column.align ?? 'start'}
                  onfocus={() => updateActiveCell({ row: rowIndex, col: gridColIndex }, { focusTarget: false })}
                  onkeydown={handleCellKeydown}
                  style:left={stickyOffset(gridColIndex)}
                  class:pinned={pinnedColumns > 0 && gridColIndex < pinnedColumns}
                >
                  {formatTableValue(row, column)}
                </td>
              {/each}
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</div>

<style>
  .dk-grid,
  .grid-copy {
    display: grid;
    gap: var(--dk-grid-gap);
  }

  .grid-caption,
  .grid-description,
  .grid-empty p {
    margin: 0;
  }

  .grid-caption {
    color: var(--dk-grid-caption-color);
    font-size: var(--dk-grid-caption-size);
    font-weight: var(--dk-grid-caption-weight);
  }

  .grid-description {
    color: var(--dk-grid-description-color);
    font-size: var(--dk-grid-description-size);
  }

  .grid-shell {
    background: var(--dk-grid-shell-bg);
    border: 1px solid var(--dk-grid-shell-border);
    border-radius: var(--dk-grid-shell-radius);
    box-shadow: var(--dk-grid-shell-shadow);
    overflow: auto;
  }

  .grid-table {
    border-collapse: separate;
    border-spacing: 0;
    min-width: var(--dk-grid-shell-min-width);
    width: 100%;
  }

  .grid-header-cell,
  .grid-cell {
    background: var(--dk-grid-cell-bg, transparent);
    border-bottom: 1px solid var(--dk-grid-shell-border);
    min-block-size: var(--dk-grid-row-block-size, 44px);
    padding: 0 var(--dk-grid-inline-padding, 0.75rem);
    position: relative;
  }

  .grid-header-cell {
    background: var(--dk-grid-header-bg);
    color: var(--dk-grid-header-fg);
    font-size: var(--dk-grid-header-size);
    font-weight: var(--dk-grid-header-weight);
    top: 0;
    z-index: 2;
  }

  .grid-cell {
    color: var(--dk-grid-cell-fg);
    font-size: var(--dk-grid-cell-size);
  }

  .grid-cell[data-selected='true'] {
    background: var(--dk-grid-cell-active-bg);
    color: var(--dk-grid-cell-active-fg);
    outline: 2px solid color-mix(in srgb, var(--dk-grid-cell-active-fg) 18%, transparent);
    outline-offset: -2px;
  }

  .grid-row[data-selected='true'] .grid-cell {
    background: color-mix(in srgb, var(--dk-grid-cell-active-bg) 30%, var(--dk-grid-cell-bg));
  }

  .sort-button {
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--dk-grid-sort-fg);
    cursor: pointer;
    display: inline-flex;
    gap: 0.35rem;
    min-block-size: var(--dk-grid-sort-target);
    min-inline-size: 44px;
    padding: 0;
  }

  .checkbox-column {
    width: 3rem;
  }

  .checkbox-hit {
    align-items: center;
    display: inline-flex;
    justify-content: center;
    min-block-size: 44px;
    min-inline-size: 44px;
  }

  .pinned {
    position: sticky;
    z-index: 3;
  }

  .sr-only {
    block-size: 1px;
    clip: rect(0 0 0 0);
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
</style>
