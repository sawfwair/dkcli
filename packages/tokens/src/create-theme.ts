import {
  SPRING_PRESETS,
  STOPS,
  autoContrastAPCA,
  generateFluidScale,
  generateSpring,
  hexToOklch,
  makeColor,
  optimizePalette,
  resolveRatio,
  type FluidScaleStep,
  type Gamut,
  type ThemeContract,
  type ThemeElevationPreset,
  type ThemeFamily,
  type ThemeSeed,
  type ThemeShapePreset,
  type ThemeSurfaceChroma,
  type ThemeTypographyPreset
} from '@dkcli/core';

/** Curated opinionated design system archetype preset with full aesthetic DNA. */
export type ThemeArchetypePreset = {
  id: 'swiss' | 'brutalist' | 'editorial' | 'terminal' | 'synth' | 'botanical' | 'cobalt' | 'linen';
  name: string;
  tagline: string;
  badge: string;
  seed: ThemeSeed;
  fonts: {
    display: string;
    body: string;
    mono: string;
  };
};

const TYPOGRAPHY_PROFILES: Record<
  ThemeTypographyPreset,
  {
    display: string;
    body: string;
    mono: string;
    leadingTight: string;
    leadingNormal: string;
    leadingRelaxed: string;
    trackingTight: string;
    trackingNormal: string;
    trackingWide: string;
  }
> = {
  editorial: {
    display: '"Instrument Serif", Georgia, serif',
    body: '"DM Sans", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    leadingTight: '1.05',
    leadingNormal: '1.62',
    leadingRelaxed: '1.78',
    trackingTight: '-0.025em',
    trackingNormal: '0em',
    trackingWide: '0.07em'
  },
  swiss: {
    display: '"Space Grotesk", "Helvetica Neue", Arial, sans-serif',
    body: '"Space Grotesk", "Helvetica Neue", Arial, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    leadingTight: '0.98',
    leadingNormal: '1.46',
    leadingRelaxed: '1.6',
    trackingTight: '-0.045em',
    trackingNormal: '-0.01em',
    trackingWide: '0.08em'
  },
  terminal: {
    display: '"JetBrains Mono", ui-monospace, monospace',
    body: '"JetBrains Mono", ui-monospace, monospace',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    leadingTight: '1.15',
    leadingNormal: '1.52',
    leadingRelaxed: '1.68',
    trackingTight: '-0.02em',
    trackingNormal: '0em',
    trackingWide: '0.1em'
  },
  classic: {
    display: '"Fraunces", Georgia, serif',
    body: '"DM Sans", Georgia, serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    leadingTight: '1.06',
    leadingNormal: '1.64',
    leadingRelaxed: '1.8',
    trackingTight: '-0.02em',
    trackingNormal: '0em',
    trackingWide: '0.06em'
  },
  humanist: {
    display: '"Plus Jakarta Sans", "DM Sans", system-ui, sans-serif',
    body: '"Plus Jakarta Sans", "DM Sans", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    leadingTight: '1.1',
    leadingNormal: '1.58',
    leadingRelaxed: '1.74',
    trackingTight: '-0.025em',
    trackingNormal: '0em',
    trackingWide: '0.05em'
  }
};

