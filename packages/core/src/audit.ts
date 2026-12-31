// Extracts CSS values and scores source heuristics without browser rendering.

import { hexToOklch, apcaContrast, apcaCheck, oklchToHex, parseCssColor, solveApcaContrast } from './color.ts';
import { RATIOS } from './scale.ts';

// Types

export type ExtractedColor = { hex: string; selector: string };
export type ExtractedSize = { px: number; selector: string };
export type ExtractedSpacing = { px: number; property: string; selector: string };
export type ColorPair = { text: string; bg: string; selector: string; fontSize: number; fontWeight: number };

export type ExtractedValues = {
  textColors: ExtractedColor[];
  bgColors: ExtractedColor[];
  fontSizes: ExtractedSize[];
  fontWeights: Array<{ weight: number; selector: string }>;
  fontFamilies: Array<{ family: string; selector: string }>;
  spacings: ExtractedSpacing[];
  borderRadii: Array<{ px: number; selector: string }>;
  colorPairs: ColorPair[];
};

export type Issue = { severity: 'fail' | 'warn' | 'info'; message: string };
export type CategoryScore = { score: number; label: string; summary: string; issues: Issue[] };

export type ScaleFit = {
  ratioName: string;
  ratio: number;
  base: number;
  rmse: number;
  values: Array<{ actual: number; expected: number; step: number; deviation: number }>;
};

export type AuditReport = {
  overall: number;
  categories: CategoryScore[];
  extracted: ExtractedValues;
  bestSpacingScale: ScaleFit | null;
  bestTypeScale: ScaleFit | null;
};

export type RenderedAuditInput = {
  mode: 'rendered';
  source: 'url' | 'html';
  url?: string;
  html?: string;
  viewport?: { width: number; height: number };
  dark?: boolean;
};

export type RenderedAuditReport = AuditReport & {
  mode: 'rendered';
  ruleCount: number;
  selectorCount: number;
};

type CssDeclaration = { property: string; value: string };
type CssRuleNode = {
  prelude: string;
  declarations: CssDeclaration[];
  children: CssRuleNode[];
};

// Lightweight CSS tokenizer & nested block parser

function stripCssComments(css: string): string {
  let out = '';
  let quote: '' | '"' | "'" = '';
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < css.length) {
        out += css[++i];
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

function findMatchingBrace(text: string, openIndex: number): number {
  let depth = 0;
  let quote: '' | '"' | "'" = '';
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

function parseBlockContent(body: string): { declarations: CssDeclaration[]; children: CssRuleNode[] } {
  const declarations: CssDeclaration[] = [];
  const children: CssRuleNode[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: '' | '"' | "'" = '';

  const pushDeclaration = (raw: string): void => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('@')) return;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) return;
    const property = trimmed.slice(0, colon).trim().toLowerCase();
    const value = trimmed
      .slice(colon + 1)
      .replace(/\s*!important\s*$/i, '')
      .trim();
    if (property && value) {
      declarations.push({ property, value });
    }
  };

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }
    if (ch === '[') {
      bracketDepth++;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0) {
      if (ch === ';') {
        pushDeclaration(body.slice(start, i));
        start = i + 1;
      } else if (ch === '{') {
        const prelude = body.slice(start, i).trim();
        const closeIndex = findMatchingBrace(body, i);
        const inner = body.slice(i + 1, closeIndex);
        if (prelude) {
          const parsedInner = parseBlockContent(inner);
          children.push({
            prelude,
            declarations: parsedInner.declarations,
            children: parsedInner.children
          });
        }
        i = closeIndex;
        start = closeIndex + 1;
      }
    }
  }

  if (start < body.length) {
    pushDeclaration(body.slice(start));
  }

  return { declarations, children };
}

const SKIPPED_AT_RULE_RE = /^@(?:(?:-webkit-|-moz-|-o-)?keyframes|font-face|property|counter-style|page|font-palette-values)\b/i;
const CONTAINER_AT_RULE_RE = /^@(?:media|supports|layer|container|scope|document|starting-style)\b/i;
const ROOT_SELECTOR_RE = /(?:^|,)\s*(?::root|html|:host)\s*(?:,|$)/i;

function combineSelectors(parent: string, child: string): string {
  const cleanChild = child.replace(/\s+/g, ' ').trim();
  if (!parent) return cleanChild;
  if (cleanChild.includes('&')) {
    return cleanChild.replace(/&/g, parent);
  }
  return `${parent} ${cleanChild}`.trim();
}

function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let start = 0;
  let depth = 0;
  let quote: '' | '"' | "'" = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
    } else if (ch === ',' && depth === 0) {
      args.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(input.slice(start).trim());
  return args;
}

