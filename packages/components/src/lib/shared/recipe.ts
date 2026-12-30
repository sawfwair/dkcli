import {
  assertSafeCssCustomPropertyName,
  assertSafeCssValue,
  compileComponentStyles,
  componentCaseKey,
  enumerateComponentCases,
  serializeStateVarName,
  type CompiledComponentCase,
  type CompiledComponentStyles,
  type ComponentSpec,
  type ComponentStateName,
  type ThemeContract
} from '@dkcli/core';

const styleCache = new WeakMap<ComponentSpec, WeakMap<ThemeContract, CompiledComponentStyles>>();
const serializedSlotCache = new WeakMap<CompiledComponentCase, Record<string, string>>();

function styleString(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([name, value]) => {
      const propertyName = assertSafeCssCustomPropertyName(name, 'compiled component slot style');
      return `${propertyName}: ${assertSafeCssValue(value, propertyName)};`;
    })
    .join(' ');
}

/** Returns all case keys for a component spec without compiling recipes or running proofs. */
export function getComponentCaseKeys(spec: ComponentSpec): string[] {
  return enumerateComponentCases(spec).map((componentCase) => componentCaseKey(componentCase));
}

/** Compiles and caches runtime slot styles per (spec, theme) without evaluating mathematical proofs. */
export function getCompiledComponentStyles(
  spec: ComponentSpec,
  theme: ThemeContract
): CompiledComponentStyles {
  let byTheme = styleCache.get(spec);
  if (!byTheme) {
    byTheme = new WeakMap<ThemeContract, CompiledComponentStyles>();
    styleCache.set(spec, byTheme);
  }
  const cached = byTheme.get(theme);
  if (cached) {
    return cached;
  }
  const compiled = compileComponentStyles(spec, theme);
  byTheme.set(theme, compiled);
  return compiled;
}

export function getCompiledCase(
  recipe: Pick<CompiledComponentStyles, 'cases'>,
  axes: Record<string, string>,
  componentLabel: string
): CompiledComponentCase {
  const caseKey = componentCaseKey({ axes });
  const compiledCase = recipe.cases[caseKey];
  if (!compiledCase) {
    throw new Error(`No compiled ${componentLabel} recipe case for "${caseKey}".`);
  }
  return compiledCase;
}

export function serializeCompiledSlotStyles(compiledCase: CompiledComponentCase): Record<string, string> {
  const cached = serializedSlotCache.get(compiledCase);
  if (cached) {
    return cached;
  }

  const serialized = Object.fromEntries(
    Object.entries(compiledCase.slots).map(([slotName, slotRecipe]) => {
      const vars = { ...slotRecipe.baseVars };
      for (const [state, stateVars] of Object.entries(slotRecipe.stateVars)) {
        if (!stateVars) {
          continue;
        }
        for (const [name, value] of Object.entries(stateVars)) {
          vars[serializeStateVarName(name, state as ComponentStateName)] = value;
        }
      }
      return [slotName, styleString(vars)];
    })
  );

  serializedSlotCache.set(compiledCase, serialized);
  return serialized;
}

/** Resolves cached runtime CSS slot style strings for a component spec, theme, and axis selection. */
export function resolveSlotStyles(
  spec: ComponentSpec,
  theme: ThemeContract,
  axes: Record<string, string>,
  componentLabel: string
): Record<string, string> {
  const styles = getCompiledComponentStyles(spec, theme);
  const compiledCase = getCompiledCase(styles, axes, componentLabel);
  return serializeCompiledSlotStyles(compiledCase);
}
