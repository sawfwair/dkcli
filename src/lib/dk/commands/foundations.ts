import {
  HARMONIES,
  RATIOS,
  SPRING_PRESETS,
  STOPS,
  analyzeDistinctness,
  analyzeTargetAcquisition,
  apcaCheck,
  apcaContrast,
  balanceLines,
  balanceLinesByWidth,
  compilePerfectProof,
  flowLinesByWidth,
  generateFibonacciScale,
  generateFluidScale,
  generateGlassCss,
  generateHarmony,
  generateMinimumJerk,
  generateScale,
  generateSpring,
  getCorrections,
  greedyBreak,
  joinOpticalTransforms,
  optimizePalette,
  parseCssColor,
  recommendTypography,
  semanticDark,
  semanticLight,
  simulateCvd,
  typesetParagraph,
  type CvdType,
  type HarmonyType,
  type PaletteOptimizeOptions,
  type TargetModality,
  type TypographyProfile
} from '@dkcli/core';

import {
  describeCollisions,
  describeScaleRows,
  fail,
  formatJson,
  getIntegerFlag,
  getNumberFlag,
  getStringFlag,
  normalizeHex,
  parseColorList,
  parseColorSpaceFlag,
  parseCvdModel,
  parseEngineMode,
  parseFlowSpec,
  parseGamut,
  parseWhiteSpaceMode,
  readJsonFile,
  readTextFile,
  renderPaletteLine,
  resolveFormat,
  type CliIO,
  type FlagMap,
  type ProofCommandResult
} from './shared.ts';

const DEFAULT_LINEBREAK_TEXT =
  'Compare balanced and greedy line breaks for text at different container widths.';

export function renderScale(flags: FlagMap): string {
  const helpCommand = 'scale';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'tailwind'], helpCommand);
  const base = getNumberFlag(flags, 'base', 16, helpCommand);
  const steps = getIntegerFlag(flags, 'steps', 6, helpCommand);
  const down = getIntegerFlag(flags, 'down', 2, helpCommand);
  const prefix = getStringFlag(flags, 'prefix') ?? 'space';
  const naming = getStringFlag(flags, 'naming') ?? 'natural';
  const unit = getStringFlag(flags, 'unit') ?? 'rem';
  const ratio = getStringFlag(flags, 'ratio');

  if (flags.fluid) {
    const result = generateFluidScale({
      baseMin: getNumberFlag(flags, 'base-min', base * 0.875, helpCommand),
      baseMax: getNumberFlag(flags, 'base-max', base, helpCommand),
      ratio,
      steps,
      down,
      prefix,
      naming,
      vwMin: getNumberFlag(flags, 'vw-min', 320, helpCommand),
      vwMax: getNumberFlag(flags, 'vw-max', 1440, helpCommand)
    });

    if (format === 'json') {
      return formatJson(result);
    }
    if (format === 'tailwind') {
      return formatJson(Object.fromEntries(result.scale.map((step) => [step.name, step.value])));
    }

    return [
      `/* dk scale --fluid --ratio=${result.meta.ratioName} --base-min=${result.meta.baseMin} --base-max=${result.meta.baseMax} */`,
      ':root {',
      ...describeScaleRows(result.scale, true),
      '}'
    ].join('\n');
  }

  const result =
    ratio === 'fibonacci'
      ? generateFibonacciScale({ base, steps, down, unit, prefix, naming })
      : generateScale({ base, ratio, steps, down, unit, prefix, naming });

  if (format === 'json') {
    return formatJson(result);
  }
  if (format === 'tailwind') {
    return formatJson(Object.fromEntries(result.scale.map((step) => [step.name, step.value])));
  }

  return [
    `/* dk scale --ratio=${result.meta.ratioName} --base=${result.meta.base} */`,
    ':root {',
    ...describeScaleRows(result.scale, false),
    '}'
  ].join('\n');
}

