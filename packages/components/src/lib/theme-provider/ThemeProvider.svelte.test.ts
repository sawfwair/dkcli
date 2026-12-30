// @vitest-environment jsdom

import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { createTheme } from '@dkcli/tokens';

import { buttonSpec } from '../button/button.spec.js';
import { getCompiledComponentStyles } from '../shared/recipe.js';
import ThemeProviderHarness from './ThemeProviderHarness.svelte';

const emberTheme = createTheme({
  name: 'ember',
  seed: { color: '#d96f32', ratio: 'perfect-fourth', mode: 'dark', density: 'comfortable', motion: 'snappy' }
});

const cobaltSameNameTheme = createTheme({
  name: 'ember',
  seed: { color: '#295dff', ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' }
});

describe('ThemeProvider and cached runtime styles', () => {
  it('propagates theme via context to descendants without prop drilling and allows explicit overrides', () => {
    render(ThemeProviderHarness, {
      props: { theme: emberTheme, overrideTheme: cobaltSameNameTheme }
    });

    const provider = screen.getByTestId('provider');
    expect(provider.getAttribute('data-dk-theme')).toBe('ember');
    expect(provider.getAttribute('data-dk-mode')).toBe('dark');
    expect(provider.getAttribute('style')).toContain('--color-primary:');

    const inheritedBtn = screen.getByTestId('inherited-btn');
    const overrideBtn = screen.getByTestId('override-btn');
    expect(inheritedBtn.className).toContain('dk-button');
    expect(inheritedBtn.className).toContain('custom-btn');
    expect(inheritedBtn.getAttribute('style')).toContain(String(emberTheme.families.color.primary));
    expect(overrideBtn.getAttribute('style')).toContain(String(cobaltSameNameTheme.families.color.primary));
    expect(inheritedBtn.getAttribute('style')).not.toBe(overrideBtn.getAttribute('style'));
  });

  it('omits inline CSS variables on ThemeProvider when emitCssVars is false', () => {
    render(ThemeProviderHarness, {
      props: { theme: emberTheme, emitCssVars: false }
    });

    expect(screen.getByTestId('provider').getAttribute('style')).toBeNull();
  });

  it('memoizes compiled styles per theme object reference without colliding on shared theme names', () => {
    const first = getCompiledComponentStyles(buttonSpec, emberTheme);
    const second = getCompiledComponentStyles(buttonSpec, emberTheme);
    const differentThemeSameName = getCompiledComponentStyles(buttonSpec, cobaltSameNameTheme);

    expect(first).toBe(second);
    expect(differentThemeSameName).not.toBe(first);
    expect(first.cases['content=label|size=md|variant=solid'].slots.root.baseVars['--dk-button-bg']).not.toBe(
      differentThemeSameName.cases['content=label|size=md|variant=solid'].slots.root.baseVars['--dk-button-bg']
    );
  });
});
