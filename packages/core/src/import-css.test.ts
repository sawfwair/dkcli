import { describe, expect, it } from 'vitest';

import {
  clusterCssColors,
  createComponentSpec,
  emitStandaloneCssBundle,
  generateComponentSource,
  importCssToProject,
  repairDarkModeHazards
} from './index.ts';

describe('CSS importer and dark-mode auto-repair', () => {
  it('clusters near-duplicate colors, extracts seed/mode, and repairs APCA & dark-mode hazards', () => {
    const messyCss = `
      .panel {
        background: color-mix(in oklch, white 88%, #eef4ff);
        color: #9aa5b1;
        padding: 16px;
        font-size: 16px;
      }
      .card {
        background: rgba(255, 255, 255, 0.92);
        color: #295dff;
        padding: 24px;
        font-size: 21px;
      }
      .badge {
        background: #2b60ff;
        color: #ffffff;
        font-size: 12px;
      }
    `;

    const report = importCssToProject(messyCss, { name: 'Legacy SaaS' });
    expect(report.project.schemaVersion).toBe(1);
    expect(report.project.theme.name).toBe('Legacy SaaS');
    expect(report.extractedSeed).toMatch(/^#[0-9a-f]{6}$/);
    expect(report.darkModeHazardsBefore.length).toBeGreaterThanOrEqual(2);
    expect(report.darkModeHazardsAfter.length).toBe(0);
    expect(report.darkModeFixCount).toBeGreaterThanOrEqual(2);
    expect(report.duplicateColorCount).toBeGreaterThanOrEqual(1);
    expect(report.unifiedDiff).toContain('--- a/styles.css');
    expect(report.unifiedDiff).toContain('+');
  });

  it('clusters colors within ΔE threshold', () => {
    const clusters = clusterCssColors(['#295dff', '#2a5eff', '#c44724'], 3.5);
    expect(clusters.length).toBe(2);
    expect(clusters[0].members.length).toBe(2);
  });

  it('repairs white color-mix and high-opacity white rgba', () => {
    const repaired = repairDarkModeHazards(
      '.a { background: color-mix(in oklch, white 90%, var(--x)); } .b { background: rgba(255, 255, 255, 0.85); }'
    );
    expect(repaired.count).toBe(2);
    expect(repaired.css).toContain('var(--color-surface-container');
    expect(repaired.css).toContain('var(--color-surface-bright');
  });
});

describe('Framework-agnostic component source generator', () => {
  const buttonSpec = createComponentSpec({
    id: 'button',
    slots: [
      { name: 'root', kind: 'control', required: true },
      { name: 'label', kind: 'text', role: 'cta', required: true }
    ],
    axes: [
      { name: 'variant', values: ['solid', 'outline'], default: 'solid' },
      { name: 'size', values: ['sm', 'md', 'lg'], default: 'md' }
    ],
    states: ['rest', 'hover', 'focus-visible', 'disabled'],
    recipe: { root: [] },
    proofs: {},
    a11y: { role: 'button', keyboardModel: 'Enter/Space' }
  });

  it('generates React, Svelte 5, HTML, and standalone CSS bundles', () => {
    const reactFile = generateComponentSource(buttonSpec, 'react');
    expect(reactFile.filename).toBe('Button.tsx');
    expect(reactFile.content).toContain('export function Button');
    expect(reactFile.content).toContain('data-dk="button"');

    const svelteFile = generateComponentSource(buttonSpec, 'svelte');
    expect(svelteFile.filename).toBe('Button.svelte');
    expect(svelteFile.content).toContain('$props()');
    expect(svelteFile.content).toContain('data-dk="button"');

    const htmlFile = generateComponentSource(buttonSpec, 'html');
    expect(htmlFile.filename).toBe('button.html');
    expect(htmlFile.content).toContain('data-variant="solid"');

    const bundle = emitStandaloneCssBundle(':root { --color-primary: #295dff; }', '[data-dk="button"] { color: white; }');
    expect(bundle).toContain('DesignKit Standalone CSS Bundle');
    expect(bundle).toContain('--color-primary: #295dff;');
  });
});
