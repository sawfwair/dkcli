import { hexToOklch, hexToSrgb, parseCssColor, srgbToHex, type ThemeContract, type ThemeTokenValue } from '@dkcli/core';
import { diffThemes, type ThemeDiffReport } from './diff-themes.ts';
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

export type ParsedFigmaVariables = {
  collectionName: string;
  variableCount: number;
  lightOverrides: Partial<ThemeContract['families']>;
  darkOverrides: Partial<ThemeContract['families']>;
  extractedSeed: `#${string}` | null;
};

export type FigmaSyncDiff = {
  collectionName: string;
  variableCount: number;
  lightDiff: ThemeDiffReport;
  darkDiff: ThemeDiffReport | null;
  lightOverrides: Partial<ThemeContract['families']>;
  darkOverrides: Partial<ThemeContract['families']>;
};

export type FigmaRestPushPayload = {
  variableCollections: Array<{ action: 'CREATE'; id: string; name: string; initialModeId: string }>;
  variableModes: Array<{ action: 'CREATE'; id: string; name: string; variableCollectionId: string }>;
  variables: Array<{
    action: 'CREATE';
    id: string;
    name: string;
    variableCollectionId: string;
    resolvedType: 'COLOR' | 'FLOAT' | 'STRING';
  }>;
  variableModeValues: Array<{
    variableId: string;
    modeId: string;
    value: FigmaRgba | number | string;
  }>;
};

function isFigmaRgba(value: unknown): value is FigmaRgba {
  if (typeof value !== 'object' || value === null) return false;
  const rec = value as Record<string, unknown>;
  return typeof rec.r === 'number' && typeof rec.g === 'number' && typeof rec.b === 'number';
}

function figmaValueToToken(
  family: string,
  resolvedType: string,
  raw: unknown
): ThemeTokenValue | null {
  if (resolvedType === 'COLOR' && isFigmaRgba(raw)) {
    return srgbToHex(raw.r, raw.g, raw.b);
  }
  if (resolvedType === 'FLOAT' && typeof raw === 'number' && Number.isFinite(raw)) {
    if (family === 'space' || family === 'type' || family === 'radius') {
      return `${parseFloat((raw / 16).toFixed(4))}rem`;
    }
    return raw;
  }
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  return null;
}

const VALID_FAMILIES = new Set<keyof ThemeContract['families']>([
  'color',
  'space',
  'type',
  'radius',
  'elevation',
  'motion',
  'state'
]);

/**
 * Parses either a DesignKit Figma Variables JSON export or a Figma REST API
 * `GET /v1/files/:key/variables/local` response into DesignKit light & dark token overrides.
 */
export function parseFigmaVariables(json: string): ParsedFigmaVariables {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Expected a Figma Variables JSON object.');
  }
  const source = parsed as Record<string, unknown>;

  let collectionName = 'Figma Variables';
  let modes: Array<{ modeId: string; name: string }> = [];
  let entries: FigmaVariableEntry[] = [];

  if (Array.isArray(source.variables)) {
    collectionName = typeof source.collectionName === 'string' ? source.collectionName : collectionName;
    modes = Array.isArray(source.modes)
      ? (source.modes as Array<{ modeId: string; name: string }>)
      : [{ modeId: 'mode-light', name: 'Light' }];
    entries = source.variables as FigmaVariableEntry[];
  } else if (typeof source.meta === 'object' && source.meta !== null) {
    // Official Figma REST API GET /v1/files/:key/variables/local shape
    const meta = source.meta as Record<string, unknown>;
    const collections = (meta.variableCollections ?? {}) as Record<
      string,
      { name?: string; modes?: Array<{ modeId: string; name: string }> }
    >;
    const firstCollection = Object.values(collections)[0];
    if (firstCollection?.name) collectionName = firstCollection.name;
    if (Array.isArray(firstCollection?.modes)) modes = firstCollection.modes;
    const rawVars = (meta.variables ?? {}) as Record<string, FigmaVariableEntry>;
    entries = Object.values(rawVars);
  } else {
    throw new Error('Unrecognized Figma Variables payload shape.');
  }

  const lightModeId =
    modes.find((mode) => /light/i.test(mode.name))?.modeId ?? modes[0]?.modeId ?? 'mode-light';
  const darkModeId = modes.find((mode) => /dark/i.test(mode.name))?.modeId;

  const lightOverrides: Partial<ThemeContract['families']> = {};
  const darkOverrides: Partial<ThemeContract['families']> = {};

  for (const variable of entries) {
    if (!variable || typeof variable.name !== 'string' || typeof variable.valuesByMode !== 'object') {
      continue;
    }
    const [rawFamily, ...rest] = variable.name.split('/');
    const tokenName = rest.join('-').trim();
    if (!rawFamily || !tokenName || !VALID_FAMILIES.has(rawFamily as keyof ThemeContract['families'])) {
      continue;
    }
    const family = rawFamily as keyof ThemeContract['families'];
    const lightRaw = variable.valuesByMode[lightModeId];
    if (lightRaw !== undefined) {
      const converted = figmaValueToToken(family, variable.resolvedType, lightRaw);
      if (converted !== null) {
        (lightOverrides[family] ??= {})[tokenName] = converted;
      }
    }
    if (darkModeId && variable.valuesByMode[darkModeId] !== undefined) {
      const converted = figmaValueToToken(family, variable.resolvedType, variable.valuesByMode[darkModeId]);
      if (converted !== null) {
        (darkOverrides[family] ??= {})[tokenName] = converted;
      }
    }
  }

  // Extract a likely brand seed from color/primary or color/primary-500.
  let extractedSeed: `#${string}` | null = null;
  const candidate = lightOverrides.color?.['primary-500'] ?? lightOverrides.color?.primary;
  if (typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate)) {
    const [, c] = hexToOklch(candidate);
    if (Number.isFinite(c)) {
      extractedSeed = candidate.toLowerCase() as `#${string}`;
    }
  }

  return {
    collectionName,
    variableCount: entries.length,
    lightOverrides,
    darkOverrides,
    extractedSeed
  };
}

