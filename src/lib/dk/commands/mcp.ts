import {
  HARMONIES,
  RATIOS,
  SPRING_PRESETS,
  apcaCheck,
  apcaContrast,
  applyAuditFixes,
  audit,
  compilePerfectProof,
  emitComponentCss,
  emitComponentsCss,
  generateComponentSource,
  generateFibonacciScale,
  generateFluidScale,
  generateHarmony,
  generateScale,
  generateSpring,
  importCssToProject,
  optimizePalette,
  projectIdentity,
  recommendTypography,
  semanticDark,
  semanticLight,
  solveApcaContrast,
  validateThemeProject,
  type ComponentFramework,
  type ComponentSpec,
  type HarmonyType,
  type ThemeSeed
} from '@dkcli/core';
import {
  buildFigmaPushPayload,
  createProjectTheme,
  createTheme,
  diffFigmaVariables,
  diffThemes,
  emitThemeCss,
  emitThemeDtcg,
  emitThemeFigmaVariables,
  emitThemeJson,
  emitThemeSpecimenHtml,
  emitThemeTailwind,
  emitThemeTs,
  formatThemeDiff,
  parseFigmaVariables,
  type ThemeCssColorFormat,
  type ThemeCssDarkMode
} from '@dkcli/tokens';

import { isRecord } from '../../json-boundary.ts';
import { loadComponentsVerificationModule } from './components-project.ts';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'dkcli',
  version: '0.4.0'
};

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
};

export type JsonRpcResponse = {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
};

type McpToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

type McpResourceDefinition = {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
};

