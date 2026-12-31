import { describe, expect, it } from 'vitest';

import {
  buildFigmaPushPayload,
  createTheme,
  diffFigmaVariables,
  diffThemes,
  emitThemeCss,
  emitThemeDtcg,
  emitThemeFigmaVariables,
  emitThemeSpecimenHtml,
  emitThemeTailwind,
  emitThemeTs,
  formatThemeDiff,
  parseFigmaVariables,
  parseThemeDtcgOverrides
} from './index.ts';

const lightTheme = createTheme({
  name: 'Northstar Light',
  seed: {
    color: '#295dff',
    ratio: 'perfect-fourth',
    mode: 'light',
    density: 'comfortable',
    motion: 'snappy'
  }
});

const darkTheme = createTheme({
  name: 'Northstar Dark',
  seed: {
    color: '#295dff',
    ratio: 'perfect-fourth',
    mode: 'dark',
    density: 'comfortable',
    motion: 'snappy'
  }
});

describe('@dkcli/tokens modern emitters', () => {
  it('emits spring linear() easing curves in motion tokens and supports p3 gamut', () => {
    expect(String(lightTheme.families.motion.easing)).toMatch(/^linear\(/);
    const reduced = createTheme({
      name: 'Reduced',
      seed: { color: '#295dff', ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'reduced' }
    });
    expect(reduced.families.motion.easing).toBe('linear');

    const p3 = createTheme({
      name: 'Wide Gamut',
      seed: { color: '#295dff', ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' },
      gamut: 'p3'
    });
    expect(String(p3.families.color['primary-500'])).toContain('color(display-p3');
  });

  it('emits CSS with oklch colors, light-dark() mode, attribute/media dark mode, and @supports fallback', () => {
    const lightDarkCss = emitThemeCss(lightTheme, {
      colorFormat: 'oklch',
      darkTheme,
      darkMode: 'light-dark'
    });
    expect(lightDarkCss).toContain('color-scheme: light dark;');
    expect(lightDarkCss).toContain('light-dark(oklch(');

    const mediaCss = emitThemeCss(lightTheme, {
      darkTheme,
      darkMode: 'media',
      oklchFallback: true
    });
    expect(mediaCss).toContain('@media (prefers-color-scheme: dark)');
    expect(mediaCss).toContain('@supports (color: oklch(0 0 0))');

    const attrCss = emitThemeCss(lightTheme, {
      darkTheme,
      darkMode: 'attribute',
      darkSelector: '.dark'
    });
    expect(attrCss).toContain('.dark {');
  });

  it('emits valid W3C DTCG JSON and round-trips family overrides', () => {
    const dtcgJson = emitThemeDtcg(lightTheme);
    const parsed = JSON.parse(dtcgJson) as Record<string, Record<string, unknown>>;
    expect(parsed.color.$type).toBe('color');
    expect((parsed.color['primary-500'] as { $value: string }).$value).toBe(lightTheme.families.color['primary-500']);
    expect((parsed.alias.primary as { $value: string }).$value).toBe('{color.primary}');
    expect((parsed.alias['floating-bg'] as { $value: string }).$value).toBe('{alias.overlay-bg}');

    const overrides = parseThemeDtcgOverrides(dtcgJson);
    expect(overrides.color?.['primary-500']).toBe(lightTheme.families.color['primary-500']);
    expect(overrides.radius?.pill).toBe('999px');
  });

  it('emits Tailwind CSS v4 @theme blocks with optional dark overrides', () => {
    const tailwindCss = emitThemeTailwind(lightTheme, { colorFormat: 'oklch', darkTheme });
    expect(tailwindCss).toContain('@theme {');
    expect(tailwindCss).toContain('--color-primary-500: oklch(');
    expect(tailwindCss).toContain('--spacing-base:');
    expect(tailwindCss).toContain('--text-base:');
    expect(tailwindCss).toContain('--radius-md:');
    expect(tailwindCss).toContain('--shadow-md:');
    expect(tailwindCss).toContain('--ease-dk: linear(');
    expect(tailwindCss).toContain('[data-theme="dark"] {');
  });

  it('computes perceptual OKLCH theme diffs, detects APCA contrast regressions, and formats Markdown/text', () => {
    const identical = diffThemes(lightTheme, lightTheme);
    expect(identical.summary.changed).toBe(0);
    expect(identical.summary.contrastRegressions).toBe(0);
    expect(identical.summary.pass).toBe(true);

    const brokenAfter = structuredClone(lightTheme);
    brokenAfter.name = 'Broken Contrast';
    brokenAfter.families.color['on-surface'] = '#cccccc';
    const diff = diffThemes(lightTheme, brokenAfter);

    expect(diff.summary.changed).toBe(1);
    expect(diff.summary.contrastRegressions).toBeGreaterThan(0);
    expect(diff.summary.pass).toBe(false);
    expect(diff.tokenChanges[0].deltaE).toBeGreaterThan(10);

    const md = formatThemeDiff(diff, 'markdown');
    expect(md).toContain('## Theme diff:');
    expect(md).toContain('REGRESSION');
    const txt = formatThemeDiff(diff, 'text');
    expect(txt).toContain('Contrast regressions:');
  });

  it('emits a self-contained HTML design system specimen with escaped title, Light/Dark, CVD, and spring controls', () => {
    const xssTheme = createTheme({
      name: 'Brand <script>alert(1)</script>',
      seed: { color: '#295dff', ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' }
    });
    const html = emitThemeSpecimenHtml(xssTheme, { darkTheme });
    expect(html).toContain('<!doctype html>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Brand &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('id="dk-protan"');
    expect(html).toContain('id="toggle-mode"');
    expect(html).toContain('id="replay-motion"');
    expect(html).toContain('--color-primary-500');
  });

  it('emits strongly-typed TypeScript as const modules with cssVars map', () => {
    const ts = emitThemeTs(lightTheme, { exportName: 'brandTheme' });
    expect(ts).toContain('export const brandTheme =');
    expect(ts).toContain('} as const;');
    expect(ts).toContain('export type BrandTheme = typeof brandTheme;');
    expect(ts).toContain('export type BrandThemeColorToken = keyof typeof brandTheme.color;');
    expect(ts).toContain('"cssVars": {');
    expect(ts).toContain('"--color-primary-500"');
  });

  it('emits Figma Variables JSON with Light/Dark modes and normalized RGBA color channels', () => {
    const json = emitThemeFigmaVariables(lightTheme, { darkTheme });
    const parsed = JSON.parse(json) as {
      schemaVersion: number;
      collectionName: string;
      modes: Array<{ modeId: string; name: string }>;
      variables: Array<{
        name: string;
        resolvedType: 'COLOR' | 'FLOAT' | 'STRING';
        valuesByMode: Record<string, unknown>;
      }>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.modes).toHaveLength(2);
    const surface = parsed.variables.find((v) => v.name === 'color/surface');
    expect(surface?.resolvedType).toBe('COLOR');
    const lightColor = surface?.valuesByMode['mode-light'] as { r: number; g: number; b: number; a: number };
    const darkColor = surface?.valuesByMode['mode-dark'] as { r: number; g: number; b: number; a: number };
    expect(lightColor.r).toBeGreaterThan(0.8);
    expect(darkColor.r).toBeLessThan(0.3);
    expect(lightColor.a).toBe(1);
    const spacing = parsed.variables.find((v) => v.name.startsWith('space/') && v.resolvedType === 'FLOAT');
    expect(typeof spacing?.valuesByMode['mode-light']).toBe('number');
  });

  it('emits 5-tier tonal surfaces, adaptive tinted containers, and 6 CVD-safe categorical viz tokens', () => {
    for (const token of [
      'surface-lowest',
      'surface-low',
      'surface-container',
      'surface-high',
      'surface-highest',
      'primary-tint',
      'on-primary-tint',
      'success-tint',
      'warning-tint',
      'error-tint',
      'viz-1',
      'viz-6'
    ]) {
      expect(lightTheme.families.color[token]).toBeDefined();
      expect(darkTheme.families.color[token]).toBeDefined();
    }
    expect(lightTheme.families.color['primary-tint']).not.toBe(darkTheme.families.color['primary-tint']);
  });

  it('emits interactive state/polarity tokens, high-contrast media blocks, density overrides, container utilities, and DTCG typography composites', () => {
    for (const token of [
      'focus-ring',
      'scrim',
      'backdrop',
      'inverse-surface',
      'inverse-on-surface',
      'disabled-bg',
      'disabled-fg',
      'hover-overlay',
      'active-overlay',
      'selected-bg',
      'on-selected-bg'
    ]) {
      expect(lightTheme.families.color[token]).toBeDefined();
      expect(darkTheme.families.color[token]).toBeDefined();
    }

    const hcLight = createTheme({ name: 'HC Light', seed: lightTheme.seed, highContrast: true });
    const hcDark = createTheme({ name: 'HC Dark', seed: darkTheme.seed, highContrast: true });
    const css = emitThemeCss(lightTheme, {
      colorFormat: 'oklch',
      darkTheme,
      darkMode: 'attribute',
      highContrastLightTheme: hcLight,
      highContrastDarkTheme: hcDark,
      emitDensityOverrides: true,
      emitContainerUtilities: true
    });
    expect(css).toContain('@media (prefers-contrast: more)');
    expect(css).toContain('[data-density="compact"]');
    expect(css).toContain('[data-density="spacious"]');
    expect(css).toContain('@container (min-width: 44rem)');
    expect(css).toContain('.dk-type-display');

    const dtcg = JSON.parse(emitThemeDtcg(lightTheme));
    expect(dtcg.typography.$type).toBe('typography');
    expect(dtcg.typography.body.$value.fontSize).toBe('{type.base}');
  });

  it('supports bidirectional Figma Variables parse, diff, and REST push payloads', () => {
    const exported = emitThemeFigmaVariables(lightTheme, { darkTheme });
    const parsed = parseFigmaVariables(exported);
    expect(parsed.collectionName).toBe(lightTheme.name);
    expect(parsed.variableCount).toBeGreaterThan(20);
    expect(parsed.extractedSeed).toMatch(/^#[0-9a-f]{6}$/);

    const syncDiff = diffFigmaVariables(exported, lightTheme, darkTheme);
    expect(syncDiff.lightDiff.summary.pass).toBe(true);

    const pushPayload = buildFigmaPushPayload(lightTheme, { darkTheme });
    expect(pushPayload.variableCollections).toHaveLength(1);
    expect(pushPayload.variables.length).toBeGreaterThan(20);
    expect(pushPayload.variableModeValues.length).toBeGreaterThan(40);
  });
});