/** Eight structurally distinct, APCA-verified design system archetypes. */
export const THEME_ARCHETYPE_PRESETS: readonly ThemeArchetypePreset[] = [
  {
    id: 'swiss',
    name: 'Swiss Grid',
    tagline: 'International Typographic Style: 0px corners, signal vermilion, stark architectural hairlines, tight grotesk.',
    badge: '0px · flat',
    seed: {
      color: '#e11d1d',
      ratio: 'perfect-fourth',
      mode: 'light',
      density: 'compact',
      motion: 'snappy',
      shape: 'sharp',
      elevation: 'flat',
      typography: 'swiss',
      surfaceChroma: 'neutral'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.swiss.display,
      body: TYPOGRAPHY_PROFILES.swiss.body,
      mono: TYPOGRAPHY_PROFILES.swiss.mono
    }
  },
  {
    id: 'brutalist',
    name: 'Acid Brutalist',
    tagline: 'Neo-brutalist zine energy: hard 4px offset ink shadows, 2px frames, electric cobalt/lime pop, bouncy springs.',
    badge: 'hard shadow',
    seed: {
      color: '#5b21b6',
      ratio: 'augmented-fourth',
      mode: 'light',
      density: 'comfortable',
      motion: 'expressive',
      shape: 'sharp',
      elevation: 'hard',
      typography: 'swiss',
      surfaceChroma: 'warm'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.swiss.display,
      body: TYPOGRAPHY_PROFILES.swiss.body,
      mono: TYPOGRAPHY_PROFILES.swiss.mono
    }
  },
  {
    id: 'editorial',
    name: 'Kyoto Editorial',
    tagline: 'Luxury print & literary magazine: Instrument Serif display, warm vellum/obsidian ink, deep oxblood, calm glide.',
    badge: 'serif · warm',
    seed: {
      color: '#9f2b2b',
      ratio: 'golden',
      mode: 'light',
      density: 'comfortable',
      motion: 'calm',
      shape: 'crisp',
      elevation: 'flat',
      typography: 'editorial',
      surfaceChroma: 'warm'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.editorial.display,
      body: TYPOGRAPHY_PROFILES.editorial.body,
      mono: TYPOGRAPHY_PROFILES.editorial.mono
    }
  },
  {
    id: 'terminal',
    name: 'Phosphor HUD',
    tagline: 'Aerospace telemetry workbench: 100% monospace, electric cyan glow on deep obsidian, 2px chamfered edges.',
    badge: 'mono · glow',
    seed: {
      color: '#0891b2',
      ratio: 'major-third',
      mode: 'dark',
      density: 'compact',
      motion: 'snappy',
      shape: 'crisp',
      elevation: 'glow',
      typography: 'terminal',
      surfaceChroma: 'tinted'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.terminal.display,
      body: TYPOGRAPHY_PROFILES.terminal.body,
      mono: TYPOGRAPHY_PROFILES.terminal.mono
    }
  },
  {
    id: 'synth',
    name: 'Velvet Synth',
    tagline: 'High-chroma ultraviolet dark system: tinted midnight-indigo surfaces, luminous shadows, expressive spring physics.',
    badge: 'violet · glow',
    seed: {
      color: '#9333ea',
      ratio: 'perfect-fourth',
      mode: 'dark',
      density: 'comfortable',
      motion: 'expressive',
      shape: 'soft',
      elevation: 'glow',
      typography: 'humanist',
      surfaceChroma: 'tinted'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.humanist.display,
      body: TYPOGRAPHY_PROFILES.humanist.body,
      mono: TYPOGRAPHY_PROFILES.humanist.mono
    }
  },
  {
    id: 'botanical',
    name: 'Botanical Glass',
    tagline: 'Soft organic spatial UI: deep forest emerald, plush 20px squircle geometry, tinted ambient depth, Fraunces display.',
    badge: 'pill · organic',
    seed: {
      color: '#059669',
      ratio: 'major-third',
      mode: 'light',
      density: 'comfortable',
      motion: 'calm',
      shape: 'pill',
      elevation: 'subtle',
      typography: 'classic',
      surfaceChroma: 'tinted'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.classic.display,
      body: TYPOGRAPHY_PROFILES.classic.body,
      mono: TYPOGRAPHY_PROFILES.classic.mono
    }
  },
  {
    id: 'cobalt',
    name: 'Cobalt',
    tagline: 'Precision modern product system: electric cobalt, balanced 10px geometry, crisp optical contrast, snappy springs.',
    badge: 'precision',
    seed: {
      color: '#295dff',
      ratio: 'perfect-fourth',
      mode: 'light',
      density: 'comfortable',
      motion: 'snappy',
      shape: 'soft',
      elevation: 'subtle',
      typography: 'editorial',
      surfaceChroma: 'neutral'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.editorial.display,
      body: TYPOGRAPHY_PROFILES.editorial.body,
      mono: TYPOGRAPHY_PROFILES.editorial.mono
    }
  },
  {
    id: 'linen',
    name: 'Linen',
    tagline: 'Quiet architectural documentation: warm bronze & parchment, understated contrast, calm major-second rhythm.',
    badge: 'calm · warm',
    seed: {
      color: '#8a6f47',
      ratio: 'major-second',
      mode: 'light',
      density: 'comfortable',
      motion: 'calm',
      shape: 'soft',
      elevation: 'flat',
      typography: 'classic',
      surfaceChroma: 'warm'
    },
    fonts: {
      display: TYPOGRAPHY_PROFILES.classic.display,
      body: TYPOGRAPHY_PROFILES.classic.body,
      mono: TYPOGRAPHY_PROFILES.classic.mono
    }
  }
];

