import { hexToSrgb, parseCssColor, type ThemeContract } from '@dkcli/core';
import { assertThemeExportable } from './validate-export.ts';

export type FigmaRgba = { r: number; g: number; b: number; a: number };

export type FigmaVariableEntry = {
  id: string;
  name: string;
  resolvedType: 'COLOR' | 'FLOAT' | 'STRING';
  valuesByMode: Record<string, FigmaRgba | number | string>;
};

export type FigmaVariablesPayload = {
  schemaVersion: 1;
  collectionName: string;
  modes: Array<{ modeId: string; name: string }>;
  variables: FigmaVariableEntry[];
};

export type EmitThemeFigmaOptions = {
  /** Optional paired dark theme to emit as a second Figma mode (`Dark`). */
  darkTheme?: ThemeContract;
  /** Collection name. Defaults to `contract.name`. */
  collectionName?: string;
};

function toFigmaRgba(value: string | number): FigmaRgba {
  const hex = parseCssColor(String(value)).hex;
  const [r, g, b] = hexToSrgb(hex);
  return {
    r: parseFloat(r.toFixed(4)),
    g: parseFloat(g.toFixed(4)),
    b: parseFloat(b.toFixed(4)),
    a: 1
  };
}

function parseNumericPx(value: string | number): number | null {
  const text = String(value).trim();
  const px = text.match(/^(\d+(?:\.\d+)?)px$/i);
  if (px) return Number(px[1]);
  const rem = text.match(/^(\d+(?:\.\d+)?)rem$/i);
  if (rem) return Number(rem[1]) * 16;
  const clamp = text.match(/^clamp\(\s*(\d+(?:\.\d+)?)(px|rem)\s*,.*,\s*(\d+(?:\.\d+)?)(px|rem)\s*\)$/i);
  if (clamp) {
    const min = Number(clamp[1]) * (clamp[2].toLowerCase() === 'rem' ? 16 : 1);
    const max = Number(clamp[3]) * (clamp[4].toLowerCase() === 'rem' ? 16 : 1);
    return parseFloat(((min + max) / 2).toFixed(2));
  }
  return null;
}

/** Serializes a DesignKit `ThemeContract` (and optional paired dark theme) into a Figma Variables JSON payload. */
export function emitThemeFigmaVariables(
  contract: ThemeContract,
  options: EmitThemeFigmaOptions = {}
): string {
  assertThemeExportable(contract);
  const darkTheme = options.darkTheme;
  if (darkTheme) {
    assertThemeExportable(darkTheme);
  }

  const lightModeId = 'mode-light';
  const darkModeId = 'mode-dark';
  const modes = darkTheme
    ? [
        { modeId: lightModeId, name: contract.meta.mode === 'dark' ? 'Dark' : 'Light' },
        { modeId: darkModeId, name: darkTheme.meta.mode === 'dark' ? 'Dark' : 'Light' }
      ]
    : [{ modeId: lightModeId, name: contract.meta.mode === 'dark' ? 'Dark' : 'Light' }];

  const variables: FigmaVariableEntry[] = [];

  for (const [token, value] of Object.entries(contract.families.color)) {
    const valuesByMode: Record<string, FigmaRgba> = {
      [lightModeId]: toFigmaRgba(value)
    };
    if (darkTheme && darkTheme.families.color[token] !== undefined) {
      valuesByMode[darkModeId] = toFigmaRgba(darkTheme.families.color[token]);
    }
    variables.push({
      id: `var-color-${token}`,
      name: `color/${token}`,
      resolvedType: 'COLOR',
      valuesByMode
    });
  }

  for (const family of ['space', 'type', 'radius'] as const) {
    for (const [token, value] of Object.entries(contract.families[family])) {
      const px = parseNumericPx(value);
      const darkRaw = darkTheme?.families[family][token];
      const darkPx = darkRaw !== undefined ? parseNumericPx(darkRaw) : null;

      if (px !== null) {
        const valuesByMode: Record<string, number> = { [lightModeId]: px };
        if (darkTheme) valuesByMode[darkModeId] = darkPx ?? px;
        variables.push({
          id: `var-${family}-${token}`,
          name: `${family}/${token}`,
          resolvedType: 'FLOAT',
          valuesByMode
        });
      } else {
        const valuesByMode: Record<string, string> = { [lightModeId]: String(value) };
        if (darkTheme) valuesByMode[darkModeId] = String(darkRaw ?? value);
        variables.push({
          id: `var-${family}-${token}`,
          name: `${family}/${token}`,
          resolvedType: 'STRING',
          valuesByMode
        });
      }
    }
  }

  for (const [token, value] of Object.entries(contract.families.motion)) {
    const valuesByMode: Record<string, string> = { [lightModeId]: String(value) };
    if (darkTheme) valuesByMode[darkModeId] = String(darkTheme.families.motion[token] ?? value);
    variables.push({
      id: `var-motion-${token}`,
      name: `motion/${token}`,
      resolvedType: 'STRING',
      valuesByMode
    });
  }

  const payload: FigmaVariablesPayload = {
    schemaVersion: 1,
    collectionName: options.collectionName ?? contract.name,
    modes,
    variables
  };

  return JSON.stringify(payload, null, 2);
}
