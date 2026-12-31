import { applyAuditFixes, audit, detectDarkModeHazards, type AuditFixResult, type AuditReport, type DarkModeHazard } from './audit.ts';
import { hexToOklch, parseCssColor } from './color.ts';
import { deltaE00 } from './perception.ts';
import type { ThemeProject } from './project.ts';

export type ColorCluster = {
  canonical: string;
  members: string[];
  occurrences: number;
  maxDeltaE: number;
  chroma: number;
  lightness: number;
};

export type ImportCssOptions = {
  name?: string;
  id?: string;
  /** ΔE2000 threshold for merging near-duplicate colors. Defaults to 3.5. */
  clusterThreshold?: number;
  /** Auto-repair dark-mode white-mix and high-opacity white rgba() hazards in the fixed CSS output. Defaults to true. */
  fixDarkModeHazards?: boolean;
};

export type CssImportReport = {
  beforeAudit: AuditReport;
  afterAudit: AuditReport;
  darkModeHazardsBefore: DarkModeHazard[];
  darkModeHazardsAfter: DarkModeHazard[];
  clusters: ColorCluster[];
  duplicateColorCount: number;
  extractedSeed: `#${string}`;
  detectedMode: 'light' | 'dark';
  detectedRatio: string;
  contrastFixes: AuditFixResult;
  darkModeFixCount: number;
  fixedCss: string;
  unifiedDiff: string;
  project: ThemeProject;
};

function slugifyProjectId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'imported-designkit';
}

function normalizeSixDigitHex(input: string): `#${string}` {
  try {
    const parsed = parseCssColor(input).hex.toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(parsed)) return parsed as `#${string}`;
  } catch {
    // fallback below
  }
  return '#295dff';
}

/** Clusters perceptually near-duplicate colors within `threshold` ΔE2000. */
export function clusterCssColors(colors: string[], threshold = 3.5): ColorCluster[] {
  const counts = new Map<string, number>();
  for (const raw of colors) {
    const hex = normalizeSixDigitHex(raw);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }

  // Sort by frequency descending so the most common color becomes the cluster centroid.
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const clusters: ColorCluster[] = [];

  for (const [hex, count] of ranked) {
    let matched: ColorCluster | undefined;
    let matchedDelta = 0;
    for (const cluster of clusters) {
      const d = deltaE00(cluster.canonical, hex);
      if (d <= threshold) {
        matched = cluster;
        matchedDelta = d;
        break;
      }
    }
    if (matched) {
      matched.members.push(hex);
      matched.occurrences += count;
      matched.maxDeltaE = Math.max(matched.maxDeltaE, parseFloat(matchedDelta.toFixed(2)));
    } else {
      const [l, c] = hexToOklch(hex);
      clusters.push({
        canonical: hex,
        members: [hex],
        occurrences: count,
        maxDeltaE: 0,
        chroma: parseFloat((c ?? 0).toFixed(4)),
        lightness: parseFloat((l ?? 0).toFixed(4))
      });
    }
  }

  return clusters;
}

/** Repairs common dark-mode CSS hazards (`color-mix(..., white)` and high-opacity white `rgba()`). */
export function repairDarkModeHazards(css: string): { css: string; count: number } {
  let count = 0;
  let repaired = css.replace(
    /color-mix\(\s*in\s+(?:oklch|oklab|srgb|hsl)\s*,\s*white\s+\d+%[^;)]*\)/gi,
    () => {
      count += 1;
      return 'var(--color-surface-container, var(--surface-low))';
    }
  );
  repaired = repaired.replace(
    /color-mix\(\s*in\s+(?:oklch|oklab|srgb|hsl)\s*,\s*[^;)]*,\s*white(?:\s+\d+%)?\s*\)/gi,
    () => {
      count += 1;
      return 'var(--color-primary-tint, var(--primary-tint))';
    }
  );
  repaired = repaired.replace(
    /rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*(0?\.[5-9]\d*|1(?:\.0+)?)\s*\)/gi,
    () => {
      count += 1;
      return 'var(--color-surface-bright, var(--surface-bright))';
    }
  );
  return { css: repaired, count };
}

