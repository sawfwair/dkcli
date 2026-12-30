export type { ThemeContract, ThemeFamily } from '@dkcli/core';
export type { CreateThemeOptions } from './create-theme.ts';
export { createTheme } from './create-theme.ts';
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
  type DtcgToken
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
  emitThemeFigmaVariables,
  type EmitThemeFigmaOptions,
  type FigmaRgba,
  type FigmaVariableEntry,
  type FigmaVariablesPayload
} from './emit-figma.ts';

export { createProjectTheme } from './create-project-theme.ts';
export type { ProjectTheme, ProjectFonts } from '@dkcli/core';
