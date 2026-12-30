import type { CompiledComponentCase, CompiledComponentStyles, ThemeContract } from '@dkcli/core';

import { createComponentRegistration, type ComponentRegistration } from '../contracts.js';
import { getCompiledCase, getCompiledComponentStyles, getComponentCaseKeys, serializeCompiledSlotStyles } from '../shared/recipe.js';
import { DEFAULT_COMPONENT_THEME } from '../shared/theme.js';
import { drawerSpec, type DrawerSide, type DrawerSize } from './drawer.spec.js';

export type DrawerCaseAxes = {
  size: DrawerSize;
  side: DrawerSide;
};

export const DEFAULT_DRAWER_THEME = DEFAULT_COMPONENT_THEME;

export function createDrawerRegistration(
  theme: ThemeContract = DEFAULT_DRAWER_THEME
): ComponentRegistration {
  return createComponentRegistration({
    spec: drawerSpec,
    theme
  });
}


export function getDrawerCompiledStyles(
  theme: ThemeContract = DEFAULT_DRAWER_THEME
): CompiledComponentStyles {
  return getCompiledComponentStyles(drawerSpec, theme);
}

export function getDrawerRecipeCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: DrawerCaseAxes
): CompiledComponentCase {
  return getCompiledCase(recipe, axes, 'Drawer');
}

export function serializeDrawerSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  return serializeCompiledSlotStyles(compiledCase);
}

export const DRAWER_CASE_KEYS = getComponentCaseKeys(drawerSpec);