/** Finds one of the 8 curated design system archetype presets by id. */
export function getThemeArchetypePreset(id: string): ThemeArchetypePreset | undefined {
  return THEME_ARCHETYPE_PRESETS.find((preset) => preset.id === id.trim().toLowerCase());
}

/** Names a theme and supplies its color, scale, density, and motion inputs. */
export type CreateThemeOptions = {
  name: string;
  seed: ThemeSeed;
  gamut?: Gamut;
  /** Compile a high-contrast variant (`prefers-contrast: more`) with maximum APCA legibility and stronger outlines. */
  highContrast?: boolean;
};

const MOTION_DURATIONS: Record<string, { fast: string; normal: string; slow: string }> = {
  snappy: { fast: '120ms', normal: '200ms', slow: '320ms' },
  calm: { fast: '180ms', normal: '300ms', slow: '480ms' },
  expressive: { fast: '160ms', normal: '280ms', slow: '440ms' },
  reduced: { fast: '0ms', normal: '0ms', slow: '0ms' }
};

function compactEasing(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

const MOTION_EASINGS: Record<string, string> = {
  snappy: compactEasing(generateSpring(SPRING_PRESETS.snappy, 24).linear),
  calm: compactEasing(generateSpring(SPRING_PRESETS.gentle, 24).linear),
  expressive: compactEasing(generateSpring(SPRING_PRESETS.bounce, 24).linear),
  reduced: 'linear'
};

function colorValue(value: string | { hex: string; css: string }, gamut: Gamut): string {
  if (typeof value === 'string') return value;
  return gamut === 'srgb' ? value.hex : value.css;
}

function familyFromScale(scale: FluidScaleStep[]): ThemeFamily {
  return Object.fromEntries(scale.map((step) => [step.name, step.value]));
}

function scaleValue(scale: FluidScaleStep[], name: string, fallback: string): string {
  return String(scale.find((step) => step.name === name)?.value ?? fallback);
}

/** Compiles token families and semantic aliases from a theme seed. */
export function createTheme({ name, seed: inputSeed, gamut = 'srgb', highContrast = false }: CreateThemeOptions): ThemeContract {
  const seed = { ...inputSeed };
  const motionDurations = Object.hasOwn(MOTION_DURATIONS, seed.motion)
    ? MOTION_DURATIONS[seed.motion]
    : MOTION_DURATIONS.snappy;
  const motionEasing = Object.hasOwn(MOTION_EASINGS, seed.motion)
    ? MOTION_EASINGS[seed.motion]
    : MOTION_EASINGS.snappy;
  const optimized = optimizePalette(seed.color, {
    engine: 'advanced',
    goal: 'ui',
    gamut,
    space: 'oklch',
    cvdModel: 'machado',
    optimize: true
  });
  const semantic = (seed.mode === 'dark' ? optimized.dark : optimized.light) ?? optimized.light ?? optimized.dark;
  const ratioInput = typeof seed.ratio === 'number' ? String(seed.ratio) : seed.ratio;
  const ratioMeta = resolveRatio(ratioInput);
  const density = seed.density;
  const spacing = generateFluidScale({
    baseMin: density === 'compact' ? 14 : 16,
    baseMax: density === 'compact' ? 18 : 20,
    ratio: ratioInput,
    steps: 5,
    down: 4,
    prefix: 'space',
    naming: 'natural',
    vwMin: 360,
    vwMax: 1440
  });
  const typography = generateFluidScale({
    baseMin: density === 'compact' ? 15 : 16,
    baseMax: density === 'compact' ? 18 : 20,
    ratio: ratioInput,
    steps: 4,
    down: 1,
    prefix: 'type',
    naming: 'natural',
    vwMin: 360,
    vwMax: 1440
  });

  const isDark = seed.mode === 'dark';
  const [, , seedHueRaw] = hexToOklch(optimized.seedHex);
  const seedHue = Number.isFinite(seedHueRaw) ? seedHueRaw : 260;

  const makeTintPair = (
    namePrefix: string,
    hue: number,
    chroma: number
  ): Array<[string, string]> => {
    const tintL = highContrast ? (isDark ? 0.16 : 0.96) : (isDark ? 0.25 : 0.94);
    const tintColor = makeColor(tintL, isDark ? chroma * 0.75 : chroma * 0.5, hue, gamut);
    const tintValue = colorValue(tintColor, gamut);
    const onTint = highContrast ? (isDark ? '#ffffff' : '#0a0d14') : autoContrastAPCA(tintColor.hex);
    return [
      [`${namePrefix}-tint`, tintValue],
      [`on-${namePrefix}-tint`, onTint]
    ];
  };

  const vizHues = [0, 62, 138, 198, 258, 314].map((offset) => (seedHue + offset) % 360);
  const vizEntries: Array<[string, string]> = vizHues.map((hue, index) => [
    `viz-${index + 1}`,
    colorValue(makeColor(isDark ? (highContrast ? 0.8 : 0.72) : (highContrast ? 0.44 : 0.54), 0.145, hue, gamut), gamut)
  ]);

  const elevationSurfaces: Array<[string, string]> = isDark
    ? [
        ['surface-lowest', highContrast ? '#05070b' : colorValue(optimized.neutral[950], gamut)],
        ['surface-low', highContrast ? '#0b0f17' : colorValue(optimized.neutral[900], gamut)],
        ['surface-container', highContrast ? '#131926' : colorValue(optimized.neutral[800], gamut)],
        ['surface-high', highContrast ? '#1c2436' : colorValue(optimized.neutral[700], gamut)],
        ['surface-highest', highContrast ? '#28334a' : colorValue(optimized.neutral[600], gamut)]
      ]
    : [
        ['surface-lowest', '#ffffff'],
        ['surface-low', highContrast ? '#ffffff' : colorValue(optimized.neutral[50], gamut)],
        ['surface-container', highContrast ? '#f4f6fa' : colorValue(optimized.neutral[100], gamut)],
        ['surface-high', highContrast ? '#e5e9f0' : colorValue(optimized.neutral[200], gamut)],
        ['surface-highest', highContrast ? '#d4dbe6' : colorValue(optimized.neutral[300], gamut)]
      ];

  const selectedBgColor = makeColor(isDark ? 0.29 : 0.91, isDark ? 0.085 : 0.045, seedHue, gamut);
  const inverseSurfaceColor = isDark ? optimized.neutral[50] : optimized.neutral[900];
  const inversePrimaryColor = isDark ? optimized.tonal[600] : optimized.tonal[300];
  const focusRingColor = makeColor(isDark ? 0.78 : 0.48, 0.18, seedHue, gamut);
  const disabledBgColor = isDark ? optimized.neutral[800] : optimized.neutral[200];
  const disabledFgColor = isDark ? optimized.neutral[400] : optimized.neutral[500];
  const disabledBorderColor = isDark ? optimized.neutral[700] : optimized.neutral[300];

  const interactiveAndPolarityTokens: Array<[string, string]> = [
    ['focus-ring', colorValue(focusRingColor, gamut)],
    ['scrim', isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.48)'],
    ['backdrop', isDark ? 'rgba(7, 10, 18, 0.82)' : 'rgba(255, 255, 255, 0.76)'],
    ['inverse-surface', colorValue(inverseSurfaceColor, gamut)],
    ['inverse-on-surface', autoContrastAPCA(inverseSurfaceColor.hex)],
    ['inverse-primary', colorValue(inversePrimaryColor, gamut)],
    ['disabled-bg', colorValue(disabledBgColor, gamut)],
    ['disabled-fg', colorValue(disabledFgColor, gamut)],
    ['disabled-border', colorValue(disabledBorderColor, gamut)],
    ['hover-overlay', isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.05)'],
    ['active-overlay', isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.1)'],
    ['selected-bg', colorValue(selectedBgColor, gamut)],
    ['on-selected-bg', autoContrastAPCA(selectedBgColor.hex)]
  ];

  const highContrastOverrides: Array<[string, string]> = highContrast
    ? isDark
      ? [
          ['surface', '#06080d'],
          ['surface-dim', '#030407'],
          ['surface-bright', '#111622'],
          ['on-surface', '#ffffff'],
          ['outline', '#94a3b8'],
          ['primary', colorValue(makeColor(0.84, 0.13, seedHue, gamut), gamut)],
          ['on-primary', '#050811']
        ]
      : [
          ['surface', '#ffffff'],
          ['surface-dim', '#f1f4f9'],
          ['surface-bright', '#ffffff'],
          ['on-surface', '#090c12'],
          ['outline', '#334155'],
          ['primary', colorValue(makeColor(0.36, 0.19, seedHue, gamut), gamut)],
          ['on-primary', '#ffffff']
        ]
    : [];

  const surfaceChroma: ThemeSurfaceChroma | undefined = seed.surfaceChroma;
  const surfaceChromaOverrides: Array<[string, string]> = (() => {
    if (!surfaceChroma || highContrast) return [];
    const hue = surfaceChroma === 'warm' ? 76 : surfaceChroma === 'tinted' ? seedHue : 255;
    const chroma =
      surfaceChroma === 'neutral'
        ? 0.002
        : surfaceChroma === 'warm'
          ? isDark
            ? 0.014
            : 0.016
          : isDark
            ? 0.028
            : 0.018;
    const surf = makeColor(isDark ? 0.145 : 0.982, chroma, hue, gamut);
    const surfDim = makeColor(isDark ? 0.112 : 0.946, chroma * 1.15, hue, gamut);
    const surfBright = makeColor(isDark ? 0.205 : 0.996, chroma * 0.85, hue, gamut);
    const surfContainer = makeColor(isDark ? 0.182 : 0.96, chroma, hue, gamut);
    const surfHigh = makeColor(isDark ? 0.24 : 0.932, chroma * 1.1, hue, gamut);
    const surfHighest = makeColor(isDark ? 0.285 : 0.902, chroma * 1.15, hue, gamut);
    const onSurf = makeColor(isDark ? 0.955 : 0.155, chroma * 0.5, hue, gamut);
    const onSurfVar = makeColor(isDark ? 0.78 : 0.42, chroma * 0.65, hue, gamut);
    const outlineCol = makeColor(isDark ? 0.42 : 0.64, chroma * 0.9, hue, gamut);
    const outlineVar = makeColor(isDark ? 0.29 : 0.84, chroma * 0.7, hue, gamut);
    return [
      ['surface', colorValue(surf, gamut)],
      ['surface-dim', colorValue(surfDim, gamut)],
      ['surface-bright', colorValue(surfBright, gamut)],
      ['surface-lowest', colorValue(isDark ? surfDim : surfBright, gamut)],
      ['surface-low', colorValue(surf, gamut)],
      ['surface-container', colorValue(surfContainer, gamut)],
      ['surface-high', colorValue(surfHigh, gamut)],
      ['surface-highest', colorValue(surfHighest, gamut)],
      ['on-surface', colorValue(onSurf, gamut)],
      ['on-surface-variant', colorValue(onSurfVar, gamut)],
      ['outline', colorValue(outlineCol, gamut)],
      ['outline-variant', colorValue(outlineVar, gamut)]
    ];
  })();

  const color: ThemeFamily = Object.fromEntries([
    ...STOPS.flatMap((stop) => [
      [`primary-${stop}`, colorValue(optimized.tonal[stop], gamut)],
      [`neutral-${stop}`, colorValue(optimized.neutral[stop], gamut)]
    ]),
    ...Object.entries(optimized.states).map(([token, value]) => [token, colorValue(value, gamut)]),
    ...Object.entries(semantic ?? {}).map(([token, value]) => [token, colorValue(value, gamut)]),
    ...elevationSurfaces,
    ...makeTintPair('primary', seedHue, 0.12),
    ...makeTintPair('success', 152, 0.11),
    ...makeTintPair('warning', 78, 0.11),
    ...makeTintPair('error', 26, 0.12),
    ...vizEntries,
    ...interactiveAndPolarityTokens,
    ...surfaceChromaOverrides,
    ...highContrastOverrides
  ]);

  const shapePreset: ThemeShapePreset | undefined = seed.shape;
  const radiusFamily: ThemeFamily =
    shapePreset === 'sharp'
      ? { sm: '0px', md: '0px', lg: '0px', pill: '0px' }
      : shapePreset === 'crisp'
        ? { sm: '2px', md: '4px', lg: '6px', pill: '999px' }
        : shapePreset === 'pill'
          ? { sm: '0.875rem', md: '1.25rem', lg: '1.75rem', pill: '999px' }
          : {
              sm: scaleValue(spacing.scale, '2xs', '0.5rem'),
              md: scaleValue(spacing.scale, 'xs', '0.75rem'),
              lg: scaleValue(spacing.scale, 'sm', '1rem'),
              pill: '999px'
            };

  const elevationPreset: ThemeElevationPreset | undefined = seed.elevation;
  const primaryColorStr = String(color.primary ?? optimized.seedHex);
  const hardInk = isDark ? primaryColorStr : String(color['on-surface'] ?? '#0f172a');
  const elevationFamily: ThemeFamily =
    elevationPreset === 'flat'
      ? { sm: 'none', md: 'none', lg: 'none' }
      : elevationPreset === 'hard'
        ? {
            sm: `2px 2px 0px ${hardInk}`,
            md: `4px 4px 0px ${hardInk}`,
            lg: `6px 6px 0px ${hardInk}`
          }
        : elevationPreset === 'glow'
          ? {
              sm: `0 0 0 1px color-mix(in oklch, ${primaryColorStr} 28%, transparent), 0 4px 16px -4px color-mix(in oklch, ${primaryColorStr} 30%, transparent)`,
              md: `0 0 0 1px color-mix(in oklch, ${primaryColorStr} 34%, transparent), 0 10px 30px -6px color-mix(in oklch, ${primaryColorStr} 36%, transparent)`,
              lg: `0 0 0 1px color-mix(in oklch, ${primaryColorStr} 42%, transparent), 0 18px 46px -8px color-mix(in oklch, ${primaryColorStr} 44%, transparent)`
            }
          : {
              sm: '0 1px 2px rgba(0, 0, 0, 0.04)',
              md: '0 4px 6px rgba(0, 0, 0, 0.05), 0 2px 4px rgba(0, 0, 0, 0.04)',
              lg: '0 10px 15px rgba(0, 0, 0, 0.06), 0 4px 6px rgba(0, 0, 0, 0.04)'
            };

  const typoProfile = seed.typography ? TYPOGRAPHY_PROFILES[seed.typography] : undefined;
  const typeFamily: ThemeFamily = {
    ...familyFromScale(typography.scale),
    ...(typoProfile
      ? {
          'font-display': typoProfile.display,
          'font-body': typoProfile.body,
          'font-mono': typoProfile.mono
        }
      : {}),
    'leading-tight': typoProfile?.leadingTight ?? '1.1',
    'leading-normal': typoProfile?.leadingNormal ?? '1.55',
    'leading-relaxed': typoProfile?.leadingRelaxed ?? '1.7',
    'tracking-tight': typoProfile?.trackingTight ?? '-0.03em',
    'tracking-normal': typoProfile?.trackingNormal ?? '0em',
    'tracking-wide': typoProfile?.trackingWide ?? '0.06em',
    'measure-narrow': '45ch',
    'measure-prose': '65ch'
  };

  return {
    name,
    seed,
    meta: {
      optimizedSeed: optimized.seedHex,
      paletteScore: optimized.scores.total,
      mode: seed.mode,
      density: seed.density,
      ratioName: ratioMeta.name,
      ratioValue: ratioMeta.value
    },
    families: {
      color,
      space: familyFromScale(spacing.scale),
      type: typeFamily,
      radius: radiusFamily,
      elevation: elevationFamily,
      motion: {
        preset: seed.motion,
        ...motionDurations,
        easing: motionEasing
      },
      state: {
        mode: seed.mode,
        density: seed.density,
        contrastProfile: seed.contrastProfile ?? 'default',
        ...(seed.shape ? { shape: seed.shape } : {}),
        ...(seed.elevation ? { elevation: seed.elevation } : {}),
        ...(seed.typography ? { typography: seed.typography } : {}),
        ...(seed.surfaceChroma ? { surfaceChroma: seed.surfaceChroma } : {}),
        'border-width': elevationPreset === 'hard' || shapePreset === 'sharp' ? '2px' : '1px'
      }
    },
    aliases: {
      primary: 'color.primary',
      'on-primary': 'color.on-primary',
      surface: 'color.surface',
      'on-surface': 'color.on-surface',
      outline: 'color.outline',
      'action-bg': 'color.primary',
      'action-fg': 'color.on-primary',
      'surface-bg': 'color.surface',
      'surface-fg': 'color.on-surface',
      'field-bg': 'color.surface',
      'field-fg': 'color.on-surface',
      'field-border': 'color.outline',
      'field-placeholder': seed.mode === 'dark' ? 'color.on-surface' : 'color.outline',
      'field-helper': 'color.on-surface',
      'field-error': 'color.error',
      'field-focus-ring': 'color.primary',
      'choice-bg': 'color.surface',
      'choice-fg': 'color.on-surface',
      'choice-border': 'color.outline',
      'choice-track': 'color.outline',
      'choice-thumb': seed.mode === 'dark' ? 'color.neutral-200' : 'color.surface',
      'choice-selected-bg': 'color.primary',
      'choice-selected-fg': 'color.on-primary',
      'choice-selected-border': 'color.primary',
      'overlay-bg': 'color.surface-bright',
      'overlay-fg': 'color.on-surface',
      'overlay-border': 'color.outline',
      'overlay-backdrop': 'color.surface-dim',
      'overlay-shadow': 'elevation.lg',
      'tab-indicator': 'color.primary',
      'tab-active-fg': 'color.primary',
      'tab-inactive-fg': 'color.on-surface',
      'list-row-bg': 'color.surface-bright',
      'list-row-fg': 'color.on-surface',
      'list-row-highlight-bg': 'color.primary-container',
      'list-row-highlight-fg': 'color.on-primary-container',
      'list-row-selected-bg': 'color.primary-container',
      'list-row-selected-fg': 'color.on-primary-container',
      'status-neutral-bg': 'color.surface-dim',
      'status-neutral-fg': 'color.on-surface',
      'status-neutral-border': 'color.outline',
      'status-brand-bg': 'color.primary-container',
      'status-brand-fg': 'color.on-primary-container',
      'status-brand-border': 'color.primary',
      'status-success-bg': 'color.success',
      'status-success-fg': 'color.on-success',
      'status-success-border': 'color.success',
      'status-warning-bg': 'color.warning',
      'status-warning-fg': 'color.on-warning',
      'status-warning-border': 'color.warning',
      'status-danger-bg': 'color.error',
      'status-danger-fg': 'color.on-error',
      'status-danger-border': 'color.error',
      'display-card-bg': 'color.surface-bright',
      'display-card-fg': 'color.on-surface',
      'display-card-border': 'color.outline',
      'display-card-muted': 'color.on-surface',
      'display-avatar-bg': 'color.primary-container',
      'display-avatar-fg': 'color.on-primary-container',
      'display-avatar-ring': 'color.outline',
      'nav-item-fg': 'color.on-surface',
      'nav-current-fg': 'color.primary',
      'nav-current-bg': 'color.primary-container',
      'nav-disabled-fg': 'color.outline',
      'nav-separator-fg': 'color.outline',
      'floating-bg': 'overlay-bg',
      'floating-fg': 'overlay-fg',
      'floating-border': 'overlay-border',
      'floating-shadow': 'overlay-shadow',
      'table-shell-bg': 'color.surface-bright',
      'table-shell-fg': 'color.on-surface',
      'table-divider': 'color.outline',
      'table-header-bg': seed.mode === 'dark' ? 'color.surface-dim' : 'color.neutral-50',
      'table-header-fg': 'color.on-surface',
      'table-cell-fg': 'color.on-surface',
      'table-row-hover-bg': 'color.surface-dim',
      'table-row-selected-bg': 'color.primary-container',
      'table-row-selected-fg': 'color.on-primary-container',
      'table-sort-affordance': 'color.primary',
      'table-sticky-header-shadow': 'elevation.sm',
      'calendar-trigger-bg': 'field-bg',
      'calendar-trigger-fg': 'field-fg',
      'calendar-trigger-border': 'field-border',
      'calendar-surface-bg': 'overlay-bg',
      'calendar-surface-fg': 'overlay-fg',
      'calendar-surface-border': 'overlay-border',
      'calendar-surface-shadow': 'overlay-shadow',
      'calendar-caption-fg': 'color.on-surface',
      'calendar-nav-bg': 'color.surface-dim',
      'calendar-nav-fg': 'color.on-surface',
      'calendar-weekday-fg': 'field-helper',
      'calendar-day-bg': 'color.surface',
      'calendar-day-fg': 'color.on-surface',
      'calendar-day-selected-bg': 'color.primary',
      'calendar-day-selected-fg': 'color.on-primary',
      'calendar-day-disabled-fg': 'field-helper',
      'calendar-day-outside-fg': 'color.outline',
      'calendar-day-today-ring': 'color.primary',
      'command-shell-bg': 'overlay-bg',
      'command-shell-fg': 'overlay-fg',
      'command-shell-border': 'overlay-border',
      'command-shell-shadow': 'overlay-shadow',
      'command-query-bg': 'field-bg',
      'command-query-fg': 'field-fg',
      'command-query-border': 'field-border',
      'command-item-bg': 'list-row-bg',
      'command-item-fg': 'list-row-fg',
      'command-item-highlight-bg': 'list-row-highlight-bg',
      'command-item-highlight-fg': 'list-row-highlight-fg',
      'range-day-bg': 'calendar-day-bg',
      'range-day-fg': 'calendar-day-fg',
      'range-day-selected-bg': 'calendar-day-selected-bg',
      'range-day-selected-fg': 'calendar-day-selected-fg',
      'range-day-between-bg': 'color.primary-container',
      'range-day-between-fg': 'color.on-primary-container',
      'shell-nav-bg': 'color.surface-dim',
      'shell-nav-fg': 'nav-item-fg',
      'shell-nav-active-bg': 'nav-current-bg',
      'shell-nav-active-fg': 'nav-current-fg',
      'shell-nav-border': 'color.outline',
      'stepper-track': 'color.outline',
      'stepper-complete': 'color.success',
      'stepper-current': 'color.primary',
      'stepper-upcoming': 'color.surface-dim',
      'stepper-error': 'color.error',
      'tree-item-bg': 'list-row-bg',
      'tree-item-fg': 'list-row-fg',
      'tree-item-selected-bg': 'list-row-selected-bg',
      'tree-item-selected-fg': 'list-row-selected-fg',
      'chart-grid': 'color.outline',
      'chart-axis': 'field-helper',
      'chart-brand': 'color.primary',
      'chart-success': 'color.success',
      'chart-warning': 'color.warning',
      'chart-danger': 'color.error',
      'chart-neutral': 'color.outline',
      'chart-surface-bg': 'display-card-bg',
      'chart-surface-fg': 'display-card-fg',
      'grid-shell-bg': 'table-shell-bg',
      'grid-shell-fg': 'table-shell-fg',
      'grid-shell-border': 'table-divider',
      'grid-header-bg': 'table-header-bg',
      'grid-header-fg': 'table-header-fg',
      'grid-cell-bg': 'table-shell-bg',
      'grid-cell-fg': 'table-cell-fg',
      'grid-cell-active-bg': 'color.primary-container',
      'grid-cell-active-fg': 'color.on-primary-container',
      'grid-pinned-shadow': 'table-sticky-header-shadow',
      'control-radius': 'radius.md',
      'control-height': 'space.sm',
      'overlay-radius': 'radius.lg'
    }
  };
}
