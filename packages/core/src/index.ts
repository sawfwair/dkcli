export * from './color.ts';
export type {
  AccessibilityContract,
  AnchoredSurfaceProofSpec,
  AxisSpec,
  ComponentCase,
  ComponentProofs,
  ComponentSpec,
  ComponentStateName,
  ContrastProofSpec,
  DistinctnessProofSpec,
  HelperTextProofSpec,
  LayoutProofSpec,
  MotionProofSpec,
  OptionRowProofSpec,
  ProofCaseSpec,
  RecipeMatch,
  RecipeRule,
  SlotSpec,
  TargetProofSpec,
  ThemeElevationPreset,
  ThemeMotionPreset,
  ThemeSeed,
  ThemeShapePreset,
  ThemeSurfaceChroma,
  ThemeTypographyPreset,
  TokenExpr
} from './component-spec.ts';
export { createComponentSpec, enumerateComponentCases } from './component-spec.ts';
export type {
  CompiledComponentCase,
  CompiledComponentRecipe,
  CompiledComponentStyles,
  CompiledSlotRecipe,
  ComponentProofFixture,
  EmitComponentCssOptions,
  ProofCoverage,
  ResolvedAnchoredSurfaceCheck,
  ResolvedContrastProof,
  ResolvedDistinctnessProof,
  ResolvedHelperTextProof,
  ResolvedLayoutCheck,
  ResolvedLayoutWidthCheck,
  ResolvedMotionProof,
  ResolvedOptionRowProof,
  ResolvedTargetProof
} from './component-compiler.ts';
export {
  buildComponentProofFixtures,
  compileComponentRecipe,
  compileComponentStyles,
  compileProjectComponentFixtures,
  componentCaseKey,
  emitComponentCss,
  emitComponentsCss,
  resolveTokenExpr,
  serializeStateVarName
} from './component-compiler.ts';
export * from './compose.ts';
export * from './component-templates.ts';
export * from './css-safety.ts';
export * from './design.ts';
export * from './import-css.ts';
export * from './interaction.ts';
export * from './layout.ts';
export * from './audit.ts';
export * from './saliency.ts';
export * from './palette.ts';
export * from './perception.ts';
export * from './scale.ts';
export type { ThemeContract, ThemeFamily, ThemeTokenValue } from './theme-contract.ts';
export * from './types.ts';
export * from './ease.ts';
export * from './fit.ts';
export * from './future-text.ts';
export * from './future.ts';
export * from './glass.ts';
export * from './jerk.ts';
export * from './linebreak.ts';
export * from './optical.ts';
export * from './typography.ts';
export * from './typeset.ts';
export * from './perfect.ts';
export * from './loop-presets.ts';
export * from './project.ts';
export * from './qualification.ts';
