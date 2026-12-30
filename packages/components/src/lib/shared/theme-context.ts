import { getContext, setContext } from 'svelte';
import type { ThemeContract } from '@dkcli/core';

const DK_THEME_CONTEXT_KEY = Symbol.for('@dkcli/components/theme');

export type ThemeContextGetter = () => ThemeContract;

/** Registers a reactive theme getter in Svelte component context for descendant DesignKit components. */
export function setThemeContext(getTheme: ThemeContextGetter): void {
  setContext(DK_THEME_CONTEXT_KEY, getTheme);
}

/** Reads the nearest ancestor ThemeProvider's reactive theme getter, if present. */
export function getThemeContext(): ThemeContextGetter | undefined {
  return getContext<ThemeContextGetter | undefined>(DK_THEME_CONTEXT_KEY);
}

/** Resolves the active theme with precedence: explicit prop > ThemeProvider context > default fallback. */
export function resolveComponentTheme(
  explicitTheme: ThemeContract | undefined,
  inheritedTheme: ThemeContextGetter | undefined,
  fallbackTheme: ThemeContract
): ThemeContract {
  return explicitTheme ?? inheritedTheme?.() ?? fallbackTheme;
}
