import { describe, expect, it } from 'vitest';

import {
  applyAuditFixes,
  audit,
  detectDarkModeHazards,
  extractCssValues,
  fitScale,
  formatAuditCss,
  formatAuditJson,
  suggestAuditFixes
} from './audit.ts';
import { hexToOklch, solveApcaContrast } from './color.ts';

const sampleCss = `
  body{color:#111111;background:#ffffff;font-size:16px;font-weight:400;padding:8px 16px;border-radius:8px;}
  .card{color:oklch(0.72 0.12 240);background-color:rgb(37, 99, 235);font-size:24px;margin:16px 32px;gap:8px;}
`;

describe('audit', () => {
  it('extracts colors, sizes, spacing, and color pairs from css', () => {
    const extracted = extractCssValues(sampleCss);

    expect(extracted.textColors).toHaveLength(2);
    expect(extracted.bgColors).toHaveLength(2);
    expect(extracted.fontSizes.map((entry) => entry.px)).toEqual([16, 24]);
    expect(extracted.spacings.length).toBeGreaterThan(0);
    expect(extracted.colorPairs).toHaveLength(2);
  });

  it('detects the same contrast failure regardless of declaration order and leading whitespace', () => {
    const colorFirst = audit(`
      .card {
        color: #aaaaaa;
        background: #ffffff;
        font-size: 16px;
      }
    `);
    const backgroundFirst = audit(`
      .card {
        background: #ffffff;
        color: #aaaaaa;
        font-size: 16px;
      }
    `);

    expect(colorFirst.extracted.colorPairs).toEqual(backgroundFirst.extracted.colorPairs);
    expect(colorFirst.extracted.colorPairs).toHaveLength(1);
    expect(colorFirst.categories.find((category) => category.label === 'Contrast')).toEqual(
      backgroundFirst.categories.find((category) => category.label === 'Contrast')
    );
    expect(colorFirst.categories.find((category) => category.label === 'Contrast')?.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ severity: 'fail' })])
    );
  });

  it('fits exact scales with low error', () => {
    const fit = fitScale([8, 16, 32]);

    expect(fit.rmse).toBe(0);
    expect(fit.values.map((value) => value.expected)).toEqual([8, 16, 32]);
  });

  it('builds reports and formatter outputs', () => {
    const report = audit(sampleCss);
    const cssOutput = formatAuditCss(report);
    const jsonOutput = formatAuditJson(report);

    expect(report.categories).toHaveLength(6);
    expect(report.overall).toBeGreaterThan(0);
    expect(cssOutput).toContain('Source heuristic score:');
    expect(JSON.parse(jsonOutput)).toMatchObject({ overall: report.overall });
  });

  it('parses comments, nested rules, @media/@layer blocks, :root var() tokens, modern colors, and clamp()', () => {
    const modernCss = `
      /* Theme custom properties */
      :root {
        --ink: oklch(20% 0.02 250);
        --surface: light-dark(#ffffff, #111111);
        --accent: var(--missing, rgb(37 99 235 / 1));
        --loop-a: var(--loop-b);
        --loop-b: var(--loop-a);
        --space-md: clamp(12px, 2vw, 20px);
      }

      @layer components {
        @media (min-width: 640px) {
          .card {
            color: var(--ink);
            background-color: var(--surface);
            padding-inline: var(--space-md);
            font-size: clamp(1rem, 1.2vw, 1.5rem);

            & .title {
              color: var(--accent);
              background: #ffffff;
              font-size: 24px;
            }
          }
        }
      }
    `;

    const extracted = extractCssValues(modernCss);
    expect(extracted.textColors).toHaveLength(2);
    expect(extracted.colorPairs).toHaveLength(2);
    expect(extracted.colorPairs[0].selector).toBe('.card');
    expect(extracted.colorPairs[1].selector).toBe('.card .title');
    expect(extracted.colorPairs[0].bg).toBe('#ffffff');
    expect(extracted.spacings.map((s) => s.px)).toContain(16);
    expect(extracted.fontSizes.map((s) => s.px)).toEqual([20, 24]);

    const report = audit(modernCss);
    const contrast = report.categories.find((c) => c.label === 'Contrast');
    expect(contrast?.score).toBeGreaterThan(5);
  });

  it('solves APCA contrast in OKLCH preserving hue and auto-fixes both direct and var() CSS declarations', () => {
    const solved = solveApcaContrast('#8fa8ff', '#ffffff', 75);
    expect(solved.achieved).toBe(true);
    expect(solved.changed).toBe(true);
    expect(solved.fixedLc).toBeGreaterThanOrEqual(75);
    expect(solved.direction).toBe('darker');
    const [, , origH] = hexToOklch('#8fa8ff');
    const [, , fixedH] = hexToOklch(solved.fixedHex);
    expect(Math.abs(fixedH - origH)).toBeLessThan(8);

    const alreadyPassing = solveApcaContrast('#111111', '#ffffff', 75);
    expect(alreadyPassing.changed).toBe(false);
    expect(alreadyPassing.direction).toBe('unchanged');

    const darkBgSolved = solveApcaContrast('#334155', '#0a0a0a', 75);
    expect(darkBgSolved.achieved).toBe(true);
    expect(darkBgSolved.direction).toBe('lighter');
    expect(darkBgSolved.fixedLc).toBeGreaterThanOrEqual(75);

    const brokenCss = `
      :root { --muted: #aaaaaa; }
      .copy { color: var(--muted); background: #ffffff; font-size: 16px; }
      .badge { color: #bbbbbb; background: #ffffff; font-size: 14px; }
    `;
    const suggestions = suggestAuditFixes(brokenCss);
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0].tokenName).toBe('--muted');

    const repaired = applyAuditFixes(brokenCss);
    expect(repaired.fixes).toHaveLength(2);
    expect(repaired.afterReport.categories.find((c) => c.label === 'Contrast')?.score).toBe(10);
    expect(repaired.css).not.toContain('#aaaaaa');
    expect(repaired.css).not.toContain('#bbbbbb');
  });

  it('detects dark-mode surface hazards such as color-mix(..., white) and opaque white gradients', () => {
    const css = `
      .panel { background: color-mix(in oklch, white 86%, var(--blue-50)); }
      .stage { background: linear-gradient(135deg, #fff8ef, #f5f8ff); }
      .card { background: rgba(255, 255, 255, 0.92); }
      .good { background: var(--surface-container); }
    `;
    const hazards = detectDarkModeHazards(css);
    expect(hazards).toHaveLength(3);
    expect(hazards.map((h) => h.selector)).toEqual(['.panel', '.stage', '.card']);

    const report = audit(css);
    const consistency = report.categories.find((c) => c.label === 'Consistency');
    expect(consistency?.issues.some((i) => i.message.includes('Dark-mode hazard'))).toBe(true);
  });

  it('catches unpaired surface backgrounds on interactive controls and failing light-dark() dark branches', () => {
    const brokenSelectCss = `
      .component-controls select {
        background: var(--gal-surface-bright, var(--surface-bright));
        border: 1px solid var(--gal-outline);
      }
      .fixed-controls select {
        background: var(--gal-surface-bright, var(--surface-bright));
        color: var(--gal-on-surface, var(--on-surface));
      }
      .dark-branch-fail {
        color: light-dark(#111827, #1c1917);
        background: light-dark(#ffffff, #0b0c0e);
        font-size: 16px;
      }
      .dark-branch-ok {
        color: light-dark(#111827, #f8fafc);
        background: light-dark(#ffffff, #0b0c0e);
        font-size: 16px;
      }
    `;
    const hazards = detectDarkModeHazards(brokenSelectCss);
    expect(hazards.some((h) => h.selector === '.component-controls select' && h.reason.includes('paired foreground color'))).toBe(true);
    expect(hazards.some((h) => h.selector === '.fixed-controls select')).toBe(false);
    expect(hazards.some((h) => h.selector === '.dark-branch-fail' && h.reason.includes('light-dark()'))).toBe(true);
    expect(hazards.some((h) => h.selector === '.dark-branch-ok')).toBe(false);
  });
});
