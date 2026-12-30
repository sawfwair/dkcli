import {
  assertSafeCssCustomPropertyName,
  assertSafeCssValue,
  escapeCssComment,
  fmtOklch,
  hexToOklch,
  type ThemeContract
} from '@dkcli/core';
import type { ThemeCssColorFormat } from './emit-css.ts';
import { assertThemeExportable } from './validate-export.ts';

export type EmitThemeTailwindOptions = {
  /** Color syntax inside `@theme`. Defaults to `oklch`. */
  colorFormat?: ThemeCssColorFormat;
  /** Optional dark theme emitted as `[data-theme="dark"]` overrides after `@theme`. */
  darkTheme?: ThemeContract;
  /** Selector for dark mode overrides. Defaults to `[data-theme="dark"]`. */
  darkSelector?: string;
};

function formatColor(value: string | number, format: ThemeCssColorFormat): string {
  const text = String(value);
  if (format === 'oklch' && /^#[0-9a-f]{6}$/i.test(text)) {
    const [l, c, h] = hexToOklch(text);
    return fmtOklch(l, c, Number.isFinite(h) ? h : 0);
  }
  return text;
}

/** Serializes a DesignKit `ThemeContract` as a Tailwind CSS v4 `@theme` stylesheet. */
export function emitThemeTailwind(
  contract: ThemeContract,
  options: EmitThemeTailwindOptions = {}
): string {
  assertThemeExportable(contract);
  const colorFormat = options.colorFormat ?? 'oklch';
  const darkTheme = options.darkTheme;
  const darkSelector = assertSafeCssValue(options.darkSelector ?? '[data-theme="dark"]', 'dark selector');
  if (darkTheme) {
    assertThemeExportable(darkTheme);
  }

  const themeLines: string[] = [];

  for (const [token, value] of Object.entries(contract.families.color)) {
    const prop = assertSafeCssCustomPropertyName(`--color-${token}`, `color.${token}`);
    themeLines.push(`  ${prop}: ${assertSafeCssValue(formatColor(value, colorFormat), prop)};`);
  }
  for (const [token, value] of Object.entries(contract.families.space)) {
    const prop = assertSafeCssCustomPropertyName(`--spacing-${token}`, `space.${token}`);
    themeLines.push(`  ${prop}: ${assertSafeCssValue(value, prop)};`);
  }
  for (const [token, value] of Object.entries(contract.families.type)) {
    if (token.startsWith('font-')) {
      const prop = assertSafeCssCustomPropertyName(`--${token}`, `type.${token}`);
      themeLines.push(`  ${prop}: ${assertSafeCssValue(value, prop)};`);
    } else {
      const prop = assertSafeCssCustomPropertyName(`--text-${token}`, `type.${token}`);
      themeLines.push(`  ${prop}: ${assertSafeCssValue(value, prop)};`);
    }
  }
  for (const [token, value] of Object.entries(contract.families.radius)) {
    const prop = assertSafeCssCustomPropertyName(`--radius-${token}`, `radius.${token}`);
    themeLines.push(`  ${prop}: ${assertSafeCssValue(value, prop)};`);
  }
  for (const [token, value] of Object.entries(contract.families.elevation)) {
    const prop = assertSafeCssCustomPropertyName(`--shadow-${token}`, `elevation.${token}`);
    themeLines.push(`  ${prop}: ${assertSafeCssValue(value, prop)};`);
  }
  if (contract.families.motion.easing !== undefined) {
    const prop = '--ease-dk';
    themeLines.push(`  ${prop}: ${assertSafeCssValue(contract.families.motion.easing, prop)};`);
  }

  const lines = [
    `/* Tailwind CSS v4 @theme — ${escapeCssComment(contract.name)} */`,
    `/* optimized seed ${escapeCssComment(contract.meta.optimizedSeed)} ratio ${escapeCssComment(contract.meta.ratioName)} */`,
    '@theme {',
    ...themeLines,
    '}'
  ];

  if (darkTheme) {
    const darkLines: string[] = [];
    for (const [token, darkValue] of Object.entries(darkTheme.families.color)) {
      const lightVal = contract.families.color[token];
      const lightFmt = lightVal !== undefined ? formatColor(lightVal, colorFormat) : undefined;
      const darkFmt = formatColor(darkValue, colorFormat);
      if (lightFmt !== darkFmt) {
        const prop = assertSafeCssCustomPropertyName(`--color-${token}`, `color.${token}`);
        darkLines.push(`  ${prop}: ${assertSafeCssValue(darkFmt, prop)};`);
      }
    }
    if (darkLines.length > 0) {
      lines.push('');
      lines.push(`${darkSelector} {`);
      lines.push(...darkLines);
      lines.push('}');
    }
  }

  return lines.join('\n');
}
