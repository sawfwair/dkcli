import type { ThemeContract, ThemeTokenValue } from '@dkcli/core';
import { assertThemeExportable } from './validate-export.ts';

export type DtcgTypographyValue = {
  fontFamily: string;
  fontSize: string;
  fontWeight: number;
  lineHeight: string | number;
  letterSpacing: string;
};

export type DtcgToken = {
  $value: string | number | DtcgTypographyValue;
  $type?: string;
  $description?: string;
};

export type DtcgGroup = {
  $type?: string;
  $description?: string;
  $extensions?: Record<string, unknown>;
  [token: string]: DtcgToken | DtcgGroup | string | Record<string, unknown> | undefined;
};

const FAMILY_DTCG_TYPES: Record<keyof ThemeContract['families'], string> = {
  color: 'color',
  space: 'dimension',
  type: 'dimension',
  radius: 'dimension',
  elevation: 'shadow',
  motion: 'duration',
  state: 'other'
};

function aliasToDtcgRef(value: string, aliases: ThemeContract['aliases']): string {
  if (Object.hasOwn(aliases, value)) {
    return `{alias.${value}}`;
  }
  if (/^[a-z-]+\.[a-z0-9-]+$/i.test(value)) {
    return `{${value}}`;
  }
  return value;
}

/** Serializes a DesignKit `ThemeContract` in W3C Design Tokens Community Group (DTCG) JSON format. */
export function emitThemeDtcg(contract: ThemeContract): string {
  assertThemeExportable(contract);

  const root: DtcgGroup = {
    $description: `DesignKit theme "${contract.name}"`,
    $extensions: {
      'com.dkcli': {
        name: contract.name,
        seed: contract.seed,
        meta: contract.meta
      }
    }
  };

  for (const familyName of Object.keys(FAMILY_DTCG_TYPES) as Array<keyof ThemeContract['families']>) {
    const group: DtcgGroup = { $type: FAMILY_DTCG_TYPES[familyName] };
    for (const [token, value] of Object.entries(contract.families[familyName])) {
      let tokenType: string | undefined;
      if (familyName === 'type' && token.startsWith('font-')) {
        tokenType = 'fontFamily';
      } else if (familyName === 'motion' && token === 'preset') {
        tokenType = 'other';
      } else if (familyName === 'motion' && token === 'easing') {
        tokenType = 'cubicBezier';
      }
      const entry: DtcgToken = { $value: value };
      if (tokenType) {
        entry.$type = tokenType;
      }
      group[token] = entry;
    }
    root[familyName] = group;
  }

  const aliasGroup: DtcgGroup = {
    $description: 'Semantic component aliases'
  };
  for (const [aliasName, target] of Object.entries(contract.aliases)) {
    aliasGroup[aliasName] = {
      $value: aliasToDtcgRef(target, contract.aliases)
    };
  }
  root.alias = aliasGroup;

  const fontBody = String(contract.families.type['font-body'] ?? 'system-ui, sans-serif');
  const fontDisplay = String(contract.families.type['font-display'] ?? fontBody);
  const fontMono = String(contract.families.type['font-mono'] ?? 'ui-monospace, monospace');
  root.typography = {
    $type: 'typography',
    $description: 'Composite semantic typography styles',
    display: {
      $value: {
        fontFamily: fontDisplay,
        fontSize: '{type.3xl}',
        fontWeight: 400,
        lineHeight: 1.08,
        letterSpacing: '-0.03em'
      }
    },
    headline: {
      $value: {
        fontFamily: fontDisplay,
        fontSize: '{type.2xl}',
        fontWeight: 500,
        lineHeight: 1.15,
        letterSpacing: '-0.02em'
      }
    },
    title: {
      $value: {
        fontFamily: fontBody,
        fontSize: '{type.lg}',
        fontWeight: 600,
        lineHeight: 1.3,
        letterSpacing: '-0.01em'
      }
    },
    body: {
      $value: {
        fontFamily: fontBody,
        fontSize: '{type.base}',
        fontWeight: 400,
        lineHeight: 1.55,
        letterSpacing: '0em'
      }
    },
    label: {
      $value: {
        fontFamily: fontBody,
        fontSize: '{type.sm}',
        fontWeight: 600,
        lineHeight: 1.3,
        letterSpacing: '0.01em'
      }
    },
    code: {
      $value: {
        fontFamily: fontMono,
        fontSize: '{type.sm}',
        fontWeight: 500,
        lineHeight: 1.5,
        letterSpacing: '0em'
      }
    }
  };

  return JSON.stringify(root, null, 2);
}

/** Parses W3C DTCG token JSON into DesignKit token family overrides. */
export function parseThemeDtcgOverrides(json: string): Partial<ThemeContract['families']> {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Expected a DTCG JSON object.');
  }

  const source = parsed as Record<string, unknown>;
  const overrides: Partial<ThemeContract['families']> = {};
  const validFamilies = Object.keys(FAMILY_DTCG_TYPES) as Array<keyof ThemeContract['families']>;

  for (const family of validFamilies) {
    const group = source[family];
    if (typeof group !== 'object' || group === null || Array.isArray(group)) {
      continue;
    }
    const familyValues: Record<string, ThemeTokenValue> = {};
    for (const [token, entry] of Object.entries(group as Record<string, unknown>)) {
      if (token.startsWith('$')) continue;
      if (typeof entry === 'object' && entry !== null && !Array.isArray(entry) && '$value' in entry) {
        const val = (entry as { $value: unknown }).$value;
        if (typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val))) {
          familyValues[token] = val;
        }
      }
    }
    if (Object.keys(familyValues).length > 0) {
      overrides[family] = familyValues;
    }
  }

  return overrides;
}