type McpPromptDefinition = {
  name: string;
  description: string;
  arguments?: Array<{ name: string; description: string; required?: boolean }>;
};

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'dk_palette',
    description:
      'Generate an OKLCH color palette (tonal stops, tinted neutrals, semantic light/dark tokens, APCA & CVD distinctness scores, or color harmonies) from a 6-digit hex seed.',
    inputSchema: {
      type: 'object',
      properties: {
        hex: { type: 'string', description: '6-digit hex seed color, e.g. "#295dff"' },
        harmony: {
          type: 'string',
          enum: ['complementary', 'analogous', 'triadic', 'split-complementary', 'tetradic'],
          description: 'Optional color harmony mode'
        },
        goal: { type: 'string', enum: ['ui', 'viz'], default: 'ui' },
        gamut: { type: 'string', enum: ['srgb', 'p3', 'hdr'], default: 'srgb' },
        optimize: { type: 'boolean', default: true }
      },
      required: ['hex']
    }
  },
  {
    name: 'dk_contrast',
    description:
      'Calculate signed APCA lightness contrast (Lc) and size/weight pass recommendation for a foreground and background color pair.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string', description: 'Foreground hex color' },
        background: { type: 'string', description: 'Background hex color' },
        fontSize: { type: 'number', default: 16, description: 'Font size in px' },
        fontWeight: { type: 'number', default: 400, description: 'CSS font weight (100-900)' }
      },
      required: ['foreground', 'background']
    }
  },
  {
    name: 'dk_fix_contrast',
    description:
      'Mathematically repair APCA contrast by binary-searching OKLCH lightness while preserving brand hue and chroma. Accepts either a foreground/background pair or a full CSS stylesheet.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string', description: 'Foreground CSS color (for single-pair mode)' },
        background: { type: 'string', description: 'Background CSS color (for single-pair mode)' },
        targetMinLc: { type: 'number', default: 75, description: 'Target minimum APCA |Lc| (default 75)' },
        preferDirection: { type: 'string', enum: ['closest', 'darker', 'lighter'], default: 'closest' },
        css: { type: 'string', description: 'Full CSS source to auto-repair all failing contrast pairs' }
      }
    }
  },
  {
    name: 'dk_scale',
    description: 'Generate a modular, fluid CSS clamp(), or Fibonacci typography/spacing scale.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['modular', 'fluid', 'fibonacci'], default: 'fluid' },
        ratio: { type: 'string', default: 'perfect-fourth' },
        base: { type: 'number', default: 16 },
        baseMin: { type: 'number', default: 15 },
        baseMax: { type: 'number', default: 19 },
        steps: { type: 'number', default: 5 },
        down: { type: 'number', default: 2 },
        prefix: { type: 'string', default: 'size' }
      }
    }
  },
  {
    name: 'dk_audit',
    description:
      'Audit CSS source for APCA contrast, color coherence, spacing/typography scale alignment, consistency, and grid alignment (supports comments, nesting, @media/@layer, and :root var() tokens).',
    inputSchema: {
      type: 'object',
      properties: {
        css: { type: 'string', description: 'CSS source text to audit' }
      },
      required: ['css']
    }
  },
  {
    name: 'dk_theme',
    description:
      'Compile a complete DesignKit theme from a seed color and emit CSS variables (including light-dark() / OKLCH), Tailwind CSS v4 @theme, W3C DTCG JSON, TypeScript as const, Figma Variables JSON, HTML specimen, or DesignKit JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', default: 'DesignKit Theme' },
        color: { type: 'string', description: '6-digit hex seed color' },
        ratio: { type: 'string', default: 'perfect-fourth' },
        mode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        density: { type: 'string', enum: ['comfortable', 'compact'], default: 'comfortable' },
        motion: { type: 'string', enum: ['snappy', 'calm', 'expressive', 'reduced'], default: 'snappy' },
        format: {
          type: 'string',
          enum: ['css', 'tailwind', 'dtcg', 'ts', 'figma', 'json', 'html'],
          default: 'css'
        },
        colorFormat: { type: 'string', enum: ['hex', 'oklch'], default: 'oklch' },
        includeDark: { type: 'boolean', default: false },
        darkMode: { type: 'string', enum: ['attribute', 'media', 'light-dark'], default: 'light-dark' }
      },
      required: ['color']
    }
  },
  {
    name: 'dk_component_css',
    description:
      'Compile one or more DesignKit component recipes into framework-agnostic static CSS custom property rules ([data-dk="button"][data-variant="solid"] ...), usable in React, Vue, Astro, or vanilla HTML.',
    inputSchema: {
      type: 'object',
      properties: {
        component: {
          type: 'string',
          description: 'Component slug (e.g. "button", "dialog", "table") or "all" for all 38 shipped components'
        },
        color: { type: 'string', default: '#295dff', description: '6-digit hex theme seed color' },
        mode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        density: { type: 'string', enum: ['comfortable', 'compact'], default: 'comfortable' },
        rootAttribute: { type: 'string', default: 'data-dk' },
        scopeSelector: { type: 'string', description: 'Optional CSS selector prefix (e.g. "[data-theme=\\"dark\\"]")' },
        spec: { type: 'object', description: 'Optional custom ComponentSpec JSON instead of a built-in component slug' }
      }
    }
  },
  {
    name: 'dk_diff_themes',
    description:
      'Compare two theme seeds and report token additions/removals/changes, OKLCH ΔE color shifts, and APCA contrast regressions.',
    inputSchema: {
      type: 'object',
      properties: {
        beforeColor: { type: 'string', description: 'Before theme 6-digit hex seed' },
        afterColor: { type: 'string', description: 'After theme 6-digit hex seed' },
        beforeMode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        afterMode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        beforeRatio: { type: 'string', default: 'perfect-fourth' },
        afterRatio: { type: 'string', default: 'perfect-fourth' },
        format: { type: 'string', enum: ['json', 'markdown', 'text'], default: 'json' }
      },
      required: ['beforeColor', 'afterColor']
    }
  },
  {
    name: 'dk_specimen',
    description:
      'Generate a self-contained interactive HTML design system specimen with Light/Dark toggle, CVD vision filters, APCA swatch badges, fluid scale visualizer, and spring playground.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', default: 'DesignKit Specimen' },
        color: { type: 'string', description: '6-digit hex seed color' },
        ratio: { type: 'string', default: 'perfect-fourth' },
        mode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        density: { type: 'string', enum: ['comfortable', 'compact'], default: 'comfortable' },
        motion: { type: 'string', enum: ['snappy', 'calm', 'expressive', 'reduced'], default: 'snappy' }
      },
      required: ['color']
    }
  },
  {
    name: 'dk_ease',
    description: 'Convert spring physics parameters or a named preset into a CSS linear() easing curve.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['snappy', 'gentle', 'bounce', 'wobbly'] },
        mass: { type: 'number' },
        stiffness: { type: 'number' },
        damping: { type: 'number' },
        samples: { type: 'number', default: 24 }
      }
    }
  },
  {
    name: 'dk_typeset',
    description: 'Recommend line-height, tracking, paragraph spacing, and optimal measure for a given font size and container width.',
    inputSchema: {
      type: 'object',
      properties: {
        fontSizePx: { type: 'number', default: 16 },
        measurePx: { type: 'number', default: 640 },
        contrastLc: { type: 'number', default: 75 }
      }
    }
  },
  {
    name: 'dk_perfect',
    description: 'Compile a complete mathematical design proof (palette, scale, APCA contrast, CVD distinctness, spring motion, and layout fit).',
    inputSchema: {
      type: 'object',
      properties: {
        seed: { type: 'string', default: '#295dff' },
        ratio: { type: 'string', default: 'perfect-fourth' },
        mode: { type: 'string', enum: ['light', 'dark'], default: 'light' },
        motion: { type: 'string', default: 'snappy' }
      }
    }
  },
  {
    name: 'dk_project_verify',
    description: 'Validate a portable DesignKit theme project JSON document and return its SHA-256 identity and compiled theme metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'object', description: 'ThemeProject v1 JSON object' }
      },
      required: ['project']
    }
  },
  {
    name: 'dk_import_css',
    description:
      'Ingest an existing CSS stylesheet, cluster near-duplicate colors (ΔE), extract dominant seed/mode/scale ratio, auto-repair APCA contrast and dark-mode hazards, and emit fixed CSS + unified diff + dk.project.json.',
    inputSchema: {
      type: 'object',
      properties: {
        css: { type: 'string', description: 'CSS stylesheet source to import and repair' },
        name: { type: 'string', default: 'Imported DesignKit' },
        clusterThreshold: { type: 'number', default: 3.5 },
        fixDarkModeHazards: { type: 'boolean', default: true }
      },
      required: ['css']
    }
  },
  {
    name: 'dk_figma_sync',
    description:
      'Bidirectional Figma Variables sync: either parse & diff pulled Figma Variables JSON against a DesignKit seed (action="pull") or build a Figma REST API push payload (action="push").',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pull', 'push'], default: 'push' },
        color: { type: 'string', default: '#295dff', description: 'Seed hex color for push or baseline diff' },
        name: { type: 'string', default: 'DesignKit Theme' },
        figmaJson: { type: 'string', description: 'Figma Variables JSON string (required for action="pull")' },
        includeDark: { type: 'boolean', default: true }
      }
    }
  },
  {
    name: 'dk_add_component',
    description:
      'Generate owned React (.tsx), Svelte 5 (.svelte), or zero-JS HTML source for any DesignKit component along with its compiled CSS slot rules.',
    inputSchema: {
      type: 'object',
      properties: {
        component: { type: 'string', description: 'Component slug, e.g. "button", "text-field", "card", "switch"' },
        framework: { type: 'string', enum: ['react', 'svelte', 'html'], default: 'react' },
        color: { type: 'string', default: '#295dff' }
      },
      required: ['component']
    }
  }
];

