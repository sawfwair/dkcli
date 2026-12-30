import {
  assertSafeCssCustomPropertyBody,
  assertSafeCssCustomPropertyName,
  assertSafeCssValue,
  escapeCssComment,
  fmtOklch,
  hexToOklch,
  type ThemeContract
} from '@dkcli/core';
import { assertThemeExportable } from './validate-export.ts';

export type ThemeCssColorFormat = 'hex' | 'oklch';
export type ThemeCssDarkMode = 'attribute' | 'media' | 'light-dark';

export type EmitThemeCssOptions = {
  /** Root selector for emitted custom properties. Defaults to `:root`. */
  selector?: string;
  /** Color syntax to emit for color tokens. Defaults to `hex`. */
  colorFormat?: ThemeCssColorFormat;
  /** Optional paired dark theme to emit alongside the primary theme. */
  darkTheme?: ThemeContract;
  /** Strategy for emitting dark theme overrides when `darkTheme` is supplied. Defaults to `attribute`. */
  darkMode?: ThemeCssDarkMode;
  /** Dark selector when `darkMode` is `attribute`. Defaults to `[data-theme="dark"]`. */
  darkSelector?: string;
  /** Emit an `@supports (color: oklch(0 0 0))` progressive enhancement block with OKLCH colors. */
  oklchFallback?: boolean;
};

function formatColorToken(value: string | number, format: ThemeCssColorFormat): string {
  const text = String(value);
  if (format === 'oklch' && /^#[0-9a-f]{6}$/i.test(text)) {
    const [l, c, h] = hexToOklch(text);
    return fmtOklch(l, c, Number.isFinite(h) ? h : 0);
  }
  return text;
}

function emitFamily(
  prefix: string,
  family: Record<string, string | number>,
  colorFormat: ThemeCssColorFormat = 'hex'
): string[] {
  return Object.entries(family).map(([name, value]) => {
    const propertyName = assertSafeCssCustomPropertyName(`--${prefix}-${name}`, `${prefix}.${name}`);
    const formatted = prefix === 'color' ? formatColorToken(value, colorFormat) : value;
    return `  ${propertyName}: ${assertSafeCssValue(formatted, propertyName)};`;
  });
}

function resolveAlias(value: string, aliases: ThemeContract['aliases']): string {
  if (Object.hasOwn(aliases, value)) {
    const propertyName = assertSafeCssCustomPropertyName(`--${value}`, `alias ${value}`);
    return `var(${propertyName})`;
  }

  const refMatch = value.match(/^([a-z-]+)\.([a-z0-9-]+)$/i);
  if (!refMatch) {
    return assertSafeCssValue(value, 'theme alias');
  }

  const [, prefix, token] = refMatch;
  assertSafeCssCustomPropertyBody(`${prefix}-${token}`, `alias ${value}`);
  return `var(--${prefix}-${token})`;
}

function emitColorFamilyWithLightDark(
  lightColors: Record<string, string | number>,
  darkColors: Record<string, string | number>,
  colorFormat: ThemeCssColorFormat
): string[] {
  return Object.entries(lightColors).map(([name, value]) => {
    const propertyName = assertSafeCssCustomPropertyName(`--color-${name}`, `color.${name}`);
    const lightFormatted = assertSafeCssValue(formatColorToken(value, colorFormat), propertyName);
    const darkRaw = darkColors[name];
    if (darkRaw === undefined) {
      return `  ${propertyName}: ${lightFormatted};`;
    }
    const darkFormatted = assertSafeCssValue(formatColorToken(darkRaw, colorFormat), propertyName);
    if (lightFormatted === darkFormatted) {
      return `  ${propertyName}: ${lightFormatted};`;
    }
    return `  ${propertyName}: light-dark(${lightFormatted}, ${darkFormatted});`;
  });
}