export function renderPalette(flags: FlagMap, positional: string[]): string {
  const helpCommand = 'palette';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'tailwind'], helpCommand);
  const hexInput = positional[0];
  if (!hexInput) {
    fail('Usage: dk palette <hex>', helpCommand);
  }
  const hex = normalizeHex(hexInput, 'Palette seed', helpCommand);
  const engine = parseEngineMode(flags, helpCommand);
  const gamut = parseGamut(flags, helpCommand);
  const space = parseColorSpaceFlag(flags, helpCommand);
  const cvdModel = parseCvdModel(flags, helpCommand);
  const mode = getStringFlag(flags, 'mode') ?? 'both';
  const prefix = getStringFlag(flags, 'prefix') ?? 'color';
  const harmony = getStringFlag(flags, 'harmony');
  const goal = (getStringFlag(flags, 'goal') ?? 'ui') as PaletteOptimizeOptions['goal'];
  const optimize = Object.hasOwn(flags, 'optimize') ? flags.optimize === true : engine !== 'basic';

  if (harmony) {
    if (!Object.hasOwn(HARMONIES, harmony)) {
      fail(`Unknown harmony "${harmony}".`, helpCommand);
    }
    const result = generateHarmony(hex, harmony as HarmonyType, gamut);
    if (format === 'json') {
      return formatJson(result);
    }
    if (format === 'tailwind') {
      return formatJson(
        Object.fromEntries(
          result.colors.map((color) => [
            color.label,
            Object.fromEntries(STOPS.map((stop) => [String(stop), color.tonal[stop].oklch]))
          ])
        )
      );
    }

    const lines = [`/* dk palette ${hex} --harmony=${result.type} */`];
    for (const color of result.colors) {
      lines.push('');
      lines.push(`/* ${color.label} (${color.hex}, hue +${color.hueOffset}) */`);
      lines.push(':root {');
      for (const stop of STOPS) {
        lines.push(`  --${prefix}-${color.label}-${stop}: ${color.tonal[stop].oklch}; /* ${color.tonal[stop].hex} */`);
      }
      lines.push('}');
    }
    return lines.join('\n');
  }

  const optimized = optimizePalette(hex, {
    engine,
    goal,
    gamut,
    space,
    cvdModel,
    optimize
  });
  const tonal = optimized.tonal;
  const neutral = optimized.neutral;
  const states = optimized.states;
  const light = mode === 'dark' ? null : semanticLight(tonal, neutral);
  const dark = mode === 'light' ? null : semanticDark(tonal, neutral);

  if (format === 'json') {
    return formatJson({ ...optimized, light, dark });
  }

  if (format === 'tailwind') {
    const primary: Record<string, string> = {};
    const neutralTailwind: Record<string, string> = {};
    for (const stop of STOPS) {
      primary[String(stop)] = tonal[stop].oklch;
      neutralTailwind[String(stop)] = neutral[stop].oklch;
    }
    primary.DEFAULT = tonal[500].oklch;
    neutralTailwind.DEFAULT = neutral[500].oklch;

    return formatJson({
      primary,
      neutral: neutralTailwind
    });
  }

  const semantic = (mode === 'dark' ? dark : light) ?? light ?? dark;
  const lines = [
    `/* dk palette ${hex} --engine=${engine} --goal=${goal} --space=${space} --gamut=${gamut} --cvd-model=${cvdModel} */`,
    `/* optimized seed ${optimized.seedHex} score ${optimized.scores.total} */`,
    ':root {',
    '  /* Primary tonal scale */'
  ];
  for (const stop of STOPS) {
    lines.push(`  --${prefix}-primary-${stop}: ${tonal[stop].oklch}; /* ${tonal[stop].hex} */`);
  }
  lines.push('', '  /* Neutral tonal scale (tinted) */');
  for (const stop of STOPS) {
    lines.push(`  --${prefix}-neutral-${stop}: ${neutral[stop].oklch}; /* ${neutral[stop].hex} */`);
  }
  lines.push('', `  /* Semantic tokens (${mode === 'dark' ? 'dark' : 'light'}) */`);
  for (const [name, value] of Object.entries(semantic ?? {})) {
    lines.push(renderPaletteLine(name, value, prefix));
  }
  lines.push('', '  /* State colors */');
  for (const [name, value] of Object.entries(states)) {
    lines.push(renderPaletteLine(name, value, prefix));
  }
  lines.push('}');

  if (mode === 'both' && dark) {
    lines.push('', '@media (prefers-color-scheme: dark) {', '  :root {');
    for (const [name, value] of Object.entries(dark)) {
      lines.push(`  ${renderPaletteLine(name, value, prefix).trim()}`);
    }
    lines.push('  }', '}');
  }

  return lines.join('\n');
}

