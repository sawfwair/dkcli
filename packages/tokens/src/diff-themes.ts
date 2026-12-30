import {
  apcaCheck,
  apcaContrast,
  parseCssColor,
  type ThemeContract,
  type ThemeTokenValue
} from '@dkcli/core';

export type TokenDiffEntry = {
  family: keyof ThemeContract['families'];
  token: string;
  kind: 'added' | 'removed' | 'changed';
  before: ThemeTokenValue | null;
  after: ThemeTokenValue | null;
  deltaE?: number;
};

export type AliasDiffEntry = {
  alias: string;
  kind: 'added' | 'removed' | 'changed';
  before: string | null;
  after: string | null;
};

export type ContrastDiffEntry = {
  pair: string;
  fgToken: string;
  bgToken: string;
  beforeFg: string;
  beforeBg: string;
  afterFg: string;
  afterBg: string;
  beforeLc: number;
  afterLc: number;
  deltaLc: number;
  minLc: number;
  beforePass: boolean;
  afterPass: boolean;
  regression: boolean;
};

export type ThemeDiffReport = {
  before: { name: string; mode: string; ratioName: string; optimizedSeed: string };
  after: { name: string; mode: string; ratioName: string; optimizedSeed: string };
  tokenChanges: TokenDiffEntry[];
  aliasChanges: AliasDiffEntry[];
  contrastChanges: ContrastDiffEntry[];
  summary: {
    added: number;
    removed: number;
    changed: number;
    aliasChanges: number;
    contrastRegressions: number;
    pass: boolean;
  };
};

const FAMILY_KEYS: ReadonlyArray<keyof ThemeContract['families']> = [
  'color',
  'space',
  'type',
  'radius',
  'elevation',
  'motion',
  'state'
];

const SEMANTIC_CONTRAST_PAIRS: ReadonlyArray<{
  pair: string;
  fg: string;
  bg: string;
  fontSize: number;
  fontWeight: number;
}> = [
  { pair: 'Primary action', fg: 'on-primary', bg: 'primary', fontSize: 16, fontWeight: 600 },
  { pair: 'Body on surface', fg: 'on-surface', bg: 'surface', fontSize: 16, fontWeight: 400 },
  { pair: 'Primary container', fg: 'on-primary-container', bg: 'primary-container', fontSize: 16, fontWeight: 500 },
  { pair: 'Error state', fg: 'on-error', bg: 'error', fontSize: 16, fontWeight: 600 },
  { pair: 'Success state', fg: 'on-success', bg: 'success', fontSize: 16, fontWeight: 600 },
  { pair: 'Warning state', fg: 'on-warning', bg: 'warning', fontSize: 16, fontWeight: 600 }
];