function emitDarkDiffLines(
  light: ThemeContract,
  dark: ThemeContract,
  colorFormat: ThemeCssColorFormat
): string[] {
  const lines: string[] = [];
  const familyNames = ['color', 'space', 'type', 'radius', 'elevation', 'motion', 'state'] as const;
  for (const family of familyNames) {
    const lightFam = light.families[family];
    const darkFam = dark.families[family];
    for (const [token, darkValue] of Object.entries(darkFam)) {
      const lightFormatted =
        lightFam[token] !== undefined
          ? family === 'color'
            ? formatColorToken(lightFam[token], colorFormat)
            : String(lightFam[token])
          : undefined;
      const darkFormatted = family === 'color' ? formatColorToken(darkValue, colorFormat) : String(darkValue);
      if (lightFormatted !== darkFormatted) {
        const propertyName = assertSafeCssCustomPropertyName(`--${family}-${token}`, `${family}.${token}`);
        lines.push(`  ${propertyName}: ${assertSafeCssValue(darkFormatted, propertyName)};`);
      }
    }
  }
  for (const [aliasName, darkTarget] of Object.entries(dark.aliases)) {
    if (light.aliases[aliasName] !== darkTarget) {
      const propertyName = assertSafeCssCustomPropertyName(`--${aliasName}`, `alias ${aliasName}`);
      lines.push(`  ${propertyName}: ${resolveAlias(darkTarget, dark.aliases)};`);
    }
  }
  return lines;
}

/** Serializes theme families and aliases as CSS custom properties in a `:root` (or custom) rule. */
export function emitThemeCss(contract: ThemeContract, options: EmitThemeCssOptions = {}): string {
  assertThemeExportable(contract);
  const selector = assertSafeCssValue(options.selector ?? ':root', 'theme selector');
  const colorFormat = options.colorFormat ?? 'hex';
  const darkTheme = options.darkTheme;
  const darkMode = options.darkMode ?? 'attribute';
  const darkSelector = assertSafeCssValue(options.darkSelector ?? '[data-theme="dark"]', 'dark selector');

  if (darkTheme) {
    assertThemeExportable(darkTheme);
  }

  const useLightDark = Boolean(darkTheme && darkMode === 'light-dark');
  const colorLines = useLightDark && darkTheme
    ? ['  color-scheme: light dark;', ...emitColorFamilyWithLightDark(contract.families.color, darkTheme.families.color, colorFormat)]
    : emitFamily('color', contract.families.color, colorFormat);

  const lines = [
    `/* ${escapeCssComment(contract.name)} */`,
    `/* optimized seed ${escapeCssComment(contract.meta.optimizedSeed)} ratio ${escapeCssComment(contract.meta.ratioName)} */`,
    `${selector} {`,
    ...colorLines,
    ...emitFamily('space', contract.families.space),
    ...emitFamily('type', contract.families.type),
    ...emitFamily('radius', contract.families.radius),
    ...emitFamily('elevation', contract.families.elevation),
    ...emitFamily('motion', contract.families.motion),
    ...emitFamily('state', contract.families.state),
    ...Object.entries(contract.aliases).map(([name, value]) => {
      const propertyName = assertSafeCssCustomPropertyName(`--${name}`, `alias ${name}`);
      return `  ${propertyName}: ${resolveAlias(value, contract.aliases)};`;
    }),
    '}'
  ];

  if (darkTheme && darkMode !== 'light-dark') {
    const diffLines = emitDarkDiffLines(contract, darkTheme, colorFormat);
    if (diffLines.length > 0) {
      lines.push('');
      if (darkMode === 'media') {
        lines.push('@media (prefers-color-scheme: dark) {');
        lines.push(`  ${selector} {`);
        lines.push(...diffLines.map((line) => `  ${line}`));
        lines.push('  }');
        lines.push('}');
      } else {
        lines.push(`${darkSelector} {`);
        lines.push(...diffLines);
        lines.push('}');
      }
    }
  }

  if (options.oklchFallback && colorFormat === 'hex') {
    const oklchColorLines = useLightDark && darkTheme
      ? emitColorFamilyWithLightDark(contract.families.color, darkTheme.families.color, 'oklch')
      : emitFamily('color', contract.families.color, 'oklch');
    lines.push('');
    lines.push('@supports (color: oklch(0 0 0)) {');
    lines.push(`  ${selector} {`);
    lines.push(...oklchColorLines.map((line) => `  ${line}`));
    lines.push('  }');
    if (darkTheme && darkMode !== 'light-dark') {
      const darkOklchDiff = emitDarkDiffLines(contract, darkTheme, 'oklch').filter((line) =>
        line.trim().startsWith('--color-')
      );
      if (darkOklchDiff.length > 0) {
        if (darkMode === 'media') {
          lines.push('  @media (prefers-color-scheme: dark) {');
          lines.push(`    ${selector} {`);
          lines.push(...darkOklchDiff.map((line) => `    ${line}`));
          lines.push('    }');
          lines.push('  }');
        } else {
          lines.push(`  ${darkSelector} {`);
          lines.push(...darkOklchDiff.map((line) => `  ${line}`));
          lines.push('  }');
        }
      }
    }
    lines.push('}');
  }

  return lines.join('\n');
}
