import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { progressSpec, type ProgressSize, type ProgressTone } from './progress.spec.js';

export type ProgressCaseAxes = {
  tone: ProgressTone;
  size: ProgressSize;
};

export const DEFAULT_PROGRESS_THEME = DEFAULT_COMPONENT_THEME;

export function createProgressRegistration(
  theme: ThemeContract = DEFAULT_PROGRESS_THEME
): ComponentRegistration {
  return createComponentRegistration({
    spec: progressSpec,
    theme
  });
}


export function getProgressCompiledStyles(
  theme: ThemeContract = DEFAULT_PROGRESS_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(progressSpec, theme);
}

export function getProgressRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: ProgressCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'Progress');
}

export function serializeProgressSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const PROGRESS_CASE_KEYS = getComponentCaseKeys(progressSpec);