function applyOverridesToContract(
  base: ThemeContract,
  overrides: Partial<ThemeContract['families']>
): ThemeContract {
  const next = structuredClone(base);
  for (const [family, values] of Object.entries(overrides)) {
    if (!values) continue;
    const key = family as keyof ThemeContract['families'];
    next.families[key] = { ...next.families[key], ...values };
  }
  return next;
}

/** Diffs pulled Figma variables against current light (and optional dark) DesignKit themes with ΔE & APCA regressions. */
export function diffFigmaVariables(
  figmaJson: string,
  lightTheme: ThemeContract,
  darkTheme?: ThemeContract
): FigmaSyncDiff {
  const parsed = parseFigmaVariables(figmaJson);
  const nextLight = applyOverridesToContract(lightTheme, parsed.lightOverrides);
  const lightDiff = diffThemes(lightTheme, nextLight);

  let darkDiff: ThemeDiffReport | null = null;
  if (darkTheme && Object.keys(parsed.darkOverrides).length > 0) {
    const nextDark = applyOverridesToContract(darkTheme, parsed.darkOverrides);
    darkDiff = diffThemes(darkTheme, nextDark);
  }

  return {
    collectionName: parsed.collectionName,
    variableCount: parsed.variableCount,
    lightDiff,
    darkDiff,
    lightOverrides: parsed.lightOverrides,
    darkOverrides: parsed.darkOverrides
  };
}

/** Builds a Figma REST API `POST /v1/files/:key/variables` mutation payload from DesignKit light/dark themes. */
export function buildFigmaPushPayload(
  lightTheme: ThemeContract,
  options: EmitThemeFigmaOptions = {}
): FigmaRestPushPayload {
  const exported = JSON.parse(emitThemeFigmaVariables(lightTheme, options)) as FigmaVariablesPayload;
  const collectionId = 'dk_collection_1';
  const initialModeId = exported.modes[0]?.modeId ?? 'mode-light';

  return {
    variableCollections: [
      {
        action: 'CREATE',
        id: collectionId,
        name: exported.collectionName,
        initialModeId
      }
    ],
    variableModes: exported.modes.slice(1).map((mode) => ({
      action: 'CREATE',
      id: mode.modeId,
      name: mode.name,
      variableCollectionId: collectionId
    })),
    variables: exported.variables.map((entry) => ({
      action: 'CREATE',
      id: entry.id,
      name: entry.name,
      variableCollectionId: collectionId,
      resolvedType: entry.resolvedType
    })),
    variableModeValues: exported.variables.flatMap((entry) =>
      Object.entries(entry.valuesByMode).map(([modeId, value]) => ({
        variableId: entry.id,
        modeId,
        value
      }))
    )
  };
}