export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'dk://ratios',
    name: 'Modular Scale Ratios',
    description: 'Named typographic and spacing scale ratios supported by DesignKit.',
    mimeType: 'application/json'
  },
  {
    uri: 'dk://spring-presets',
    name: 'Spring Physics Presets',
    description: 'Named spring physics presets with precomputed CSS linear() easing curves.',
    mimeType: 'application/json'
  },
  {
    uri: 'dk://harmonies',
    name: 'Color Harmonies',
    description: 'Supported OKLCH color harmony hue-offset definitions.',
    mimeType: 'application/json'
  }
];

export const MCP_PROMPTS: readonly McpPromptDefinition[] = [
  {
    name: 'design-system-from-brand',
    description: 'Generate a complete, APCA-verified design system from a single brand hex color.',
    arguments: [
      { name: 'brandColor', description: '6-digit hex brand color (e.g. #295dff)', required: true },
      { name: 'targetFormat', description: 'Target output format: css, tailwind, or dtcg (default: tailwind)' }
    ]
  },
  {
    name: 'audit-and-repair-css',
    description: 'Audit a stylesheet for APCA contrast and scale issues, then generate OKLCH-repaired CSS.',
    arguments: [{ name: 'css', description: 'CSS stylesheet source to audit and repair', required: true }]
  }
];