function findMatchingParen(text: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function resolveCssVars(
  value: string,
  vars: Map<string, string>,
  seen: Set<string> = new Set()
): string {
  let result = '';
  let i = 0;
  while (i < value.length) {
    const matchIndex = value.toLowerCase().indexOf('var(', i);
    if (matchIndex === -1) {
      result += value.slice(i);
      break;
    }
    result += value.slice(i, matchIndex);
    const openParen = matchIndex + 3;
    const closeParen = findMatchingParen(value, openParen);
    if (closeParen === -1) {
      result += value.slice(matchIndex);
      break;
    }
    const inner = value.slice(openParen + 1, closeParen);
    const [rawName, ...fallbackParts] = splitTopLevelArgs(inner);
    const name = rawName.trim();
    const fallback = fallbackParts.join(', ').trim();

    if (name.startsWith('--') && vars.has(name) && !seen.has(name)) {
      const nextSeen = new Set(seen);
      nextSeen.add(name);
      result += resolveCssVars(vars.get(name)!, vars, nextSeen);
    } else if (fallback) {
      result += resolveCssVars(fallback, vars, seen);
    } else {
      result += value.slice(matchIndex, closeParen + 1);
    }
    i = closeParen + 1;
  }
  return result;
}

// CSS value extraction

const NON_COLOR_KEYWORDS = new Set([
  'transparent',
  'currentcolor',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
  'none',
  'auto'
]);

function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): string => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * Math.max(0, Math.min(1, c))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function colorToHex(raw: string, branch: 'light' | 'dark' = 'light'): string | null {
  const val = raw.trim();
  if (!val || NON_COLOR_KEYWORDS.has(val.toLowerCase())) return null;

  // light-dark(lightColor, darkColor) -> evaluate the requested branch
  const ldIdx = val.toLowerCase().indexOf('light-dark(');
  if (ldIdx !== -1) {
    const open = ldIdx + 'light-dark'.length;
    const close = findMatchingParen(val, open);
    if (close !== -1) {
      const [lightArg, darkArg] = splitTopLevelArgs(val.slice(open + 1, close));
      const chosen = branch === 'dark' ? (darkArg ?? lightArg) : lightArg;
      if (chosen) return colorToHex(chosen, branch);
    }
  }

  // Hex
  const hexM = val.match(/#([0-9a-fA-F]{3,8})\b/);
  if (hexM) {
    let h = hexM[1];
    if (h.length === 3 || h.length === 4) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length >= 6) return '#' + h.slice(0, 6).toLowerCase();
  }
  // rgb/rgba (legacy comma or modern space syntax)
  const rgbM = val.match(/rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)/i);
  if (rgbM) {
    const toByte = (token: string): number => {
      const num = token.endsWith('%') ? (Number.parseFloat(token) / 100) * 255 : Number.parseFloat(token);
      return Math.round(Math.max(0, Math.min(255, num)));
    };
    return '#' + [rgbM[1], rgbM[2], rgbM[3]].map((c) => toByte(c).toString(16).padStart(2, '0')).join('');
  }
  // hsl/hsla (legacy comma or modern space syntax)
  const hslM = val.match(/hsla?\(\s*([\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%/i);
  if (hslM) return hslToHex(Number(hslM[1]), Number(hslM[2]), Number(hslM[3]));
  // oklch (supports both 0..1 and 0%..100% lightness)
  const oklchM = val.match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i);
  if (oklchM) {
    const l = oklchM[2] === '%' ? Number(oklchM[1]) / 100 : Number(oklchM[1]);
    return oklchToHex(l, Number(oklchM[3]), Number(oklchM[4]));
  }
  // Modern CSS color spaces, color-mix, and named colors via colorjs.io
  const colorFnM = val.match(/(?:oklab|lab|lch|color|color-mix)\([^)]*(?:\([^)]*\)[^)]*)*\)/i);
  const candidate = colorFnM ? colorFnM[0] : /^[a-z]+$/i.test(val) ? val : null;
  if (candidate && !NON_COLOR_KEYWORDS.has(candidate.toLowerCase())) {
    try {
      return parseCssColor(candidate).hex.toLowerCase();
    } catch {
      return null;
    }
  }
  return null;
}

function parsePxValue(val: string): number | null {
  const trimmed = val.trim();
  // clamp(min, preferred, max) -> evaluate average of min and max bounds
  const clampIdx = trimmed.toLowerCase().indexOf('clamp(');
  if (clampIdx !== -1) {
    const open = clampIdx + 'clamp'.length;
    const close = findMatchingParen(trimmed, open);
    if (close !== -1) {
      const args = splitTopLevelArgs(trimmed.slice(open + 1, close));
      if (args.length === 3) {
        const minPx = parsePxValue(args[0]);
        const maxPx = parsePxValue(args[2]);
        if (minPx !== null && maxPx !== null) {
          return parseFloat(((minPx + maxPx) / 2).toFixed(2));
        }
        return maxPx ?? minPx;
      }
    }
  }
  const pxM = trimmed.match(/([\d.]+)\s*px/i);
  if (pxM) return Number(pxM[1]);
  const remM = trimmed.match(/([\d.]+)\s*rem/i);
  if (remM) return Number(remM[1]) * 16;
  const emM = trimmed.match(/([\d.]+)\s*em/i);
  if (emM) return Number(emM[1]) * 16;
  return null;
}

