import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { dataGridLiteSpec, type DataGridLiteSize } from './data-grid-lite.spec.js';

export type DataGridLiteCaseAxes = {
  size: DataGridLiteSize;
};

export const DEFAULT_DATA_GRID_LITE_THEME = DEFAULT_COMPONENT_THEME;

export function createDataGridLiteRegistration(
  theme: ThemeContract = DEFAULT_DATA_GRID_LITE_THEME
): ComponentRegistration {
  return createComponentRegistration({
    spec: dataGridLiteSpec,
    theme
  });
}


export function getDataGridLiteCompiledStyles(
  theme: ThemeContract = DEFAULT_DATA_GRID_LITE_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(dataGridLiteSpec, theme);
}

export function getDataGridLiteRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: DataGridLiteCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'DataGridLite');
}

export function serializeDataGridLiteSlotStyles(
  compiledCase: CompiledComponentCase
): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const DATA_GRID_LITE_CASE_KEYS = getComponentCaseKeys(dataGridLiteSpec);
