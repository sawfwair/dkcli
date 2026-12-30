import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { buttonSpec, type ButtonContentMode, type ButtonSize, type ButtonVariant } from './button.spec.js';

export type ButtonCaseAxes = {
  content: ButtonContentMode;
  size: ButtonSize;
  variant: ButtonVariant;
};

export const DEFAULT_BUTTON_THEME: ThemeContract = {
  ...DEFAULT_COMPONENT_THEME,
  name: 'dk-button-default'
};

export function createButtonRegistration(theme: ThemeContract = DEFAULT_BUTTON_THEME): ComponentRegistration {
  return createComponentRegistration({
    spec: buttonSpec,
    theme
  });
}


export function getButtonCompiledStyles(
  theme: ThemeContract = DEFAULT_BUTTON_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(buttonSpec, theme);
}

export function getButtonRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: ButtonCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'Button');
}

export function serializeButtonSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const BUTTON_CASE_KEYS = getComponentCaseKeys(buttonSpec);