function tokenizeCssValues(val: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    const ch = val[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) {
      const piece = val.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = val.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseSpacingValues(val: string): number[] {
  const parts = tokenizeCssValues(val).filter(
    (p) => !p.includes('auto') && !p.includes('%') && !p.toLowerCase().includes('var(')
  );
  return parts.map(parsePxValue).filter((v): v is number => v !== null && v > 0);
}

function resolveWeight(w: string): number {
  const map: Record<string, number> = { normal: 400, bold: 700, lighter: 300, bolder: 600 };
  return map[w.toLowerCase()] ?? (Number(w) || 400);
}

function collectRootVars(nodes: CssRuleNode[], vars: Map<string, string>): void {
  for (const node of nodes) {
    if (SKIPPED_AT_RULE_RE.test(node.prelude)) continue;
    if (CONTAINER_AT_RULE_RE.test(node.prelude)) {
      collectRootVars(node.children, vars);
      continue;
    }
    if (ROOT_SELECTOR_RE.test(node.prelude)) {
      for (const decl of node.declarations) {
        if (decl.property.startsWith('--')) {
          vars.set(decl.property, decl.value);
        }
      }
    }
    collectRootVars(node.children, vars);
  }
}

/** Extracts supported declaration values from source CSS (including comments, nesting, at-rules, and :root var() tokens) without browser rendering. */
export function extractCssValues(css: string): ExtractedValues {
  const cleaned = stripCssComments(css);
  const root = parseBlockContent(cleaned);
  const globalVars = new Map<string, string>();
  collectRootVars(root.children, globalVars);

  const textColors: ExtractedColor[] = [];
  const bgColors: ExtractedColor[] = [];
  const fontSizes: ExtractedSize[] = [];
  const fontWeights: Array<{ weight: number; selector: string }> = [];
  const fontFamilies: Array<{ family: string; selector: string }> = [];
  const spacings: ExtractedSpacing[] = [];
  const borderRadii: Array<{ px: number; selector: string }> = [];
  const colorPairs: ColorPair[] = [];

  const visitNodes = (nodes: CssRuleNode[], parentSelector: string, inheritedVars: Map<string, string>): void => {
    for (const node of nodes) {
      if (SKIPPED_AT_RULE_RE.test(node.prelude)) continue;
      if (CONTAINER_AT_RULE_RE.test(node.prelude)) {
        visitNodes(node.children, parentSelector, inheritedVars);
        continue;
      }

      const selector = combineSelectors(parentSelector, node.prelude);
      const localVars = new Map(inheritedVars);
      for (const decl of node.declarations) {
        if (decl.property.startsWith('--')) {
          localVars.set(decl.property, decl.value);
        }
      }

      let textHex: string | null = null;
      let bgHex: string | null = null;
      let fSize = 16;
      let fWeight = 400;

      for (const decl of node.declarations) {
        if (decl.property.startsWith('--')) continue;
        const resolved = resolveCssVars(decl.value, localVars);

        if (decl.property === 'color') {
          const hex = colorToHex(resolved);
          if (hex) {
            textColors.push({ hex, selector });
            textHex = hex;
          }
        } else if (decl.property === 'background-color' || decl.property === 'background') {
          if (!resolved.includes('url(') && !resolved.includes('gradient')) {
            const hex = colorToHex(resolved);
            if (hex) {
              bgColors.push({ hex, selector });
              bgHex = hex;
            }
          }
        } else if (decl.property === 'font-size') {
          const px = parsePxValue(resolved);
          if (px && px > 0) {
            fontSizes.push({ px, selector });
            fSize = px;
          }
        } else if (decl.property === 'font-weight') {
          const token = resolved.split(/\s+/)[0] ?? '';
          if (token) {
            const w = resolveWeight(token);
            fontWeights.push({ weight: w, selector });
            fWeight = w;
          }
        } else if (decl.property === 'font-family') {
          const family = resolved.split(',')[0].trim().replace(/["']/g, '');
          if (
            family &&
            !['serif', 'sans-serif', 'monospace', 'cursive', 'system-ui', 'inherit'].includes(family.toLowerCase())
          ) {
            fontFamilies.push({ family, selector });
          }
        } else if (
          /^(?:margin|padding|gap)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/.test(
            decl.property
          )
        ) {
          const baseProp = decl.property.split('-')[0];
          const vals = parseSpacingValues(resolved);
          for (const px of vals) spacings.push({ px, property: baseProp, selector });
        } else if (decl.property === 'border-radius') {
          const vals = parseSpacingValues(resolved);
          for (const px of vals) borderRadii.push({ px, selector });
        }
      }

      if (textHex) {
        colorPairs.push({ text: textHex, bg: bgHex || '#ffffff', selector, fontSize: fSize, fontWeight: fWeight });
      }

      if (node.children.length > 0) {
        visitNodes(node.children, selector, localVars);
      }
    }
  };

  visitNodes(root.children, '', globalVars);

  return { textColors, bgColors, fontSizes, fontWeights, fontFamilies, spacings, borderRadii, colorPairs };
}

// Scale fitting

/** Finds the named ratio and base size with the lowest scale-fitting error. */
export function fitScale(values: number[]): ScaleFit {
  const sorted = [...new Set(values.map(v => Math.round(v * 2) / 2))].sort((a, b) => a - b).filter(v => v > 0);
  if (sorted.length < 2) return { ratioName: 'none', ratio: 1, base: sorted[0] || 16, rmse: 0, values: [] };

  let best: ScaleFit = { ratioName: 'none', ratio: 1, base: 16, rmse: Infinity, values: [] };

  const allRatios = Object.entries(RATIOS);

  for (const [name, ratio] of allRatios) {
    // Estimate base from each value
    const baseEstimates = sorted.map(v => {
      const logStep = Math.log(v) / Math.log(ratio);
      return v / Math.pow(ratio, Math.round(logStep));
    });
    const medianBase = baseEstimates.sort((a, b) => a - b)[Math.floor(baseEstimates.length / 2)];

    // Search around the median estimate
    for (let base = Math.max(1, medianBase - 4); base <= medianBase + 4; base += 0.5) {
      const mappedValues = sorted.map(v => {
        const step = Math.round(Math.log(v / base) / Math.log(ratio));
        const expected = base * Math.pow(ratio, step);
        const deviation = Math.abs(v - expected);
        return { actual: v, expected: parseFloat(expected.toFixed(1)), step, deviation: parseFloat(deviation.toFixed(1)) };
      });

      const rmse = Math.sqrt(mappedValues.reduce((s, m) => s + m.deviation * m.deviation, 0) / mappedValues.length);

      if (rmse < best.rmse) {
        best = { ratioName: name, ratio, base: parseFloat(base.toFixed(1)), rmse: parseFloat(rmse.toFixed(2)), values: mappedValues };
      }
    }
  }

  return best;
}

// Scoring functions

export function scoreColorCoherence(values: ExtractedValues): CategoryScore {
  const allHexes = [...new Set([...values.textColors.map(c => c.hex), ...values.bgColors.map(c => c.hex)])];
  if (allHexes.length === 0) return { score: 5, label: 'Color', summary: 'No colors detected', issues: [] };

  const oklchColors = allHexes.map(hex => ({ hex, oklch: hexToOklch(hex) }));
  const chromatic = oklchColors.filter(c => c.oklch[1] > 0.03);
  const achromatic = oklchColors.filter(c => c.oklch[1] <= 0.03);

  if (chromatic.length === 0) return { score: 7, label: 'Color', summary: `${allHexes.length} colors, all achromatic`, issues: [] };

  // Cluster hues
  const hues = chromatic.map(c => c.oklch[2]).sort((a, b) => a - b);
  const clusters: number[][] = [[hues[0]]];
  for (let i = 1; i < hues.length; i++) {
    const gap = hues[i] - hues[i - 1];
    if (gap > 30) clusters.push([hues[i]]);
    else clusters[clusters.length - 1].push(hues[i]);
  }
  const centroids = clusters.map(c => c.reduce((s, h) => s + h, 0) / c.length);

  // Check harmony patterns
  const HARMONIES: Record<string, number[]> = {
    complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240],
    'split-comp': [0, 150, 210], tetradic: [0, 90, 180, 270],
  };

  let bestHarmony = 'none';
  let bestError = 1;

  for (const [name, offsets] of Object.entries(HARMONIES)) {
    if (centroids.length > offsets.length) continue;
    for (const anchor of centroids) {
      const expected = offsets.map(o => (anchor + o) % 360);
      let totalErr = 0;
      for (const c of centroids) {
        const minDist = Math.min(...expected.map(e => {
          const d = Math.abs(c - e);
          return Math.min(d, 360 - d);
        }));
        totalErr += (minDist / 180) * (minDist / 180);
      }
      const err = totalErr / centroids.length;
      if (err < bestError) { bestError = err; bestHarmony = name; }
    }
  }

  let score = 10 * (1 - Math.min(bestError, 1));

  // Neutral tinting bonus
  if (achromatic.length > 0) {
    const tintedCount = achromatic.filter(c => c.oklch[1] > 0.003).length;
    if (tintedCount > achromatic.length * 0.5) score = Math.min(10, score + 0.5);
  }

  // Compactness penalty
  if (centroids.length > 6) score = Math.max(0, score - (centroids.length - 6) * 0.5);

  const issues: Issue[] = [];
  if (bestError > 0.3) issues.push({ severity: 'warn', message: `No clear color harmony detected (best: ${bestHarmony}, error ${bestError.toFixed(2)})` });

  return {
    score: parseFloat(score.toFixed(1)),
    label: 'Color',
    summary: `${centroids.length} hue${centroids.length !== 1 ? 's' : ''}, ${bestHarmony} harmony, ${achromatic.length} neutrals`,
    issues,
  };
}

/** Scores APCA checks for color pairs extracted from individual source rules. */
export function scoreContrast(values: ExtractedValues): CategoryScore {
  if (values.colorPairs.length === 0) return { score: 5, label: 'Contrast', summary: 'No text and background pairs detected', issues: [] };

  let passing = 0;
  const issues: Issue[] = [];

  for (const pair of values.colorPairs) {
    const result = apcaContrast(pair.text, pair.bg);
    const check = apcaCheck(result.Lc, pair.fontSize, pair.fontWeight);
    if (check.pass) {
      passing++;
    } else {
      issues.push({
        severity: 'fail',
        message: `${pair.text} on ${pair.bg}, ${pair.fontSize} px, weight ${pair.fontWeight}: Lc ${result.abs} < ${check.minLc}`,
      });
    }
  }

  const score = parseFloat((10 * passing / values.colorPairs.length).toFixed(1));
  return {
    score,
    label: 'Contrast',
    summary: `${passing}/${values.colorPairs.length} pairs pass APCA`,
    issues,
  };
}

export function scoreSpacing(values: ExtractedValues): CategoryScore {
  const unique = [...new Set(values.spacings.map(s => Math.round(s.px * 2) / 2))].filter(v => v > 0);
  if (unique.length < 3) return { score: 5, label: 'Spacing', summary: `${unique.length} spacing values; at least 3 required`, issues: [] };

  const fit = fitScale(unique);
  const score = parseFloat(Math.max(0, Math.min(10, 10 * (1 - fit.rmse / 8))).toFixed(1));
  const issues: Issue[] = fit.values
    .filter(v => v.deviation > 2)
    .map(v => ({ severity: 'warn' as const, message: `${v.actual} px off scale (expected ${v.expected} px, deviation ${v.deviation} px)` }));

  return {
    score,
    label: 'Spacing',
    summary: `Best fit: ${fit.ratioName}, ${fit.base} px base, root mean square error ${fit.rmse} px`,
    issues,
  };
}

export function scoreTypography(values: ExtractedValues): CategoryScore {
  const unique = [...new Set(values.fontSizes.map(s => Math.round(s.px * 2) / 2))].filter(v => v > 0).sort((a, b) => a - b);
  if (unique.length < 2) return { score: 5, label: 'Typography', summary: `${unique.length} font sizes; at least 2 required`, issues: [] };

  const fit = fitScale(unique);
  let score = Math.max(0, Math.min(10, 10 * (1 - fit.rmse / 6)));

  // Check for adjacent font sizes with a ratio below 1.1.
  const issues: Issue[] = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const ratio = unique[i + 1] / unique[i];
    if (ratio < 1.1) {
      issues.push({ severity: 'warn', message: `${unique[i]} px and ${unique[i + 1]} px: ratio ${ratio.toFixed(2)} is below 1.1` });
      score = Math.max(0, score - 1);
    }
  }

  return {
    score: parseFloat(score.toFixed(1)),
    label: 'Typography',
    summary: `${unique.length} sizes, best fit: ${fit.ratioName}, ${fit.base} px base`,
    issues,
  };
}

export function scoreConsistency(values: ExtractedValues): CategoryScore {
  const uniqueColors = [...new Set([...values.textColors.map(c => c.hex), ...values.bgColors.map(c => c.hex)])];
  const uniqueSpacings = [...new Set(values.spacings.map(s => Math.round(s.px * 2) / 2))].filter(v => v > 0);
  const uniqueSizes = [...new Set(values.fontSizes.map(s => Math.round(s.px * 2) / 2))];
  const uniqueRadii = [...new Set(values.borderRadii.map(r => Math.round(r.px)))];

  let score = 10;
  const issues: Issue[] = [];

  // Near-duplicate colors (OKLCH distance < 0.05)
  let nearDupeColors = 0;
  for (let i = 0; i < uniqueColors.length; i++) {
    for (let j = i + 1; j < uniqueColors.length; j++) {
      const [l1, c1] = hexToOklch(uniqueColors[i]);
      const [l2, c2] = hexToOklch(uniqueColors[j]);
      const dist = Math.sqrt((l1 - l2) ** 2 + (c1 - c2) ** 2);
      if (dist < 0.05 && dist > 0.001) {
        nearDupeColors++;
        if (nearDupeColors <= 3) issues.push({ severity: 'warn', message: `Near-duplicate colors: ${uniqueColors[i]} ≈ ${uniqueColors[j]}` });
      }
    }
  }

  // Near-duplicate spacings (within 1px)
  let nearDupeSpacing = 0;
  const sortedSpacing = uniqueSpacings.sort((a, b) => a - b);
  for (let i = 0; i < sortedSpacing.length - 1; i++) {
    if (sortedSpacing[i + 1] - sortedSpacing[i] <= 1 && sortedSpacing[i + 1] - sortedSpacing[i] > 0) {
      nearDupeSpacing++;
      issues.push({ severity: 'warn', message: `Near-duplicate spacing: ${sortedSpacing[i]}px ≈ ${sortedSpacing[i + 1]}px` });
    }
  }

  score -= nearDupeColors * 0.4;
  score -= nearDupeSpacing * 0.5;
  if (uniqueColors.length > 20) score -= (uniqueColors.length - 20) * 0.2;
  if (uniqueSpacings.length > 15) score -= (uniqueSpacings.length - 15) * 0.3;

  return {
    score: parseFloat(Math.max(0, Math.min(10, score)).toFixed(1)),
    label: 'Consistency',
    summary: `${uniqueColors.length} colors${nearDupeColors > 0 ? ` (${nearDupeColors} near duplicates)` : ''}, ${uniqueSpacings.length} spacing values, ${uniqueSizes.length} font sizes, ${uniqueRadii.length} radii`,
    issues,
  };
}

export function scoreGridAlignment(values: ExtractedValues): CategoryScore {
  const allPx = [
    ...values.spacings.map(s => s.px),
    ...values.borderRadii.map(r => r.px),
  ].filter(v => v > 0);

  if (allPx.length < 3) return { score: 5, label: 'Grid', summary: 'At least 3 spacing or radius values required', issues: [] };

  let bestBase = 4;
  let bestPct = 0;

  for (const base of [4, 6, 8, 10, 12]) {
    const aligned = allPx.filter(v => Math.abs(v % base) < 0.5 || Math.abs(v % base - base) < 0.5).length;
    const pct = aligned / allPx.length;
    if (pct > bestPct) { bestPct = pct; bestBase = base; }
  }

  const score = parseFloat((10 * bestPct).toFixed(1));
  const issues: Issue[] = [];
  if (bestPct < 0.8) {
    const offGrid = allPx.filter(v => Math.abs(v % bestBase) >= 0.5 && Math.abs(v % bestBase - bestBase) >= 0.5);
    const unique = [...new Set(offGrid.map(v => Math.round(v * 10) / 10))].slice(0, 5);
    issues.push({ severity: 'warn', message: `Off-grid values: ${unique.map(value => `${value} px`).join(', ')}` });
  }

  return {
    score,
    label: 'Grid',
    summary: `${Math.round(bestPct * 100)}% on a ${bestBase} px grid`,
    issues,
  };
}

// Source audit

/** Scores source CSS heuristics without resolving the cascade or rendering elements. */
export function audit(css: string): AuditReport {
  const extracted = extractCssValues(css);

  const categories = [
    scoreColorCoherence(extracted),
    scoreContrast(extracted),
    scoreSpacing(extracted),
    scoreTypography(extracted),
    scoreConsistency(extracted),
    scoreGridAlignment(extracted),
  ];

  const darkHazards = detectDarkModeHazards(css);
  if (darkHazards.length > 0) {
    const consistency = categories[4];
    for (const hazard of darkHazards.slice(0, 5)) {
      consistency.issues.push({
        severity: 'warn',
        message: `Dark-mode hazard in ${hazard.selector} (${hazard.property}): ${hazard.reason}`
      });
    }
  }

  const weights = [0.20, 0.25, 0.15, 0.15, 0.15, 0.10];
  const overall = Math.round(categories.reduce((sum, cat, i) => sum + cat.score * weights[i], 0) * 10);

  const uniqueSpacings = [...new Set(extracted.spacings.map(s => Math.round(s.px * 2) / 2))].filter(v => v > 0);
  const uniqueSizes = [...new Set(extracted.fontSizes.map(s => Math.round(s.px * 2) / 2))].filter(v => v > 0);

  return {
    overall: Math.min(100, Math.max(0, overall)),
    categories,
    extracted,
    bestSpacingScale: uniqueSpacings.length >= 3 ? fitScale(uniqueSpacings) : null,
    bestTypeScale: uniqueSizes.length >= 2 ? fitScale(uniqueSizes) : null,
  };
}

// Formatters

/** Formats heuristic scores and up to 10 issues as CSS comments. */
export function formatAuditCss(report: AuditReport): string {
  const lines = [`/* Source heuristic score: ${report.overall}/100 */`, `/*`];
  for (const cat of report.categories) {
    lines.push(` * ${cat.label.padEnd(14)} ${cat.score.toFixed(1)}/10  ${cat.summary}`);
  }
  const allIssues = report.categories.flatMap(c => c.issues);
  if (allIssues.length > 0) {
    lines.push(` *`);
    lines.push(` * Issues:`);
    allIssues.slice(0, 10).forEach((issue, i) => {
      lines.push(` * ${i + 1}. ${issue.severity}: ${issue.message}`);
    });
    if (allIssues.length > 10) lines.push(` * ${allIssues.length - 10} additional issues omitted`);
  }
  lines.push(` */`);
  return lines.join('\n');
}

/** Serializes the audit report as JSON. */
export function formatAuditJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

/** Scores supplied CSS and adds rule counts under the rendered mode label. Does not collect browser evidence. */
export function auditRenderedCss(css: string): RenderedAuditReport {
  const report = audit(css);
  const ruleCount = (css.match(/\{/g) ?? []).length;
  const selectorCount = (css.match(/[^{}]+\{/g) ?? []).length;
  return {
    ...report,
    mode: 'rendered',
    ruleCount,
    selectorCount
  };
}

export type ContrastFixSuggestion = {
  selector: string;
  originalHex: string;
  fixedHex: string;
  backgroundHex: string;
  fontSize: number;
  fontWeight: number;
  originalLc: number;
  fixedLc: number;
  minLc: number;
  direction: 'unchanged' | 'darker' | 'lighter';
  achieved: boolean;
  tokenName?: string;
};

export type AuditFixResult = {
  css: string;
  fixes: ContrastFixSuggestion[];
  beforeReport: AuditReport;
  afterReport: AuditReport;
};

function findRawColorInfo(
  css: string
): Map<string, { rawValue: string; tokenName?: string }> {
  const cleaned = stripCssComments(css);
  const root = parseBlockContent(cleaned);
  const globalVars = new Map<string, string>();
  collectRootVars(root.children, globalVars);
  const bySelector = new Map<string, { rawValue: string; tokenName?: string }>();

  const visit = (nodes: CssRuleNode[], parentSelector: string): void => {
    for (const node of nodes) {
      if (SKIPPED_AT_RULE_RE.test(node.prelude)) continue;
      if (CONTAINER_AT_RULE_RE.test(node.prelude)) {
        visit(node.children, parentSelector);
        continue;
      }
      const selector = combineSelectors(parentSelector, node.prelude);
      for (const decl of node.declarations) {
        if (decl.property === 'color') {
          const varMatch = decl.value.match(/^var\(\s*(--[a-zA-Z0-9_-]+)/);
          const tokenName = varMatch && globalVars.has(varMatch[1]) ? varMatch[1] : undefined;
          bySelector.set(selector, { rawValue: decl.value, tokenName });
        }
      }
      if (node.children.length > 0) {
        visit(node.children, selector);
      }
    }
  };
  visit(root.children, '');
  return bySelector;
}

export type DarkModeHazard = {
  selector: string;
  property: string;
  value: string;
  reason: string;
};

const LIGHT_MIX_RE = /color-mix\([^)]*(?:\bwhite\b|#fff(?:fff)?\b)/i;
const OPAQUE_WHITE_RGBA_RE = /rgba?\(\s*255[\s,]+255[\s,]+255[\s,/]+(?:0?\.[5-9]\d*|1(?:\.0+)?|[5-9]\d%|100%)\s*\)/i;
const LIGHT_GRADIENT_RE = /(?:linear|radial)-gradient\([^)]*(?:\bwhite\b|#fff[0-9a-f]{0,3}\b|#f[0-9a-f]{5}\b|rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0?\.[5-9])/i;
const INTERACTIVE_CONTROL_SELECTOR_RE = /(?:^|[\s>+~,(])(?:select|input|textarea|button|option)(?:$|[\s>+~,.#[:)])/i;
const TRANSPARENT_BG_RE = /^(?:transparent|none|initial|inherit|unset|revert|revert-layer)$/i;

/** Detects dark-mode hazards: hardcoded light mixes/gradients/overlays, unpaired surface backgrounds without foreground color, and failing light-dark() dark branches. */
export function detectDarkModeHazards(css: string): DarkModeHazard[] {
  const cleaned = stripCssComments(css);
  const root = parseBlockContent(cleaned);
  const globalVars = new Map<string, string>();
  collectRootVars(root.children, globalVars);
  const hazards: DarkModeHazard[] = [];

  const visit = (nodes: CssRuleNode[], parentSelector: string, inheritedVars: Map<string, string>): void => {
    for (const node of nodes) {
      if (SKIPPED_AT_RULE_RE.test(node.prelude)) continue;
      if (CONTAINER_AT_RULE_RE.test(node.prelude)) {
        visit(node.children, parentSelector, inheritedVars);
        continue;
      }
      const selector = combineSelectors(parentSelector, node.prelude);
      const localVars = new Map(inheritedVars);
      for (const decl of node.declarations) {
        if (decl.property.startsWith('--')) localVars.set(decl.property, decl.value);
      }

      let hasColorDecl = false;
      let bgDecl: CssDeclaration | null = null;
      let resolvedColorRaw: string | null = null;
      let resolvedBgRaw: string | null = null;
      let fSize = 16;
      let fWeight = 400;

      for (const decl of node.declarations) {
        if (decl.property === 'color') {
          hasColorDecl = true;
          resolvedColorRaw = resolveCssVars(decl.value, localVars);
        } else if (decl.property === 'background' || decl.property === 'background-color') {
          bgDecl = decl;
          resolvedBgRaw = resolveCssVars(decl.value, localVars);
        } else if (decl.property === 'font-size') {
          const px = parsePxValue(resolveCssVars(decl.value, localVars));
          if (px && px > 0) fSize = px;
        } else if (decl.property === 'font-weight') {
          const token = resolveCssVars(decl.value, localVars).split(/\s+/)[0] ?? '';
          if (token) fWeight = resolveWeight(token);
        }

        if (!['background', 'background-color', 'border', 'border-color'].includes(decl.property)) {
          continue;
        }
        if (LIGHT_MIX_RE.test(decl.value)) {
          hazards.push({
            selector,
            property: decl.property,
            value: decl.value,
            reason: 'color-mix() mixes literal white, which flashes bright in dark mode; mix with a semantic surface token instead'
          });
        } else if (decl.property.startsWith('background') && LIGHT_GRADIENT_RE.test(decl.value)) {
          hazards.push({
            selector,
            property: decl.property,
            value: decl.value,
            reason: 'Gradient uses hardcoded light/white stops that break dark mode; use semantic surface tokens'
          });
        } else if (decl.property.startsWith('background') && OPAQUE_WHITE_RGBA_RE.test(decl.value)) {
          hazards.push({
            selector,
            property: decl.property,
            value: decl.value,
            reason: 'High-opacity white rgba() background breaks dark mode; use a semantic surface or tinted container token'
          });
        }
      }

      // Unpaired surface background without matching foreground color:
      // classic source of white-on-white <select>/<input> when theme scope differs from inherited color.
      if (bgDecl && !hasColorDecl && !TRANSPARENT_BG_RE.test(bgDecl.value.trim()) && !/url\(/i.test(bgDecl.value)) {
        const isInteractiveControl = INTERACTIVE_CONTROL_SELECTOR_RE.test(selector);
        const usesScopedSurfaceVar = /var\(\s*--(?!surface\b|site-)[a-z0-9-]+surface/i.test(bgDecl.value);
        if (isInteractiveControl || usesScopedSurfaceVar) {
          hazards.push({
            selector,
            property: bgDecl.property,
            value: bgDecl.value,
            reason:
              'Sets a surface background without declaring a paired foreground color; inherited dark/light text can become invisible (e.g. white-on-white controls)'
          });
        }
      }

      // Evaluate dark branch of light-dark() pairs when present.
      if (
        (resolvedColorRaw && /light-dark\(/i.test(resolvedColorRaw)) ||
        (resolvedBgRaw && /light-dark\(/i.test(resolvedBgRaw))
      ) {
        const darkFg = resolvedColorRaw ? colorToHex(resolvedColorRaw, 'dark') : null;
        const darkBg = resolvedBgRaw ? colorToHex(resolvedBgRaw, 'dark') : '#0b0c0e';
        if (darkFg && darkBg) {
          const contrast = apcaContrast(darkFg, darkBg);
          const check = apcaCheck(contrast.Lc, fSize, fWeight);
          if (!check.pass) {
            hazards.push({
              selector,
              property: 'color',
              value: `${darkFg} on ${darkBg}`,
              reason: `Dark branch of light-dark() fails APCA contrast (Lc ${contrast.Lc.toFixed(1)}, need >= ${check.minLc})`
            });
          }
        }
      }

      if (node.children.length > 0) {
        visit(node.children, selector, localVars);
      }
    }
  };

  visit(root.children, '', globalVars);
  return hazards;
}

/** Suggests OKLCH-lightness-adjusted foreground colors for every failing APCA contrast pair in CSS. */
export function suggestAuditFixes(css: string): ContrastFixSuggestion[] {
  const extracted = extractCssValues(css);
  const rawMap = findRawColorInfo(css);
  const suggestions: ContrastFixSuggestion[] = [];

  for (const pair of extracted.colorPairs) {
    const contrast = apcaContrast(pair.text, pair.bg);
    const check = apcaCheck(contrast.Lc, pair.fontSize, pair.fontWeight);
    if (check.pass) continue;

    const solved = solveApcaContrast(pair.text, pair.bg, check.minLc);
    const rawInfo = rawMap.get(pair.selector);
    suggestions.push({
      selector: pair.selector,
      originalHex: solved.originalHex,
      fixedHex: solved.fixedHex,
      backgroundHex: solved.backgroundHex,
      fontSize: pair.fontSize,
      fontWeight: pair.fontWeight,
      originalLc: solved.originalLc,
      fixedLc: solved.fixedLc,
      minLc: check.minLc,
      direction: solved.direction,
      achieved: solved.achieved,
      ...(rawInfo?.tokenName ? { tokenName: rawInfo.tokenName } : {})
    });
  }

  return suggestions;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Applies OKLCH APCA contrast fixes directly to CSS declarations and :root custom properties. */
export function applyAuditFixes(css: string): AuditFixResult {
  const beforeReport = audit(css);
  const fixes = suggestAuditFixes(css);
  const rawMap = findRawColorInfo(css);
  let repaired = css;
  const updatedTokens = new Set<string>();

  for (const fix of fixes) {
    if (fix.originalHex === fix.fixedHex) continue;

    if (fix.tokenName && !updatedTokens.has(fix.tokenName)) {
      const tokenRe = new RegExp(`(${escapeRegExp(fix.tokenName)}\\s*:\\s*)([^;}\\n]+)`, 'i');
      if (tokenRe.test(repaired)) {
        repaired = repaired.replace(tokenRe, `$1${fix.fixedHex}`);
        updatedTokens.add(fix.tokenName);
        continue;
      }
    }

    const rawInfo = rawMap.get(fix.selector);
    if (rawInfo && !rawInfo.tokenName) {
      const colorDeclRe = new RegExp(
        `((?:^|[{;\\s])color\\s*:\\s*)${escapeRegExp(rawInfo.rawValue)}`,
        'i'
      );
      if (colorDeclRe.test(repaired)) {
        repaired = repaired.replace(colorDeclRe, `$1${fix.fixedHex}`);
      }
    }
  }

  const afterReport = audit(repaired);
  return {
    css: repaired,
    fixes,
    beforeReport,
    afterReport
  };
}