function stringArg(args: Record<string, unknown>, key: string, fallback?: string): string {
  const val = args[key];
  if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required string argument "${key}".`);
}

function numberArg(args: Record<string, unknown>, key: string, fallback: number): number {
  const val = args[key];
  if (val === undefined) return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) throw new Error(`Argument "${key}" must be a finite number.`);
  return num;
}

function boolArg(args: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const val = args[key];
  if (val === undefined) return fallback;
  return Boolean(val);
}

async function executeMcpTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'dk_palette': {
      const hex = stringArg(args, 'hex');
      const gamut = stringArg(args, 'gamut', 'srgb') as 'srgb' | 'p3' | 'hdr';
      if (typeof args.harmony === 'string' && args.harmony) {
        return generateHarmony(hex, args.harmony as HarmonyType, gamut);
      }
      const goal = stringArg(args, 'goal', 'ui') as 'ui' | 'viz';
      const optimize = boolArg(args, 'optimize', true);
      const optimized = optimizePalette(hex, { engine: 'advanced', goal, gamut, optimize });
      return {
        ...optimized,
        light: semanticLight(optimized.tonal, optimized.neutral),
        dark: semanticDark(optimized.tonal, optimized.neutral)
      };
    }
    case 'dk_contrast': {
      const foreground = stringArg(args, 'foreground');
      const background = stringArg(args, 'background');
      const fontSize = numberArg(args, 'fontSize', 16);
      const fontWeight = numberArg(args, 'fontWeight', 400);
      const contrast = apcaContrast(foreground, background);
      const check = apcaCheck(contrast.Lc, fontSize, fontWeight);
      return { foreground, background, fontSize, fontWeight, ...contrast, ...check };
    }
    case 'dk_fix_contrast': {
      if (typeof args.css === 'string' && args.css.trim()) {
        const result = applyAuditFixes(args.css);
        return {
          beforeOverall: result.beforeReport.overall,
          afterOverall: result.afterReport.overall,
          fixes: result.fixes,
          repairedCss: result.css
        };
      }
      const foreground = stringArg(args, 'foreground');
      const background = stringArg(args, 'background');
      const targetMinLc = numberArg(args, 'targetMinLc', 75);
      const preferDirection = stringArg(args, 'preferDirection', 'closest') as 'closest' | 'darker' | 'lighter';
      return solveApcaContrast(foreground, background, targetMinLc, { preferDirection });
    }
    case 'dk_scale': {
      const mode = stringArg(args, 'mode', 'fluid');
      const ratio = stringArg(args, 'ratio', 'perfect-fourth');
      const steps = numberArg(args, 'steps', 5);
      const down = numberArg(args, 'down', 2);
      const prefix = stringArg(args, 'prefix', 'size');
      if (mode === 'fibonacci') {
        return generateFibonacciScale({ base: numberArg(args, 'base', 16), steps, down, prefix });
      }
      if (mode === 'modular') {
        return generateScale({ base: numberArg(args, 'base', 16), ratio, steps, down, prefix });
      }
      return generateFluidScale({
        baseMin: numberArg(args, 'baseMin', 15),
        baseMax: numberArg(args, 'baseMax', 19),
        ratio,
        steps,
        down,
        prefix
      });
    }
    case 'dk_audit': {
      const css = stringArg(args, 'css');
      return audit(css);
    }
    case 'dk_theme': {
      const color = stringArg(args, 'color') as `#${string}`;
      const nameVal = stringArg(args, 'name', 'DesignKit Theme');
      const seed: ThemeSeed = {
        color,
        ratio: stringArg(args, 'ratio', 'perfect-fourth'),
        mode: stringArg(args, 'mode', 'light') as 'light' | 'dark',
        density: stringArg(args, 'density', 'comfortable') as 'comfortable' | 'compact',
        motion: stringArg(args, 'motion', 'snappy')
      };
      const format = stringArg(args, 'format', 'css');
      const colorFormat = stringArg(args, 'colorFormat', 'oklch') as ThemeCssColorFormat;
      const includeDark = boolArg(args, 'includeDark', false);
      const darkMode = stringArg(args, 'darkMode', 'light-dark') as ThemeCssDarkMode;

      const theme = createTheme({ name: nameVal, seed });
      const darkTheme = includeDark
        ? createTheme({ name: `${nameVal} Dark`, seed: { ...seed, mode: 'dark' } })
        : undefined;

      let output: string;
      if (format === 'dtcg') {
        output = emitThemeDtcg(theme);
      } else if (format === 'tailwind') {
        output = emitThemeTailwind(theme, { colorFormat, darkTheme });
      } else if (format === 'ts') {
        output = emitThemeTs(theme);
      } else if (format === 'figma') {
        output = emitThemeFigmaVariables(theme, { darkTheme });
      } else if (format === 'json') {
        output = emitThemeJson(theme);
      } else if (format === 'html') {
        output = emitThemeSpecimenHtml(theme, { darkTheme });
      } else {
        output = emitThemeCss(theme, { colorFormat, darkTheme, darkMode });
      }
      return { format, meta: theme.meta, output };
    }
    case 'dk_component_css': {
      const color = stringArg(args, 'color', '#295dff') as `#${string}`;
      const theme = createTheme({
        name: 'DesignKit Theme',
        seed: {
          color,
          ratio: 'perfect-fourth',
          mode: stringArg(args, 'mode', 'light') as 'light' | 'dark',
          density: stringArg(args, 'density', 'comfortable') as 'comfortable' | 'compact',
          motion: 'snappy'
        }
      });
      const options = {
        rootAttribute: stringArg(args, 'rootAttribute', 'data-dk'),
        scopeSelector: typeof args.scopeSelector === 'string' ? args.scopeSelector : undefined
      };
      if (isRecord(args.spec)) {
        const spec = args.spec as unknown as ComponentSpec;
        return { components: [spec.id], css: emitComponentCss(spec, theme, options) };
      }
      const requested = stringArg(args, 'component', 'button');
      const verification = await loadComponentsVerificationModule();
      const entries =
        requested.toLowerCase() === 'all'
          ? [...verification.COMPONENT_VERIFICATION_REGISTRY]
          : requested
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean)
              .map((slug) => {
                const match = verification.findComponentVerificationEntry(slug);
                if (!match) throw new Error(`Unknown component "${slug}".`);
                return match;
              });
      const specs = entries.map((entry) => entry.createRegistration(theme).spec);
      return {
        components: entries.map((entry) => entry.slug),
        css: emitComponentsCss(specs, theme, options)
      };
    }
    case 'dk_diff_themes': {
      const before = createTheme({
        name: 'Before',
        seed: {
          color: stringArg(args, 'beforeColor') as `#${string}`,
          ratio: stringArg(args, 'beforeRatio', 'perfect-fourth'),
          mode: stringArg(args, 'beforeMode', 'light') as 'light' | 'dark',
          density: 'comfortable',
          motion: 'snappy'
        }
      });
      const after = createTheme({
        name: 'After',
        seed: {
          color: stringArg(args, 'afterColor') as `#${string}`,
          ratio: stringArg(args, 'afterRatio', 'perfect-fourth'),
          mode: stringArg(args, 'afterMode', 'light') as 'light' | 'dark',
          density: 'comfortable',
          motion: 'snappy'
        }
      });
      const report = diffThemes(before, after);
      const format = stringArg(args, 'format', 'json');
      if (format === 'markdown' || format === 'text') {
        return { format, summary: report.summary, formatted: formatThemeDiff(report, format) };
      }
      return report;
    }
    case 'dk_specimen': {
      const color = stringArg(args, 'color') as `#${string}`;
      const nameVal = stringArg(args, 'name', 'DesignKit Specimen');
      const theme = createTheme({
        name: nameVal,
        seed: {
          color,
          ratio: stringArg(args, 'ratio', 'perfect-fourth'),
          mode: stringArg(args, 'mode', 'light') as 'light' | 'dark',
          density: stringArg(args, 'density', 'comfortable') as 'comfortable' | 'compact',
          motion: stringArg(args, 'motion', 'snappy')
        }
      });
      return { title: `${nameVal} — DesignKit Specimen`, html: emitThemeSpecimenHtml(theme) };
    }
    case 'dk_ease': {
      const presetName = typeof args.preset === 'string' ? args.preset : 'snappy';
      const base = SPRING_PRESETS[presetName] ?? SPRING_PRESETS.snappy;
      const params = {
        mass: numberArg(args, 'mass', base.mass),
        stiffness: numberArg(args, 'stiffness', base.stiffness),
        damping: numberArg(args, 'damping', base.damping)
      };
      return generateSpring(params, numberArg(args, 'samples', 24));
    }
    case 'dk_typeset': {
      return recommendTypography({
        fontSize: numberArg(args, 'fontSizePx', 16),
        containerWidth: numberArg(args, 'measurePx', 640),
        contrastLc: numberArg(args, 'contrastLc', 75)
      });
    }
    case 'dk_perfect': {
      return compilePerfectProof({
        baseColorInput: stringArg(args, 'seed', '#295dff'),
        ratioName: stringArg(args, 'ratio', 'perfect-fourth'),
        mode: stringArg(args, 'mode', 'light') as 'light' | 'dark',
        motionPreset: stringArg(args, 'motion', 'snappy')
      });
    }
    case 'dk_project_verify': {
      const checked = validateThemeProject(args.project);
      if (!checked.valid) {
        return { valid: false, errors: checked.errors };
      }
      const identity = await projectIdentity(checked.project);
      const compiledTheme = createProjectTheme(checked.project.theme);
      return {
        valid: true,
        projectId: checked.project.id,
        revision: checked.project.revision,
        projectIdentity: identity,
        viewports: checked.project.viewports,
        meta: compiledTheme.meta
      };
    }
    case 'dk_import_css': {
      const css = stringArg(args, 'css');
      return importCssToProject(css, {
        name: typeof args.name === 'string' ? args.name : undefined,
        clusterThreshold: numberArg(args, 'clusterThreshold', 3.5),
        fixDarkModeHazards: boolArg(args, 'fixDarkModeHazards', true)
      });
    }
    case 'dk_figma_sync': {
      const action = stringArg(args, 'action', 'push');
      const color = stringArg(args, 'color', '#295dff') as `#${string}`;
      const themeName = stringArg(args, 'name', 'DesignKit Theme');
      const includeDark = boolArg(args, 'includeDark', true);
      const light = createTheme({
        name: themeName,
        seed: { color, ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' }
      });
      const dark = includeDark
        ? createTheme({
            name: `${themeName} Dark`,
            seed: { color, ratio: 'perfect-fourth', mode: 'dark', density: 'comfortable', motion: 'snappy' }
          })
        : undefined;
      if (action === 'pull') {
        const figmaJson = stringArg(args, 'figmaJson');
        const parsed = parseFigmaVariables(figmaJson);
        const diff = diffFigmaVariables(figmaJson, light, dark);
        return { parsed, diff };
      }
      return buildFigmaPushPayload(light, { darkTheme: dark, collectionName: themeName });
    }
    case 'dk_add_component': {
      const slug = stringArg(args, 'component');
      const framework = stringArg(args, 'framework', 'react') as ComponentFramework;
      const color = stringArg(args, 'color', '#295dff') as `#${string}`;
      const verification = await loadComponentsVerificationModule();
      const entry = verification.findComponentVerificationEntry(slug);
      if (!entry) {
        throw new Error(`Unknown component "${slug}".`);
      }
      const theme = createTheme({
        name: 'DesignKit',
        seed: { color, ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' }
      });
      const { spec } = entry.createRegistration(theme);
      const file = generateComponentSource(spec, framework);
      const css = emitComponentCss(spec, theme);
      return { file, css };
    }
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

function readMcpResource(uri: string): { uri: string; mimeType: string; text: string } {
  switch (uri) {
    case 'dk://ratios':
      return { uri, mimeType: 'application/json', text: JSON.stringify(RATIOS, null, 2) };
    case 'dk://spring-presets': {
      const presets = Object.fromEntries(
        Object.entries(SPRING_PRESETS).map(([name, params]) => [
          name,
          { ...params, linear: generateSpring(params, 24).linear.replace(/\s+/g, ' ').trim() }
        ])
      );
      return { uri, mimeType: 'application/json', text: JSON.stringify(presets, null, 2) };
    }
    case 'dk://harmonies':
      return { uri, mimeType: 'application/json', text: JSON.stringify(HARMONIES, null, 2) };
    default:
      throw new Error(`Unknown MCP resource URI: ${uri}`);
  }
}

function getMcpPrompt(
  name: string,
  args: Record<string, unknown>
): { description: string; messages: Array<{ role: string; content: { type: 'text'; text: string } }> } {
  if (name === 'design-system-from-brand') {
    const brandColor = stringArg(args, 'brandColor', '#295dff');
    const targetFormat = stringArg(args, 'targetFormat', 'tailwind');
    return {
      description: 'Generate an APCA-verified design system from a brand color',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Build a complete mathematical design system from brand color ${brandColor}:
1. Call dk_palette to inspect the optimized OKLCH ramp and CVD distinctness scores.
2. Call dk_theme with color="${brandColor}", format="${targetFormat}", includeDark=true to emit production tokens.
3. Verify critical semantic pairs with dk_contrast and repair any edge cases with dk_fix_contrast.`
          }
        }
      ]
    };
  }
  if (name === 'audit-and-repair-css') {
    const css = stringArg(args, 'css', '');
    return {
      description: 'Audit and repair CSS contrast failures',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Audit the following CSS with dk_audit, then call dk_fix_contrast with the same CSS to repair any failing APCA contrast pairs while preserving hue and chroma:\n\n\`\`\`css\n${css}\n\`\`\``
          }
        }
      ]
    };
  }
  throw new Error(`Unknown MCP prompt: ${name}`);
}