function oklchDeltaE(beforeColor: string, afterColor: string): number | undefined {
  try {
    const [l1, c1, h1Raw] = parseCssColor(beforeColor).oklch;
    const [l2, c2, h2Raw] = parseCssColor(afterColor).oklch;
    const h1 = ((Number.isFinite(h1Raw) ? h1Raw : 0) * Math.PI) / 180;
    const h2 = ((Number.isFinite(h2Raw) ? h2Raw : 0) * Math.PI) / 180;
    const a1 = c1 * Math.cos(h1);
    const b1 = c1 * Math.sin(h1);
    const a2 = c2 * Math.cos(h2);
    const b2 = c2 * Math.sin(h2);
    const dist = Math.sqrt((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
    return parseFloat((dist * 100).toFixed(2));
  } catch {
    return undefined;
  }
}

/** Computes token diffs, OKLCH perceptual deltas, and APCA contrast regressions between two themes. */
export function diffThemes(before: ThemeContract, after: ThemeContract): ThemeDiffReport {
  const tokenChanges: TokenDiffEntry[] = [];

  for (const family of FAMILY_KEYS) {
    const beforeFam = before.families[family];
    const afterFam = after.families[family];
    const keys = [...new Set([...Object.keys(beforeFam), ...Object.keys(afterFam)])].sort();

    for (const token of keys) {
      const hasBefore = Object.hasOwn(beforeFam, token);
      const hasAfter = Object.hasOwn(afterFam, token);
      const bVal = hasBefore ? beforeFam[token] : null;
      const aVal = hasAfter ? afterFam[token] : null;

      if (!hasBefore && hasAfter) {
        tokenChanges.push({ family, token, kind: 'added', before: null, after: aVal });
      } else if (hasBefore && !hasAfter) {
        tokenChanges.push({ family, token, kind: 'removed', before: bVal, after: null });
      } else if (String(bVal) !== String(aVal)) {
        const deltaE =
          family === 'color' && bVal !== null && aVal !== null
            ? oklchDeltaE(String(bVal), String(aVal))
            : undefined;
        tokenChanges.push({
          family,
          token,
          kind: 'changed',
          before: bVal,
          after: aVal,
          ...(deltaE !== undefined ? { deltaE } : {})
        });
      }
    }
  }

  const aliasChanges: AliasDiffEntry[] = [];
  const aliasKeys = [...new Set([...Object.keys(before.aliases), ...Object.keys(after.aliases)])].sort();
  for (const alias of aliasKeys) {
    const hasBefore = Object.hasOwn(before.aliases, alias);
    const hasAfter = Object.hasOwn(after.aliases, alias);
    if (!hasBefore && hasAfter) {
      aliasChanges.push({ alias, kind: 'added', before: null, after: after.aliases[alias] });
    } else if (hasBefore && !hasAfter) {
      aliasChanges.push({ alias, kind: 'removed', before: before.aliases[alias], after: null });
    } else if (before.aliases[alias] !== after.aliases[alias]) {
      aliasChanges.push({ alias, kind: 'changed', before: before.aliases[alias], after: after.aliases[alias] });
    }
  }

  const contrastChanges: ContrastDiffEntry[] = [];
  for (const spec of SEMANTIC_CONTRAST_PAIRS) {
    const bFgRaw = before.families.color[spec.fg];
    const bBgRaw = before.families.color[spec.bg];
    const aFgRaw = after.families.color[spec.fg];
    const aBgRaw = after.families.color[spec.bg];
    if (bFgRaw === undefined || bBgRaw === undefined || aFgRaw === undefined || aBgRaw === undefined) {
      continue;
    }

    const beforeFg = parseCssColor(String(bFgRaw)).hex;
    const beforeBg = parseCssColor(String(bBgRaw)).hex;
    const afterFg = parseCssColor(String(aFgRaw)).hex;
    const afterBg = parseCssColor(String(aBgRaw)).hex;

    const bRes = apcaContrast(beforeFg, beforeBg);
    const aRes = apcaContrast(afterFg, afterBg);
    const bCheck = apcaCheck(bRes.Lc, spec.fontSize, spec.fontWeight);
    const aCheck = apcaCheck(aRes.Lc, spec.fontSize, spec.fontWeight);
    const deltaLc = parseFloat((aRes.abs - bRes.abs).toFixed(1));
    const regression = (bCheck.pass && !aCheck.pass) || (!aCheck.pass && deltaLc < 0);

    contrastChanges.push({
      pair: spec.pair,
      fgToken: spec.fg,
      bgToken: spec.bg,
      beforeFg,
      beforeBg,
      afterFg,
      afterBg,
      beforeLc: bRes.abs,
      afterLc: aRes.abs,
      deltaLc,
      minLc: aCheck.minLc,
      beforePass: bCheck.pass,
      afterPass: aCheck.pass,
      regression
    });
  }

  const added = tokenChanges.filter((c) => c.kind === 'added').length;
  const removed = tokenChanges.filter((c) => c.kind === 'removed').length;
  const changed = tokenChanges.filter((c) => c.kind === 'changed').length;
  const contrastRegressions = contrastChanges.filter((c) => c.regression).length;

  return {
    before: {
      name: before.name,
      mode: before.meta.mode,
      ratioName: before.meta.ratioName,
      optimizedSeed: before.meta.optimizedSeed
    },
    after: {
      name: after.name,
      mode: after.meta.mode,
      ratioName: after.meta.ratioName,
      optimizedSeed: after.meta.optimizedSeed
    },
    tokenChanges,
    aliasChanges,
    contrastChanges,
    summary: {
      added,
      removed,
      changed,
      aliasChanges: aliasChanges.length,
      contrastRegressions,
      pass: contrastRegressions === 0
    }
  };
}

/** Formats a theme diff report as terminal text, PR-ready Markdown, or JSON. */
export function formatThemeDiff(
  report: ThemeDiffReport,
  format: 'text' | 'markdown' | 'json' = 'text'
): string {
  if (format === 'json') {
    return JSON.stringify(report, null, 2);
  }

  if (format === 'markdown') {
    const lines = [
      `## Theme diff: ${report.before.name} -> ${report.after.name}`,
      '',
      `- Tokens: **${report.summary.changed} changed**, **${report.summary.added} added**, **${report.summary.removed} removed**, **${report.summary.aliasChanges} alias changes**`,
      `- Contrast regressions: **${report.summary.contrastRegressions}**`,
      '',
      '### Semantic APCA contrast',
      '',
      '| Pair | Before Lc | After Lc | Delta | Min Lc | Status |',
      '| --- | ---: | ---: | ---: | ---: | --- |',
      ...report.contrastChanges.map((entry) => {
        const sign = entry.deltaLc > 0 ? '+' : '';
        const status = entry.regression ? 'REGRESSION' : entry.afterPass ? 'PASS' : 'WARN';
        return `| ${entry.pair} | ${entry.beforeLc} | ${entry.afterLc} | ${sign}${entry.deltaLc} | ${entry.minLc} | ${status} |`;
      })
    ];

    if (report.tokenChanges.length > 0) {
      lines.push(
        '',
        '### Token changes',
        '',
        '| Token | Kind | Before | After | OKLCH ΔE |',
        '| --- | --- | --- | --- | ---: |',
        ...report.tokenChanges.slice(0, 40).map((entry) => {
          const delta = entry.deltaE !== undefined ? String(entry.deltaE) : '—';
          return `| \`${entry.family}.${entry.token}\` | ${entry.kind} | \`${entry.before ?? '—'}\` | \`${entry.after ?? '—'}\` | ${delta} |`;
        })
      );
      if (report.tokenChanges.length > 40) {
        lines.push('', `_...and ${report.tokenChanges.length - 40} more token changes._`);
      }
    }

    return lines.join('\n');
  }

  const lines = [
    `Theme diff: ${report.before.name} (${report.before.optimizedSeed}) -> ${report.after.name} (${report.after.optimizedSeed})`,
    `Tokens: ${report.summary.changed} changed, ${report.summary.added} added, ${report.summary.removed} removed, ${report.summary.aliasChanges} alias changes`,
    `Contrast regressions: ${report.summary.contrastRegressions}`,
    '',
    'Semantic contrast:'
  ];

  for (const entry of report.contrastChanges) {
    const sign = entry.deltaLc > 0 ? '+' : '';
    const status = entry.regression ? 'REGRESSION' : entry.afterPass ? 'PASS' : 'FAIL';
    lines.push(
      `  ${entry.pair.padEnd(20)} Lc ${String(entry.beforeLc).padStart(5)} -> ${String(entry.afterLc).padStart(5)} (${sign}${entry.deltaLc}) [min ${entry.minLc}] ${status}`
    );
  }

  if (report.tokenChanges.length > 0) {
    lines.push('', 'Token changes:');
    for (const entry of report.tokenChanges.slice(0, 25)) {
      const delta = entry.deltaE !== undefined ? ` (ΔE ${entry.deltaE})` : '';
      lines.push(`  [${entry.kind}] ${entry.family}.${entry.token}: ${entry.before ?? '—'} -> ${entry.after ?? '—'}${delta}`);
    }
    if (report.tokenChanges.length > 25) {
      lines.push(`  ...and ${report.tokenChanges.length - 25} more token changes`);
    }
  }

  return lines.join('\n');
}
