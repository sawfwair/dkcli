import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { alertSpec, type AlertTone } from './alert.spec.js';

export type AlertCaseAxes = {
  tone: AlertTone;
};

export const DEFAULT_ALERT_THEME = DEFAULT_COMPONENT_THEME;

export function createAlertRegistration(theme: ThemeContract = DEFAULT_ALERT_THEME): ComponentRegistration {
  return createComponentRegistration({
    spec: alertSpec,
    theme
  });
}


export function getAlertCompiledStyles(
  theme: ThemeContract = DEFAULT_ALERT_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(alertSpec, theme);
}

export function getAlertRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: AlertCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'Alert');
}

export function serializeAlertSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const ALERT_CASE_KEYS = getComponentCaseKeys(alertSpec);
