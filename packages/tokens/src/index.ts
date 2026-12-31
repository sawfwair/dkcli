export type { ThemeContract, ThemeFamily } from '@dkcli/core';
export type { CreateThemeOptions, ThemeArchetypePreset } from './create-theme.ts';
export { createTheme, getThemeArchetypePreset, THEME_ARCHETYPE_PRESETS } from './create-theme.ts';
export {
  emitThemeCss,
  type EmitThemeCssOptions,
  type ThemeCssColorFormat,
  type ThemeCssDarkMode
} from './emit-css.ts';
export { emitThemeJson } from './emit-json.ts';
export {
  emitThemeDtcg,
  parseThemeDtcgOverrides,
  type DtcgGroup,
  type DtcgToken,
  type DtcgTypographyValue
} from './emit-dtcg.ts';
export { emitThemeTailwind, type EmitThemeTailwindOptions } from './emit-tailwind.ts';
export {
  diffThemes,
  formatThemeDiff,
  type AliasDiffEntry,
  type ContrastDiffEntry,
  type ThemeDiffReport,
  type TokenDiffEntry
} from './diff-themes.ts';
export { emitThemeSpecimenHtml, type EmitThemeSpecimenOptions } from './emit-specimen.ts';
export { emitThemeTs, type EmitThemeTsOptions } from './emit-ts.ts';
export {
  buildFigmaPushPayload,
  diffFigmaVariables,
  emitThemeFigmaVariables,
  parseFigmaVariables,
  type EmitThemeFigmaOptions,
  type FigmaRestPushPayload,
  type FigmaRgba,
  type FigmaSyncDiff,
  type FigmaVariableEntry,
  type FigmaVariablesPayload,
  type ParsedFigmaVariables
} from './emit-figma.ts';

export { createProjectTheme } from './create-project-theme.ts';
export type { ProjectTheme, ProjectFonts } from '@dkcli/core';