export function renderGlass(flags: FlagMap): string {
  const helpCommand = 'glass';
  const format = resolveFormat(flags, 'css', ['css', 'json'], helpCommand);
  const mode = (getStringFlag(flags, 'mode') ?? 'light') as 'light' | 'dark';
  const params = {
    blur: getNumberFlag(flags, 'blur', 12, helpCommand),
    opacity: getNumberFlag(flags, 'opacity', 0.08, helpCommand),
    tint: getStringFlag(flags, 'tint') ?? (mode === 'light' ? '#ffffff' : '#000000'),
    mode,
    layers: getIntegerFlag(flags, 'layers', 1, helpCommand),
    borderOpacity: getNumberFlag(flags, 'border-opacity', 0.15, helpCommand),
    saturation: getNumberFlag(flags, 'saturation', 120, helpCommand),
    noise: getNumberFlag(flags, 'noise', 0, helpCommand),
    selector: getStringFlag(flags, 'selector') ?? '.glass',
    radius: getNumberFlag(flags, 'radius', 16, helpCommand)
  };
  const css = generateGlassCss(params);
  return format === 'json' ? formatJson({ params, css }) : css;
}

export function renderOptical(flags: FlagMap, positional: string[]): string {
  const helpCommand = 'optical';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const type = positional[0];
  if (!type) {
    fail('Usage: dk optical <type>', helpCommand);
  }
  const result = getCorrections(type, getNumberFlag(flags, 'size', 48, helpCommand));
  if (format === 'json') {
    return formatJson(result);
  }
  const lines = [`/* Optical correction: ${result.description} (${result.size}px) */`];
  const transforms = result.corrections.filter((correction) => correction.property === 'transform');
  if (transforms.length > 0) {
    lines.push(...transforms.map((correction) => `/* ${correction.reason} */`));
    lines.push(`transform: ${joinOpticalTransforms(transforms)};`);
    lines.push('');
  }
  for (const correction of result.corrections) {
    if (correction.property === 'transform') continue;
    lines.push(`/* ${correction.reason} */`);
    lines.push(`${correction.property}: ${correction.value};`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

export function renderContrast(flags: FlagMap, positional: string[]): string {
  const helpCommand = 'contrast';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  if (positional.length < 2) {
    fail('Usage: dk contrast <fg-hex> <bg-hex>', helpCommand);
  }
  const fg = normalizeHex(positional[0], 'Foreground color', helpCommand);
  const bg = normalizeHex(positional[1], 'Background color', helpCommand);
  const size = getNumberFlag(flags, 'size', 16, helpCommand);
  const weight = getNumberFlag(flags, 'weight', 400, helpCommand);
  const result = apcaContrast(fg, bg);
  const check = apcaCheck(result.Lc, size, weight);
  if (format === 'json') {
    return formatJson({ fg, bg, size, weight, ...result, ...check });
  }
  return [
    `/* dk contrast ${fg} ${bg} --size=${size} --weight=${weight} */`,
    `/* APCA Lc: ${result.Lc} (${result.polarity}) */`,
    `/* Font ${size} px, weight ${weight}: ${check.recommendation} */`
  ].join('\n');
}

export function renderEase(flags: FlagMap): string {
  const helpCommand = 'ease';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const preset = getStringFlag(flags, 'preset');
  if (preset !== undefined && !Object.hasOwn(SPRING_PRESETS, preset)) {
    fail(`Unknown spring preset "${preset}". Use ${Object.keys(SPRING_PRESETS).join(', ')}.`, helpCommand);
  }
  const params =
    preset && Object.hasOwn(SPRING_PRESETS, preset)
      ? SPRING_PRESETS[preset]
      : {
          mass: getNumberFlag(flags, 'mass', 1, helpCommand),
          stiffness: getNumberFlag(flags, 'stiffness', 180, helpCommand),
          damping: getNumberFlag(flags, 'damping', 12, helpCommand)
        };
  const sampleCount = getIntegerFlag(flags, 'samples', 50, helpCommand);
  const result = generateSpring(params, sampleCount);
  return format === 'json' ? formatJson(result) : result.css;
}


export async function renderDistinct(flags: FlagMap, positional: string[], io: CliIO): Promise<string> {
  const helpCommand = 'distinct';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const threshold = getNumberFlag(flags, 'threshold', 12, helpCommand);
  const harmony = (getStringFlag(flags, 'harmony') ?? 'split-complementary') as HarmonyType;
  const vision = (getStringFlag(flags, 'vision') ?? 'none') as 'none' | CvdType;
  const gamut = parseGamut(flags, helpCommand);
  const space = parseColorSpaceFlag(flags, helpCommand);
  const cvdModel = parseCvdModel(flags, helpCommand);
  const severity = getNumberFlag(flags, 'severity', 1, helpCommand);
  const colorsFlag = getStringFlag(flags, 'colors');

  let colors: string[];
  let seed: string | undefined;
  if (colorsFlag) {
    colors = colorsFlag.includes('#') || colorsFlag.includes(',') ? parseColorList(colorsFlag) : parseColorList(String((await readJsonFile(io, colorsFlag, helpCommand)) as string[]));
  } else if (flags.stdin) {
    const raw = JSON.parse(await io.readStdin()) as string[] | { colors: string[] };
    colors = Array.isArray(raw) ? raw : raw.colors;
  } else {
    seed = normalizeHex(positional[0] ?? '#295dff', 'Distinct seed', helpCommand);
    if (!Object.hasOwn(HARMONIES, harmony)) {
      fail(`Unknown harmony "${harmony}".`, helpCommand);
    }
    colors = generateHarmony(seed, harmony).colors.map((color) => color.hex);
  }

  const normalizedColors = colors.map((color, index) =>
    parseCssColor(normalizeHex(color, `Color ${index + 1}`, helpCommand), gamut).hex
  );
  const previewColors =
    vision === 'none'
      ? normalizedColors
      : normalizedColors.map((color) => simulateCvd(color, vision, severity, cvdModel));
  const report = analyzeDistinctness(normalizedColors, threshold, { space, gamut, cvdModel, severity });

  if (format === 'json') {
    return formatJson({
      seed,
      harmony,
      threshold,
      vision,
      space,
      gamut,
      cvdModel,
      severity,
      colors: normalizedColors,
      previewColors,
      report
    });
  }

  const lines = [
    `Minimum color difference: ΔE ${report.minDeltaE} (${report.collisions.length} collisions under ${threshold})`,
    `space ${space}  gamut ${gamut}  color vision deficiency model ${cvdModel}, severity ${severity}`,
    `colors: ${normalizedColors.join(', ')}`
  ];
  if (vision !== 'none') {
    lines.push(`${vision} preview: ${previewColors.join(', ')}`);
  }
  for (const [name, value] of Object.entries(report.cvd)) {
    lines.push(`${name}: min ΔE00 ${value.minDeltaE} (${value.collisions.length} collisions)`);
  }
  if (report.collisions.length > 0) {
    lines.push(`collisions: ${describeCollisions(report.collisions).join('; ')}`);
  }
  return lines.join('\n');
}


export function renderTarget(flags: FlagMap): string {
  const helpCommand = 'target';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const modality = (getStringFlag(flags, 'modality') ?? 'mouse') as TargetModality;
  const pathLength = getStringFlag(flags, 'path-length');
  const pathWidth = getStringFlag(flags, 'path-width');
  if ((pathLength && !pathWidth) || (!pathLength && pathWidth)) {
    fail('Provide both --path-length and --path-width together.', helpCommand);
  }
  const input = {
    distance: getNumberFlag(flags, 'distance', 320, helpCommand),
    width: getNumberFlag(flags, 'width', 44, helpCommand),
    choices: getIntegerFlag(flags, 'choices', 9, helpCommand),
    modality,
    ...(pathLength && pathWidth
      ? {
          pathLength: Number(pathLength),
          pathWidth: Number(pathWidth)
        }
      : {
          pathLength: 180,
          pathWidth: 28
        })
  };
  const report = analyzeTargetAcquisition(input);
  if (format === 'json') {
    return formatJson({ input, report });
  }
  return [
    `distance ${input.distance} px  width ${input.width} px  choices ${input.choices}  modality ${modality}`,
    `movement ${report.movementMs} ms  choice ${report.choiceMs} ms  steering ${report.steeringMs} ms  occlusion ${report.occlusionPenaltyMs} ms  total ${report.totalMs} ms`,
    `difficulty ${report.difficultyBits} bits  effective width ${report.effectiveWidth} px`
  ].join('\n');
}

export function renderText(flags: FlagMap): string {
  const helpCommand = 'text';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const engine = parseEngineMode(flags, helpCommand);
  const whiteSpace = parseWhiteSpaceMode(flags, helpCommand);
  const sampleText =
    getStringFlag(flags, 'text') ??
    'Mathematical typography is not sterile. It is the disciplined shaping of measure, contrast, spacing, and rhythm until reading feels effortless.';
  const input = {
    fontSize: getNumberFlag(flags, 'font', 18, helpCommand),
    containerWidth: getNumberFlag(flags, 'width-px', getNumberFlag(flags, 'measure', 620, helpCommand), helpCommand),
    contrastLc: getNumberFlag(flags, 'contrast', 72, helpCommand),
    profile: (getStringFlag(flags, 'profile') ?? 'default') as TypographyProfile,
    engine,
    sampleText,
    language: getStringFlag(flags, 'language') ?? 'en',
    hyphenate: Object.hasOwn(flags, 'hyphenate'),
    whiteSpace
  };
  const recommendation = recommendTypography(input);
  const typeset =
    engine === 'basic'
      ? undefined
      : typesetParagraph({
          text: sampleText,
          widthPx: input.containerWidth,
          fontSize: input.fontSize,
          lineHeight: recommendation.lineHeight,
          language: input.language,
          hyphenate: input.hyphenate,
          opticalSizing: getStringFlag(flags, 'opsz') !== 'off',
          whiteSpace,
          engine: 'advanced'
        });
  const css = [
    `/* dk text --engine=${engine} --font=${input.fontSize} --measure=${input.containerWidth} --contrast=${input.contrastLc} --profile=${input.profile} --white-space=${whiteSpace} */`,
    `/* ${recommendation.charactersPerLine} characters per line, crowding ${recommendation.crowdingRisk} */`,
    ...recommendation.warnings.map((warning) => `/* ${warning} */`),
    `max-width: ${input.containerWidth}px;`,
    `font-size: ${input.fontSize}px;`,
    `line-height: ${recommendation.lineHeight};`,
    `letter-spacing: ${recommendation.letterSpacingEm}em;`,
    `word-spacing: ${recommendation.wordSpacingEm}em;`,
    `margin-bottom: ${recommendation.paragraphSpacingPx}px;`,
    ...(whiteSpace === 'pre-wrap' ? ['white-space: pre-wrap;'] : []),
    ...(typeset
      ? [
          `/* advanced badness ${typeset.badness}  hyphenation ${typeset.usedHyphenation} */`,
          `/* prepared ${typeset.segmentCount} segments ${typeset.chunkCount} chunks */`
        ]
      : [])
  ].join('\n');

  if (format === 'json') {
    return formatJson({ input, recommendation, typeset, css });
  }
  if (format === 'text') {
    return [
      `characters per line ${recommendation.charactersPerLine}  line-height ${recommendation.lineHeight}  crowding ${recommendation.crowdingRisk}`,
      `letter-spacing ${recommendation.letterSpacingEm} em  word-spacing ${recommendation.wordSpacingEm} em  paragraph spacing ${recommendation.paragraphSpacingPx} px`,
      ...(typeset
        ? [
            `advanced badness ${typeset.badness}  average width ${typeset.averageWidth} px  lines ${typeset.lineCount}  height ${typeset.heightPx} px  maximum line width ${typeset.maxLineWidth} px`,
            `prepared ${typeset.segmentCount} segments  ${typeset.chunkCount} chunks`,
            ...typeset.lines.map((line, index) => `${index + 1}. ${line.text}`)
          ]
        : []),
      ...recommendation.warnings
    ].join('\n');
  }
  return css;
}

export async function renderLinebreak(flags: FlagMap, positional: string[], io: CliIO): Promise<string> {
  const helpCommand = 'linebreak';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const engine = parseEngineMode(flags, helpCommand);
  const whiteSpace = parseWhiteSpaceMode(flags, helpCommand);
  const flowSpec = parseFlowSpec(flags, helpCommand);
  const chars = getIntegerFlag(flags, 'chars', 22, helpCommand);
  const linesTarget = getIntegerFlag(flags, 'lines', 3, helpCommand);
  const file = getStringFlag(flags, 'file');
  const flagText = getStringFlag(flags, 'text');
  const text =
    file
      ? await readTextFile(io, file)
      : flags.stdin
        ? await io.readStdin()
        : flagText ?? (positional.length > 0 ? positional.join(' ') : DEFAULT_LINEBREAK_TEXT);
  const balanced = balanceLines(text, chars, linesTarget);
  const greedy = greedyBreak(text, chars);
  const advanced =
    engine === 'basic'
      ? undefined
      : balanceLinesByWidth({
          text,
          widthPx: getNumberFlag(flags, 'width-px', chars * 10, helpCommand),
          fontSize: getNumberFlag(flags, 'font', 18, helpCommand),
          language: getStringFlag(flags, 'language') ?? 'en',
          hyphenate: Object.hasOwn(flags, 'hyphenate'),
          opticalSizing: getStringFlag(flags, 'opsz') !== 'off',
          whiteSpace,
          targetLines: linesTarget,
          engine: 'advanced'
        });
  const flow =
    flowSpec === undefined
      ? undefined
      : flowLinesByWidth(
          {
            text,
            fontSize: getNumberFlag(flags, 'font', 18, helpCommand),
            language: getStringFlag(flags, 'language') ?? 'en',
            hyphenate: Object.hasOwn(flags, 'hyphenate'),
            opticalSizing: getStringFlag(flags, 'opsz') !== 'off',
            whiteSpace,
            engine: 'advanced'
          },
          [
            { label: 'lead', widthPx: flowSpec.leadWidthPx, maxLines: flowSpec.leadLines },
            { label: 'body', widthPx: flowSpec.bodyWidthPx }
          ]
        );

  if (format === 'json') {
    return formatJson({ text, maxChars: chars, targetLines: linesTarget, whiteSpace, flowSpec, balanced, greedy, advanced, flow });
  }

  return [
    `Line limits: ${chars} characters, ${linesTarget} target lines`,
    '',
    `Balanced (${balanced.badness})`,
    ...balanced.lines.map((line, index) => `${index + 1}. ${line}`),
    '',
    `Greedy (${greedy.badness})`,
    ...greedy.lines.map((line, index) => `${index + 1}. ${line}`),
    ...(advanced
      ? [
          '',
          `Advanced (${advanced.badness})`,
          `lines ${advanced.lineCount}  height ${advanced.heightPx} px  maximum line width ${advanced.maxLineWidth} px`,
          `prepared ${advanced.segmentCount} segments  ${advanced.chunkCount} chunks`,
          ...advanced.lines.map((line, index) => `${index + 1}. ${line.text}`)
        ]
      : []),
    ...(flow
      ? [
          '',
          `Flow (maximum line width ${flow.tightWidth} px)`,
          `prepared ${flow.segmentCount} segments  ${flow.chunkCount} chunks  used all text ${flow.usedAllText ? 'yes' : 'no'}`,
          ...flow.slots.flatMap((slot) => [
            `${slot.label} ${slot.widthPx} px${slot.maxLines !== undefined ? `, ${slot.maxLines} lines` : ''}`,
            ...slot.lines.map((line) => `${line.ordinal}. ${line.text}`)
          ])
        ]
      : [])
  ].join('\n');
}

export function renderJerk(flags: FlagMap): string {
  const helpCommand = 'jerk';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const result = generateMinimumJerk(
    getNumberFlag(flags, 'duration', 0.6, helpCommand),
    getIntegerFlag(flags, 'samples', 32, helpCommand)
  );
  if (format === 'json') {
    return formatJson(result);
  }
  if (format === 'text') {
    return [
      `Duration: ${result.duration} s`,
      `samples ${result.samples.length}`,
      `endpoint ${result.samples.at(-1)?.x ?? 1}`,
      result.linear
    ].join('\n');
  }
  return result.css;
}

export function renderPerfect(flags: FlagMap): ProofCommandResult {
  const helpCommand = 'perfect';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const engine = parseEngineMode(flags, helpCommand);
  const baseColor = normalizeHex(getStringFlag(flags, 'seed') ?? '#295dff', 'Perfect seed', helpCommand);
  const ratioName = getStringFlag(flags, 'ratio') ?? 'perfect-fourth';
  const mode = getStringFlag(flags, 'mode') ?? 'light';
  const motionPreset = getStringFlag(flags, 'motion') ?? 'snappy';
  if (mode !== 'light' && mode !== 'dark') {
    fail(`Unknown surface mode "${mode}". Supported: light, dark.`, helpCommand);
  }
  if (!Object.hasOwn(SPRING_PRESETS, motionPreset)) {
    fail(`Unknown motion preset "${motionPreset}".`, helpCommand);
  }
  if (!Object.hasOwn(RATIOS, ratioName)) {
    fail(`Unknown ratio "${ratioName}".`, helpCommand);
  }

  const compiled = compilePerfectProof({ baseColorInput: baseColor, ratioName, mode, motionPreset }, { engine });
  const {
    optimizedPalette: optimized, harmony, fluid, motion, motionCurve, surfaceHex, surfaceInk,
    primaryHex, onPrimaryHex, outlineHex, glassCss, proofCards, proofMeasure, layoutGap,
    layoutPadding, layoutProof: layout, basicComposition: composition, advancedLayout,
    composition: advancedComposition, proofImportance: saliency, distinctness, targetProof: target,
    typography, jerkProof: jerk, circleCorrections, iconCorrections, iconTransform
  } = compiled.outputs;
  const linebreak = {
    text: compiled.outputs.linebreakText,
    balanced: compiled.outputs.balancedBreak,
    greedy: compiled.outputs.greedyBreakResult,
    advanced: compiled.outputs.advancedBreak
  };
  const summary = {
    input: { seed: baseColor, ratio: ratioName, mode, motion: motionPreset, engine },
    tokens: {
      baseColor,
      optimizedSeed: optimized.seedHex,
      primaryHex,
      onPrimaryHex,
      surfaceHex,
      surfaceInk,
      outlineHex,
      accentA: harmony.colors[1].hex,
      accentB: harmony.colors[2].hex,
      motionCurve
    },
    fluid,
    proofCards,
    harmony,
    glassCss,
    layout: {
      measure: proofMeasure,
      gap: layoutGap,
      padding: layoutPadding,
      result: layout,
      composition,
      advancedLayout,
      advancedComposition,
      saliency
    },
    distinctness,
    target,
    typography,
    linebreak,
    jerk,
    optics: { circle: circleCorrections, icon: iconCorrections, iconTransform },
    report: compiled.report,
    evidence: { kind: 'mathematical', rendered: 'not-collected' }
  };

  const rootLines = [
    `/* dk perfect --seed=${baseColor} --ratio=${ratioName} --motion=${motionPreset} --mode=${mode} */`,
    `/* mathematical proofs: ${compiled.report.ok ? 'pass' : 'fail'}; rendered evidence not collected */`,
    `/* engine ${engine} optimized seed ${optimized.seedHex} score ${optimized.scores.total} */`,
    `/* primary APCA ${proofCards[1].lc} (min ${proofCards[1].minLc}) */`,
    `/* distinct min ΔE00 ${distinctness.minDeltaE} */`,
    `/* composition total ${composition.total} */`,
    `/* advanced composition ${advancedComposition.total} saliency ${saliency.elements[0]?.id ?? 'n/a'} */`,
    `/* target total ${target.totalMs}ms */`,
    `/* text crowding ${typography.crowdingRisk} */`,
    ':root {',
    `  --perfect-base-color: ${baseColor};`,
    `  --perfect-primary: ${primaryHex};`,
    `  --perfect-surface: ${surfaceHex};`,
    `  --perfect-ink: ${surfaceInk};`,
    `  --perfect-outline: ${outlineHex};`,
    `  --perfect-accent-a: ${harmony.colors[1].hex};`,
    `  --perfect-accent-b: ${harmony.colors[2].hex};`,
    `  --perfect-ratio: ${fluid.meta.ratio};`,
    `  --perfect-curve: ${motionCurve};`,
    ...fluid.scale.map((step) => `  ${step.token}: ${step.value};`),
    '}'
  ];
  const output = format === 'json' ? formatJson(summary) : format === 'text' ? [
    `Mathematical proofs: ${compiled.report.ok ? 'pass' : 'fail'} (${compiled.report.failCount} failed)`,
    'Rendered evidence: not collected',
    `primary ${primaryHex}  surface ${surfaceHex}  ratio ${fluid.meta.ratioName} (${fluid.meta.ratio})`,
    `motion ${motionPreset} settles in ${Math.round(motion.duration * 1000)} ms`,
    `distinctness ${distinctness.minDeltaE}  composition ${composition.total}  target ${target.totalMs} ms`,
    `typography crowding ${typography.crowdingRisk}  balanced break ${linebreak.balanced.badness}`,
    '',
    ...rootLines,
    '',
    glassCss
  ].join('\n') : [...rootLines, '', glassCss].join('\n');
  return {
    output,
    pass: compiled.report.ok,
    reasons: compiled.report.failures.map((failure) => `${failure.label}: ${failure.actual}; expected ${failure.expected}`)
  };
}

