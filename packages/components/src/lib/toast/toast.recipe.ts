import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { toastSpec, type ToastPlacement } from './toast.spec.js';

export type ToastCaseAxes = {
  placement: ToastPlacement;
};

export const DEFAULT_TOAST_THEME = DEFAULT_COMPONENT_THEME;

export function createToastRegistration(theme: ThemeContract = DEFAULT_TOAST_THEME): ComponentRegistration {
  return createComponentRegistration({
    spec: toastSpec,
    theme
  });
}


export function getToastCompiledStyles(
  theme: ThemeContract = DEFAULT_TOAST_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(toastSpec, theme);
}

export function getToastRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: ToastCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'Toast');
}

export function serializeToastSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const TOAST_CASE_KEYS = getComponentCaseKeys(toastSpec);