/** Creates a compact line-by-line unified diff between original and repaired CSS. */
export function createSimpleUnifiedDiff(before: string, after: string, filename = 'styles.css'): string {
  if (before === after) {
    return `--- a/${filename}\n+++ b/${filename}\n@@ no changes @@`;
  }
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  const maxLen = Math.max(beforeLines.length, afterLines.length);
  const hunks: string[] = [`--- a/${filename}`, `+++ b/${filename}`, `@@ -1,${beforeLines.length} +1,${afterLines.length} @@`];
  for (let i = 0; i < maxLen; i += 1) {
    const a = beforeLines[i];
    const b = afterLines[i];
    if (a === b) {
      if (a !== undefined) hunks.push(` ${a}`);
    } else {
      if (a !== undefined) hunks.push(`-${a}`);
      if (b !== undefined) hunks.push(`+${b}`);
    }
  }
  return hunks.join('\n');
}

/**
 * Ingests an existing CSS stylesheet, clusters near-duplicate colors, extracts the dominant brand
 * seed, mode, and modular scale ratio, repairs APCA contrast and dark-mode hazards, and emits a
 * portable `ThemeProject` alongside before/after audit scores and a unified diff.
 */
export function importCssToProject(css: string, options: ImportCssOptions = {}): CssImportReport {
  const name = options.name?.trim() || 'Imported DesignKit';
  const id = options.id?.trim() || slugifyProjectId(name);
  const clusterThreshold = options.clusterThreshold ?? 3.5;
  const shouldFixDark = options.fixDarkModeHazards ?? true;

  const beforeAudit = audit(css);
  const darkModeHazardsBefore = detectDarkModeHazards(css);

  const allHexes = [
    ...beforeAudit.extracted.textColors.map((entry) => entry.hex),
    ...beforeAudit.extracted.bgColors.map((entry) => entry.hex)
  ];
  const clusters = clusterCssColors(allHexes, clusterThreshold);
  const duplicateColorCount = clusters.reduce((sum, cluster) => sum + Math.max(0, cluster.members.length - 1), 0);

  // Choose the most chromatic mid-lightness brand color weighted by frequency.
  const chromaticCandidates = clusters
    .filter((cluster) => cluster.chroma >= 0.06 && cluster.lightness >= 0.2 && cluster.lightness <= 0.82)
    .sort((a, b) => b.chroma * Math.log2(b.occurrences + 1) - a.chroma * Math.log2(a.occurrences + 1));
  const extractedSeed = normalizeSixDigitHex(chromaticCandidates[0]?.canonical ?? '#295dff');

  // Detect default light vs dark mode from average background lightness.
  const bgLightnesses = beforeAudit.extracted.bgColors.map((entry) => hexToOklch(entry.hex)[0] ?? 0.95);
  const avgBgL = bgLightnesses.length > 0
    ? bgLightnesses.reduce((sum, value) => sum + value, 0) / bgLightnesses.length
    : 0.95;
  const detectedMode: 'light' | 'dark' = avgBgL < 0.45 ? 'dark' : 'light';

  const detectedRatio = beforeAudit.bestTypeScale?.ratioName ?? beforeAudit.bestSpacingScale?.ratioName ?? 'perfect-fourth';

  const contrastFixes = applyAuditFixes(css);
  const darkRepair = shouldFixDark
    ? repairDarkModeHazards(contrastFixes.css)
    : { css: contrastFixes.css, count: 0 };
  const fixedCss = darkRepair.css;

  const afterAudit = audit(fixedCss);
  const darkModeHazardsAfter = detectDarkModeHazards(fixedCss);
  const unifiedDiff = createSimpleUnifiedDiff(css, fixedCss);

  const createdAt = new Date().toISOString();
  const projectTheme: ThemeProject['theme'] = {
    name,
    seed: {
      color: extractedSeed,
      ratio: detectedRatio,
      mode: detectedMode,
      density: 'comfortable',
      motion: 'snappy',
      contrastProfile: 'default'
    },
    fonts: {
      body: 'system-ui, -apple-system, sans-serif',
      display: 'Georgia, serif',
      mono: 'ui-monospace, monospace'
    }
  };

  const project: ThemeProject = {
    schemaVersion: 1,
    id,
    revision: 1,
    theme: projectTheme,
    viewports: [375, 768, 1440],
    history: [
      {
        revision: 1,
        theme: structuredClone(projectTheme),
        viewports: [375, 768, 1440],
        createdAt,
        label: 'Imported from CSS'
      }
    ],
    reviews: []
  };

  return {
    beforeAudit,
    afterAudit,
    darkModeHazardsBefore,
    darkModeHazardsAfter,
    clusters,
    duplicateColorCount,
    extractedSeed,
    detectedMode,
    detectedRatio,
    contrastFixes,
    darkModeFixCount: darkRepair.count,
    fixedCss,
    unifiedDiff,
    project
  };
}