/** Handles one JSON-RPC 2.0 MCP message and returns a response (or null for notifications). */
export async function handleMcpMessage(raw: unknown): Promise<JsonRpcResponse | null> {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' }
    };
  }

  const id = (raw.id as string | number | null | undefined) ?? null;
  const isNotification = raw.id === undefined;
  const params = isRecord(raw.params) ? raw.params : {};

  if (raw.method === 'notifications/initialized' || raw.method === 'notifications/cancelled') {
    return null;
  }

  if (raw.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: MCP_SERVER_INFO
      }
    };
  }

  if (raw.method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (raw.method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (raw.method === 'tools/call') {
    const toolName = typeof params.name === 'string' ? params.name : '';
    const toolArgs = isRecord(params.arguments) ? params.arguments : {};
    try {
      const data = await executeMcpTool(toolName, toolArgs);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          isError: false
        }
      };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
          isError: true
        }
      };
    }
  }

  if (raw.method === 'resources/list') {
    return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
  }

  if (raw.method === 'resources/read') {
    const uri = typeof params.uri === 'string' ? params.uri : '';
    try {
      return { jsonrpc: '2.0', id, result: { contents: [readMcpResource(uri)] } };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: error instanceof Error ? error.message : String(error) }
      };
    }
  }

  if (raw.method === 'prompts/list') {
    return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };
  }

  if (raw.method === 'prompts/get') {
    const promptName = typeof params.name === 'string' ? params.name : '';
    const promptArgs = isRecord(params.arguments) ? params.arguments : {};
    try {
      return { jsonrpc: '2.0', id, result: getMcpPrompt(promptName, promptArgs) };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: error instanceof Error ? error.message : String(error) }
      };
    }
  }

  if (isNotification) {
    return null;
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${raw.method}` }
  };
}

/** Runs the DesignKit MCP server over stdio, supporting both newline-delimited JSON-RPC and Content-Length framing. */
export async function runMcpStdioServer(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout
): Promise<void> {
  let buffer = Buffer.alloc(0);

  const writeResponse = (response: JsonRpcResponse, framed: boolean): void => {
    const payload = JSON.stringify(response);
    if (framed) {
      const byteLength = Buffer.byteLength(payload, 'utf8');
      output.write(`Content-Length: ${byteLength}\r\n\r\n${payload}`);
    } else {
      output.write(`${payload}\n`);
    }
  };

  const processMessage = async (text: string, framed: boolean): Promise<void> => {
    const trimmed = text.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      writeResponse(
        { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON.' } },
        framed
      );
      return;
    }
    const response = await handleMcpMessage(parsed);
    if (response) {
      writeResponse(response, framed);
    }
  };

  for await (const chunk of input) {
    const next = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
    buffer = Buffer.concat([buffer, next]);

    while (buffer.length > 0) {
      const textStart = buffer.subarray(0, Math.min(buffer.length, 32)).toString('utf8');
      if (/^Content-Length:/i.test(textStart)) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) break;
        const header = buffer.subarray(0, headerEnd).toString('utf8');
        const match = header.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(headerEnd + 4);
          continue;
        }
        const length = Number(match[1]);
        const bodyStart = headerEnd + 4;
        if (buffer.length < bodyStart + length) break;
        const body = buffer.subarray(bodyStart, bodyStart + length).toString('utf8');
        buffer = buffer.subarray(bodyStart + length);
        await processMessage(body, true);
      } else {
        const newlineIndex = buffer.indexOf('\n');
        if (newlineIndex === -1) break;
        const line = buffer.subarray(0, newlineIndex).toString('utf8');
        buffer = buffer.subarray(newlineIndex + 1);
        await processMessage(line, false);
      }
    }
  }
}
