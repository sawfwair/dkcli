import { spawnSync } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  MAX_QUALIFICATION_BYTES,
  applyThemeProjectPatch,
  assertProjectQualificationMatches,
  assertQualificationOptionsMatch,
  audit,
  compileProjectComponentFixtures,
  emitComponentsCss,
  emitStandaloneCssBundle,
  projectIdentity,
  qualificationProjectInput,
  validateQualificationOptions,
  validateThemeProject,
  type CompiledComponentRecipe,
  type ComponentProofFixture,
  type ComponentSpec,
  type ProjectQualificationReceipt,
  type ThemeElevationPreset,
  type ThemeProject,
  type ThemeShapePreset,
  type ThemeSurfaceChroma,
  type ThemeTypographyPreset
} from '@dkcli/core';
import {
  THEME_ARCHETYPE_PRESETS,
  createProjectTheme,
  createTheme,
  diffThemes,
  emitThemeCss,
  emitThemeDtcg,
  emitThemeFigmaVariables,
  emitThemeJson,
  emitThemeSpecimenHtml,
  emitThemeTailwind,
  emitThemeTs,
  formatThemeDiff,
  getThemeArchetypePreset,
  type CreateThemeOptions,
  type ThemeContract,
  type ThemeCssColorFormat,
  type ThemeCssDarkMode
} from '@dkcli/tokens';

import {
  discoverProjectFile,
  fail,
  formatJson,
  getStringFlag,
  normalizeHex,
  readJsonFile,
  readTextFile,
  resolveFormat,
  safePad,
  type CliIO,
  type FlagMap,
  type OutputFormat,
  type ProofCommandResult
} from './shared.ts';
import { writeAiOnboardingFiles } from './ecosystem.ts';
import { renderRenderedCheckCommand } from './rendered-check.ts';

const COMMANDS_DIR = path.dirname(fileURLToPath(import.meta.url));
function findWorkspaceRoot(startDir: string): string {
  let current = startDir;
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(path.join(current, 'packages/components/package.json'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir, '../../../..');
}
const WORKSPACE_ROOT = findWorkspaceRoot(COMMANDS_DIR);
const WORKSPACE_COMPONENTS_DIR = path.join(WORKSPACE_ROOT, 'packages/components');
const WORKSPACE_COMPONENTS_PACKAGE_JSON = path.join(WORKSPACE_COMPONENTS_DIR, 'package.json');
const WORKSPACE_COMPONENTS_VERIFICATION_BUNDLE_DIR = path.join(WORKSPACE_COMPONENTS_DIR, '.dk-cli-cache');
const WORKSPACE_COMPONENTS_VERIFICATION_BUNDLE = path.join(
  WORKSPACE_COMPONENTS_VERIFICATION_BUNDLE_DIR,
  'verification.js'
);
const WORKSPACE_COMPONENTS_VERIFICATION_ENTRY = path.join(WORKSPACE_COMPONENTS_DIR, 'src/lib/verification.ts');
const WORKSPACE_TSUP_BIN = path.join(WORKSPACE_ROOT, 'node_modules/.bin/tsup');

type ComponentProofFailure = {
  fixtureName: string;
  caseKey: string;
  reasons: string[];
};

type ComponentVerificationRun = {
  slug: string;
  name: string;
  themeId: string;
  themeName: string;
  caseCount: number;
  fixtureCount: number;
  pass: boolean;
  failures: ComponentProofFailure[];
};

type ComponentVerificationSummary = {
  componentCount: number;
  themeCount: number;
  runCount: number;
  passedRuns: number;
  fixtureCount: number;
  failedFixtureCount: number;
  pass: boolean;
};

type ComponentsCommandReport = {
  mode: 'verify' | 'matrix';
  evidence: { kind: 'mathematical'; rendered: 'not-collected' };
  components: string[];
  themes: string[];
  summary: ComponentVerificationSummary;
  runs: ComponentVerificationRun[];
};

type ComponentThemePreset = CreateThemeOptions & { id: string };

type ComponentVerificationEntry = {
  slug: string;
  name: string;
  createRegistration: (theme: ReturnType<typeof createTheme>) => {
    spec: ComponentSpec;
    recipe: CompiledComponentRecipe;
  };
};

type ComponentsVerificationModule = {
  COMPONENT_VERIFICATION_REGISTRY: readonly ComponentVerificationEntry[];
  DK_COMPONENT_THEME_PRESETS: readonly ComponentThemePreset[];
  findComponentVerificationEntry: (nameOrSlug: string) => ComponentVerificationEntry | undefined;
  getComponentThemePreset: (themeId: string) => ComponentThemePreset | undefined;
};

let componentsVerificationPromise: Promise<ComponentsVerificationModule> | undefined;

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function buildWorkspaceComponentsVerificationBundle(): void {
  const hasLocalTsup = existsSync(WORKSPACE_TSUP_BIN);
  const result = spawnSync(
    hasLocalTsup ? WORKSPACE_TSUP_BIN : 'pnpm',
    [
      ...(hasLocalTsup ? [] : ['exec', 'tsup']),
      WORKSPACE_COMPONENTS_VERIFICATION_ENTRY,
      '--format',
      'esm',
      '--platform',
      'node',
      '--target',
      'node20',
      '--out-dir',
      WORKSPACE_COMPONENTS_VERIFICATION_BUNDLE_DIR,
      '--silent',
      '--clean'
    ],
    {
      cwd: WORKSPACE_COMPONENTS_DIR,
      encoding: 'utf8'
    }
  );

  if (result.status === 0) {
    return;
  }

  const details = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join('\n');
  fail(`Failed to prepare the component verification bundle for dk components.\n${details}`, 'components');
}

export async function loadComponentsVerificationModule(): Promise<ComponentsVerificationModule> {
  componentsVerificationPromise ??= (async () => {
    const hasWorkspacePackage = await fileExists(WORKSPACE_COMPONENTS_PACKAGE_JSON);

    if (hasWorkspacePackage) {
      buildWorkspaceComponentsVerificationBundle();
      return (await import(
        `${pathToFileURL(WORKSPACE_COMPONENTS_VERIFICATION_BUNDLE).href}?t=${Date.now()}`
      )) as ComponentsVerificationModule;
    }

    try {
      // A literal source import lets the CLI bundle the pure proof registry without Svelte.
      return (await import(
        '../../../../packages/components/src/lib/verification.ts'
      )) as unknown as ComponentsVerificationModule;
    } catch (initialError) {
      const reason = initialError instanceof Error ? initialError.message : String(initialError);
      fail(`Unable to load bundled component verification for dk components.\n${reason}`, 'components');
    }
  })();

  return componentsVerificationPromise;
}

function parseCommaList(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function resolveComponentEntries(
  flags: FlagMap,
  helpCommand: string,
  verification: ComponentsVerificationModule
): ComponentVerificationEntry[] {
  const names = parseCommaList(getStringFlag(flags, 'name'));
  if (flags.all === true && names.length > 0) {
    fail('Use either --all or --name, not both.', helpCommand);
  }

  if (flags.all === true || names.length === 0) {
    return [...verification.COMPONENT_VERIFICATION_REGISTRY];
  }

  return names.map((name) => {
    const entry = verification.findComponentVerificationEntry(name);
    if (!entry) {
      fail(
        `Unknown component "${name}". Known components: ${verification.COMPONENT_VERIFICATION_REGISTRY.map((item) => item.slug).join(', ')}.`,
        helpCommand
      );
    }
    return entry;
  });
}

function resolveThemePresets(
  flags: FlagMap,
  helpCommand: string,
  verification: ComponentsVerificationModule
): ComponentThemePreset[] {
  const requested = parseCommaList(getStringFlag(flags, 'theme'));
  if (requested.length === 0 || requested.includes('all')) {
    return [...verification.DK_COMPONENT_THEME_PRESETS];
  }

  return requested.map((themeId) => {
    const preset = verification.getComponentThemePreset(themeId.toLowerCase());
    if (!preset) {
      fail(
        `Unknown theme "${themeId}". Known themes: ${verification.DK_COMPONENT_THEME_PRESETS.map((theme) => theme.id).join(', ')}.`,
        helpCommand
      );
    }
    return preset;
  });
}

function collectFixtureFailures(
  runName: string,
  fixture: ComponentProofFixture
): ComponentProofFailure | null {
  const reasons = [
    ...fixture.contrast
      .filter((proof) => !proof.pass)
      .map((proof) => `contrast ${proof.lc.toFixed(1)}Lc < ${proof.minLc}Lc`),
    ...fixture.distinctness
      .filter((proof) => !proof.pass)
      .map((proof) => `distinctness ${Math.min(proof.report.minDeltaE, ...(proof.cvd ? Object.values(proof.report.cvd).map((result) => result.minDeltaE) : []))} ΔE < ${proof.requiredMinDeltaE} ΔE (${proof.tokens.join(', ')}${proof.cvd ? '; CVD required' : ''})`),
    ...fixture.target
      .filter((proof) => !proof.pass)
      .map((proof) => `target ${proof.actualSizePx}px < ${proof.minSizePx}px`),
    ...fixture.layout
      .filter((proof) => !proof.pass)
      .map((proof) => `layout overflow at ${proof.widthChecks.filter((check) => !check.pass).map((check) => check.width).join(', ')}px`),
    ...fixture.helperText
      .filter((proof) => !proof.pass)
      .map((proof) => `helper text ${proof.estimatedLines.join(', ')} lines > ${proof.maxLines}`),
    ...fixture.optionRow
      .filter((proof) => !proof.pass)
      .map((proof) => `option row ${proof.actualSizePx}px < ${proof.minSizePx}px`),
    ...fixture.anchoredSurface
      .filter((proof) => !proof.pass)
      .map((proof) => `surface ${proof.surfaceWidthPx}x${proof.surfaceHeightPx}px exceeds ${proof.viewportWidth}x${proof.viewportHeight}px viewport`),
    ...fixture.motion
      .filter((proof) => !proof.pass)
      .map((proof) => `motion ${proof.durationMs}ms > ${proof.durationMaxMs}ms`),
    ...fixture.coverage.unsupported.map((kind) => `unsupported proof: ${kind}`)
  ];

  if (reasons.length === 0 && fixture.resolved && fixture.pass) {
    return null;
  }
  if (reasons.length === 0) {
    reasons.push(fixture.resolved ? 'proof fixture failed' : 'proof fixture could not be resolved');
  }

  return {
    fixtureName: `${runName} / ${fixture.name}`,
    caseKey: fixture.caseKey,
    reasons
  };
}

function buildComponentsReport(
  mode: 'verify' | 'matrix',
  componentEntries: ComponentVerificationEntry[],
  themes: ComponentThemePreset[]
): ComponentsCommandReport {
  const runs: ComponentVerificationRun[] = [];

  for (const themePreset of themes) {
    const theme = createTheme(themePreset);
    for (const componentEntry of componentEntries) {
      const registration = componentEntry.createRegistration(theme);
      const failures = registration.recipe.proofFixtures
        .map((fixture) => collectFixtureFailures(`${themePreset.name} / ${componentEntry.name}`, fixture))
        .filter((failure): failure is ComponentProofFailure => failure !== null);

      runs.push({
        slug: componentEntry.slug,
        name: componentEntry.name,
        themeId: themePreset.id,
        themeName: themePreset.name,
        caseCount: Object.keys(registration.recipe.cases).length,
        fixtureCount: registration.recipe.proofFixtures.length,
        pass: failures.length === 0,
        failures
      });
    }
  }

  const fixtureCount = runs.reduce((total, run) => total + run.fixtureCount, 0);
  const failedFixtureCount = runs.reduce((total, run) => total + run.failures.length, 0);
  const passedRuns = runs.filter((run) => run.pass).length;

  return {
    mode,
    evidence: { kind: 'mathematical', rendered: 'not-collected' },
    components: componentEntries.map((entry) => entry.slug),
    themes: themes.map((theme) => theme.id),
    summary: {
      componentCount: componentEntries.length,
      themeCount: themes.length,
      runCount: runs.length,
      passedRuns,
      fixtureCount,
      failedFixtureCount,
      pass: failedFixtureCount === 0
    },
    runs
  };
}

function renderComponentsVerifyText(report: ComponentsCommandReport): string {
  const lines: string[] = [];
  lines.push(`  components: ${report.summary.componentCount}`);
  lines.push(
    `  themes: ${report.runs
      .map((run) => run.themeName)
      .filter((value, index, array) => array.indexOf(value) === index)
      .join(', ')}`
  );
  lines.push(`  runs: ${report.summary.runCount}`);
  lines.push(`  proof fixtures: ${report.summary.fixtureCount}`);

  if (report.summary.pass) {
    lines.push('  result: all declared mathematical component proofs passed');
  } else {
    lines.push(
      `  result: ${report.summary.passedRuns}/${report.summary.runCount} runs passed, ${report.summary.failedFixtureCount} fixtures failed`
    );
  }

  lines.push('  rendered evidence: not collected');
  const fewRuns = report.runs.length <= 12;
  if (fewRuns || !report.summary.pass) {
    lines.push('');
    for (const run of report.runs) {
      lines.push(
        `${run.pass ? 'Pass' : 'Fail'}: ${run.name}, ${run.themeName}, ${run.fixtureCount} fixtures across ${run.caseCount} cases`
      );
      if (!run.pass) {
        for (const failure of run.failures) {
          const caseLabel = failure.fixtureName.endsWith(`(${failure.caseKey})`)
            ? failure.fixtureName
            : `${failure.fixtureName} (${failure.caseKey})`;
          lines.push(`    ${caseLabel}`);
          for (const reason of failure.reasons) {
            lines.push(`      - ${reason}`);
          }
        }
      }
    }
  } else {
    const themeSummaries = report.runs.reduce<Record<string, { total: number; passed: number; fixtures: number }>>(
      (accumulator, run) => {
        const bucket = (accumulator[run.themeName] ??= { total: 0, passed: 0, fixtures: 0 });
        bucket.total += 1;
        bucket.fixtures += run.fixtureCount;
        if (run.pass) {
          bucket.passed += 1;
        }
        return accumulator;
      },
      {}
    );

    lines.push('', 'By theme:');
    for (const [themeName, summary] of Object.entries(themeSummaries)) {
      lines.push(`  ${themeName}: ${summary.passed}/${summary.total} runs passed, ${summary.fixtures} fixtures`);
    }
  }

  return lines.join('\n');
}

function renderComponentsMatrixText(report: ComponentsCommandReport, themes: ComponentThemePreset[]): string {
  const themeOrder = report.themes
    .map((themeId) => themes.find((theme) => theme.id === themeId))
    .filter((theme): theme is ComponentThemePreset => Boolean(theme));
  const header = ['Component', ...themeOrder.map((theme) => theme.name)];
  const nameWidth = Math.max(header[0].length, ...report.runs.map((run) => run.name.length));
  const cellWidth = Math.max(...header.slice(1).map((label) => label.length), 7);
  const lines = ['Mathematical proofs. Rendered evidence: not collected.', ''];

  lines.push(
    `${safePad(header[0], nameWidth)}  ${header
      .slice(1)
      .map((label) => safePad(label, cellWidth))
      .join('  ')}`
  );

  for (const slug of report.components) {
    const rowRuns = report.runs.filter((run) => run.slug === slug);
    const name = rowRuns[0]?.name ?? slug;
    const cells = themeOrder.map((theme) => {
      const run = rowRuns.find((candidate) => candidate.themeId === theme.id);
      if (!run) {
        return safePad('-', cellWidth);
      }
      return safePad(`${run.pass ? 'Pass' : 'Fail'} ${run.fixtureCount}`, cellWidth);
    });
    lines.push(`${safePad(name, nameWidth)}  ${cells.join('  ')}`);
  }

  lines.push(
    '',
    `Summary: ${report.summary.passedRuns}/${report.summary.runCount} runs passed across ${report.summary.fixtureCount} fixtures`
  );
  return lines.join('\n');
}

export async function renderComponents(flags: FlagMap, positional: string[]): Promise<ProofCommandResult> {
  const helpCommand = 'components';
  const subcommand = (positional[0] ?? 'verify').toLowerCase();
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);

  if (!['verify', 'matrix'].includes(subcommand)) {
    fail(`Unknown dk components subcommand "${subcommand}". Supported: verify, matrix.`, helpCommand);
  }

  const verification = await loadComponentsVerificationModule();
  const componentEntries = resolveComponentEntries(flags, helpCommand, verification);
  const themes = resolveThemePresets(flags, helpCommand, verification);
  const report = buildComponentsReport(subcommand as 'verify' | 'matrix', componentEntries, themes);

  return {
    output: format === 'json' ? formatJson(report) : subcommand === 'matrix' ? renderComponentsMatrixText(report, themes) : renderComponentsVerifyText(report),
    pass: report.summary.pass,
    reasons: report.runs.flatMap((run) => run.failures.flatMap((failure) => failure.reasons.map((reason) => `${failure.fixtureName}: ${reason}`)))
  };
}

type ProjectMathReport = {
  mode: 'verify';
  projectId: string;
  revision: number;
  projectIdentity: string;
  viewports: number[];
  evidence: { kind: 'mathematical'; rendered: 'not-collected' };
  summary: ComponentVerificationSummary;
  runs: ComponentVerificationRun[];
  fixtures: ComponentProofFixture[];
};

async function readProject(flags: FlagMap, io: CliIO, helpCommand = 'project'): Promise<ThemeProject> {
  const input = getStringFlag(flags, 'input') ?? (await discoverProjectFile(io));
  if (!input) fail('Set --input to a portable theme project JSON file (or create dk.project.json with dk init).', helpCommand);
  const checked = validateThemeProject(await readJsonFile(io, input, helpCommand));
  if (!checked.valid) {
    fail(`Invalid theme project: ${Object.entries(checked.errors).map(([field, error]) => `${field}: ${error}`).join(' ')}`, helpCommand);
  }
  return checked.project;
}

async function buildProjectMathReport(project: ThemeProject): Promise<ProjectMathReport> {
  const verification = await loadComponentsVerificationModule();
  const theme = createProjectTheme(project.theme);
  const fixtures: ComponentProofFixture[] = [];
  const runs = verification.COMPONENT_VERIFICATION_REGISTRY.map((entry) => {
    const registration = entry.createRegistration(theme);
    const componentFixtures = compileProjectComponentFixtures(registration.spec, registration.recipe, theme, project.viewports);
    fixtures.push(...componentFixtures);
    const failures = componentFixtures
      .map((fixture) => collectFixtureFailures(`${theme.name} / ${entry.name}`, fixture))
      .filter((failure): failure is ComponentProofFailure => failure !== null);
    return {
      slug: entry.slug, name: entry.name, themeId: project.id, themeName: theme.name,
      caseCount: Object.keys(registration.recipe.cases).length,
      fixtureCount: componentFixtures.length, pass: failures.length === 0, failures
    };
  });
  const failedFixtureCount = runs.reduce((count, run) => count + run.failures.length, 0);
  return {
    mode: 'verify', projectId: project.id, revision: project.revision,
    projectIdentity: await projectIdentity(project), viewports: project.viewports,
    evidence: { kind: 'mathematical', rendered: 'not-collected' },
    summary: {
      componentCount: runs.length, themeCount: 1, runCount: runs.length,
      passedRuns: runs.filter((run) => run.pass).length, fixtureCount: fixtures.length,
      failedFixtureCount, pass: failedFixtureCount === 0
    },
    runs, fixtures
  };
}

function projectMathReasons(report: ProjectMathReport): string[] {
  return report.runs.flatMap((run) => run.failures.flatMap((failure) =>
    failure.reasons.map((reason) => `${failure.fixtureName}: ${reason}`)));
}

export async function renderProject(flags: FlagMap, positional: string[], io: CliIO): Promise<ProofCommandResult> {
  const subcommand = positional.at(0)?.toLowerCase();
  if (!['verify', 'qualify', 'patch'].includes(subcommand ?? '') || positional.length !== 1) {
    fail('Usage: dk project <verify|qualify|patch> --input=<project.json> [options]', 'project');
  }
  const format = resolveFormat(flags, subcommand === 'patch' ? 'json' : 'text', subcommand === 'patch' ? ['json'] : ['text', 'json'], 'project');
  const project = await readProject(flags, io);
  if (subcommand === 'patch') {
    const patchFile = getStringFlag(flags, 'patch');
    const outputFile = getStringFlag(flags, 'output');
    if (!patchFile || !outputFile) fail('Set --patch and --output to apply a project patch.', 'project');
    if (!io.writeFile) fail('The CLI file adapter does not support writing a project. Provide writeFile.', 'project');
    const revised = await applyThemeProjectPatch(project, await readJsonFile(io, patchFile, 'project'));
    createProjectTheme(revised.theme);
    const output = formatJson(revised);
    await io.writeFile(path.resolve(io.cwd, outputFile), `${output}\n`);
    return { output, pass: true, reasons: [] };
  }
  if (subcommand === 'verify') {
    const report = await buildProjectMathReport(project);
    const textReport: ComponentsCommandReport = {
      mode: 'verify', evidence: report.evidence,
      components: report.runs.map((run) => run.slug), themes: [project.id],
      summary: report.summary, runs: report.runs
    };
    return {
      output: format === 'json' ? formatJson(report) : `Project: ${project.theme.name} (revision ${project.revision})\nIdentity: ${report.projectIdentity}\nRecorded widths: ${project.viewports.join(', ')}px\n${renderComponentsVerifyText(textReport)}`,
      pass: report.summary.pass, reasons: projectMathReasons(report)
    };
  }
  return renderProjectQualification(flags, project, io, format);
}

function projectQualificationReasons(receipt: ProjectQualificationReceipt): string[] {
  return [
    ...receipt.mathematics.components.flatMap((result) => [
      ...result.failedCaseIds.map((id) => `${result.component}: mathematical fixture failed (${id})`),
      ...result.unsupportedCaseIds.map((id) => `${result.component}: unsupported mathematical fixture (${id})`)
    ]),
    ...receipt.measurements.flatMap((measurement) => [
      ...measurement.checks.filter((check) => check.status !== 'pass').map((check) =>
        `${measurement.component} / ${measurement.caseId} / ${measurement.viewport.width}px: ${check.kind} ${check.status}: ${check.message}`),
      ...measurement.geometry.filter((geometry) => geometry.textOverflow || geometry.containerOverflow).map((geometry) =>
        `${measurement.component} / ${measurement.caseId} / ${measurement.viewport.width}px: measured overflow at ${geometry.selector}`)
    ]),
    ...receipt.coverage.untested.map((item) => `untested: ${item}`),
    ...receipt.coverage.unsupported.map((item) => `unsupported: ${item}`),
    ...(!receipt.fonts.ready ? ['Requested fonts are not ready.'] : []),
    ...(receipt.status !== 'passed' ? [`Runtime qualification is ${receipt.status}.`] : [])
  ];
}

async function readQualificationBody(response: Response, maxBytes: number, truncate = false): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - bytes;
      if (value.byteLength > remaining) {
        await reader.cancel();
        if (truncate) return text + decoder.decode(value.subarray(0, remaining));
        fail('Qualification runtime receipt exceeds 2 MiB.', 'project');
      }
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function renderProjectQualification(
  flags: FlagMap,
  project: ThemeProject,
  io: CliIO,
  format: OutputFormat
): Promise<ProofCommandResult> {
  const runtimeUrl = getStringFlag(flags, 'runtime-url');
  if (!runtimeUrl) fail('Set --runtime-url to an explicit qualification runtime.', 'project');
  let endpoint: URL;
  try {
    const base = new URL(runtimeUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) throw new Error('Use an HTTP or HTTPS URL without embedded credentials.');
    endpoint = new URL('/api/dk/projects/qualify', base);
  } catch {
    fail(`Invalid qualification runtime URL "${runtimeUrl}". Use HTTP or HTTPS without embedded credentials.`, 'project');
  }
  const fingerprint = getStringFlag(flags, 'artifact-fingerprint');
  if (fingerprint !== undefined && !/^[a-f0-9]{64}$/.test(fingerprint)) {
    fail('Option --artifact-fingerprint requires a lowercase SHA-256 digest.', 'project');
  }
  const token = getStringFlag(flags, 'runtime-token');
  const browser = getStringFlag(flags, 'browser');
  const colorScheme = getStringFlag(flags, 'color-scheme');
  const zoom = getStringFlag(flags, 'zoom');
  const cases = getStringFlag(flags, 'cases');
  const fontFixture = getStringFlag(flags, 'font-fixture');
  const selection = validateQualificationOptions({
    ...(browser !== undefined ? { browser } : {}),
    ...(colorScheme !== undefined ? { colorScheme } : {}),
    ...(zoom !== undefined ? { zoom: Number(zoom) } : {}),
    ...(cases !== undefined ? { cases: cases.split(',').map((item) => item.trim()) } : {}),
    ...(fontFixture !== undefined ? { fontFixture } : {})
  });
  if (!selection.valid) fail(selection.errors.join(' '), 'project');
  const options = selection.options;
  const response = await (io.fetch ?? fetch)(endpoint.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ project: qualificationProjectInput(project), ...(Object.keys(options).length ? { options } : {}) }),
    signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) {
    const message = await readQualificationBody(response, 1024, true);
    fail(`Qualification runtime returned ${response.status}${message ? `: ${message}` : '.'}`, 'project');
  }
  const body = await readQualificationBody(response, MAX_QUALIFICATION_BYTES);
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    fail('Qualification runtime response must be valid JSON.', 'project');
  }
  const receipt = await assertProjectQualificationMatches(project, value, fingerprint);
  assertQualificationOptionsMatch(receipt, options);
  const verification = await loadComponentsVerificationModule();
  const expected = verification.COMPONENT_VERIFICATION_REGISTRY.map((entry) => entry.slug).sort();
  const observed = receipt.mathematics.components.map((result) => result.component).sort();
  if (JSON.stringify(expected) !== JSON.stringify(observed)) {
    fail('Qualification mathematical coverage must include all 38 shipped components.', 'project');
  }
  const reasons = projectQualificationReasons(receipt);
  return {
    output: format === 'json' ? formatJson(receipt) : [
      `Project: ${project.theme.name} (revision ${project.revision})`,
      `Identity: ${receipt.projectIdentity}`,
      `Artifact fingerprint: ${receipt.artifactFingerprint}${fingerprint === undefined ? ' (reported by runtime)' : ' (matches requested fingerprint)'}`,
      `Browser: ${receipt.browser.provider}, ${receipt.browser.version}`,
      ...(receipt.environment ? [`Environment: ${receipt.environment.colorScheme}; CSS zoom ${receipt.environment.zoom * 100}% (${receipt.environment.zoomMode}); DPR ${receipt.environment.dpr}${receipt.environment.fontFixture ? `; font fixture ${receipt.environment.fontFixture}` : ''}`] : []),
      `Result: ${receipt.status}`,
      `Mathematical fixtures: ${receipt.mathematics.fixtureCount}, ${receipt.mathematics.failedCount} failed, ${receipt.mathematics.unsupportedCount} unsupported`,
      `Measured scenes: ${receipt.measurements.length}, ${receipt.coverage.componentCount} components, ${receipt.coverage.widthCount} widths`,
      'Evidence: unsigned runtime claims scoped to the recorded scenes and checks.',
      ...reasons.map((reason) => `  - ${reason}`)
    ].join('\n'),
    pass: receipt.status === 'passed', reasons
  };
}

function slugifyProjectId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'dk-project';
}

export async function renderInit(flags: FlagMap, io: CliIO): Promise<string> {
  const format = resolveFormat(flags, 'text', ['text', 'json'], 'init');
  const presetFlag = getStringFlag(flags, 'preset');
  const archetype = presetFlag ? getThemeArchetypePreset(presetFlag) : undefined;
  if (presetFlag && !archetype) {
    fail(
      `Unknown preset "${presetFlag}". Supported presets: ${THEME_ARCHETYPE_PRESETS.map((p) => p.id).join(', ')}.`,
      'init'
    );
  }
  const name = getStringFlag(flags, 'name') ?? archetype?.name ?? 'DesignKit Project';
  const id = getStringFlag(flags, 'id') ?? slugifyProjectId(name);
  const seedColor = normalizeHex(
    getStringFlag(flags, 'seed') ?? archetype?.seed.color ?? '#295dff',
    'Seed color',
    'init'
  ) as `#${string}`;
  const ratio = getStringFlag(flags, 'ratio') ?? String(archetype?.seed.ratio ?? 'perfect-fourth');
  const mode = (getStringFlag(flags, 'mode') ?? archetype?.seed.mode ?? 'light') as 'light' | 'dark';
  const density = (getStringFlag(flags, 'density') ?? archetype?.seed.density ?? 'comfortable') as
    | 'comfortable'
    | 'compact';
  const motion = getStringFlag(flags, 'motion') ?? String(archetype?.seed.motion ?? 'snappy');
  const shape = (getStringFlag(flags, 'shape') ?? archetype?.seed.shape) as ThemeShapePreset | undefined;
  const elevation = (getStringFlag(flags, 'elevation') ?? archetype?.seed.elevation) as
    | ThemeElevationPreset
    | undefined;
  const typography = (getStringFlag(flags, 'typography') ?? archetype?.seed.typography) as
    | ThemeTypographyPreset
    | undefined;
  const surfaceChroma = (getStringFlag(flags, 'surface-chroma') ?? archetype?.seed.surfaceChroma) as
    | ThemeSurfaceChroma
    | undefined;
  const outputFile = getStringFlag(flags, 'output') ?? 'dk.project.json';
  const force = flags.force === true;

  const project: ThemeProject = {
    schemaVersion: 1,
    id,
    revision: 1,
    theme: {
      name,
      seed: {
        color: seedColor,
        ratio,
        mode,
        density,
        motion,
        ...(shape ? { shape } : {}),
        ...(elevation ? { elevation } : {}),
        ...(typography ? { typography } : {}),
        ...(surfaceChroma ? { surfaceChroma } : {})
      },
      fonts: archetype
        ? { ...archetype.fonts }
        : {
            body: 'Inter, system-ui, sans-serif',
            display: 'Inter, system-ui, sans-serif',
            mono: 'ui-monospace, SFMono-Regular, Menlo, monospace'
          }
    },
    viewports: [320, 768, 1280],
    history: [],
    reviews: []
  };

  const checked = validateThemeProject(project);
  if (!checked.valid) {
    fail(
      `Invalid project options: ${Object.entries(checked.errors).map(([field, error]) => `${field}: ${error}`).join(' ')}`,
      'init'
    );
  }
  createProjectTheme(checked.project.theme);

  if (!io.writeFile) {
    fail('The CLI file adapter does not support writing a project. Provide writeFile.', 'init');
  }
  const resolvedPath = path.resolve(io.cwd, outputFile);
  if (!force) {
    let exists = false;
    try {
      await io.readFile(resolvedPath);
      exists = true;
    } catch {
      exists = false;
    }
    if (exists) {
      fail(`File "${outputFile}" already exists. Pass --force to overwrite or --output to choose another path.`, 'init');
    }
  }

  const json = formatJson(checked.project);
  await io.writeFile(resolvedPath, `${json}\n`);
  const aiFiles = flags.ai === true ? await writeAiOnboardingFiles(checked.project, outputFile, io) : [];
  if (format === 'json') {
    return json;
  }
  const identity = await projectIdentity(checked.project);
  return [
    `Created ${outputFile}`,
    `Project: ${name} (${id})`,
    `Identity: ${identity}`,
    ...(aiFiles.length > 0 ? [`AI onboarding files: ${aiFiles.join(', ')}`] : []),
    `Next: dk build --input=${outputFile} --format=tailwind --dark --high-contrast`
  ].join('\n');
}

export async function renderBuild(flags: FlagMap, io: CliIO): Promise<string> {
  if (flags.watch === true) {
    return renderWatch({ ...flags, watch: false }, io);
  }
  const format = resolveFormat(
    flags,
    'css',
    ['css', 'css-bundle', 'tailwind', 'dtcg', 'ts', 'figma', 'json', 'html'],
    'build'
  );
  const project = await readProject(flags, io, 'build');
  const theme = createProjectTheme(project.theme);
  const includeDark = flags.dark === true || format === 'css-bundle';
  const darkTheme = includeDark
    ? createProjectTheme({
        ...project.theme,
        name: `${project.theme.name} Dark`,
        seed: { ...project.theme.seed, mode: project.theme.seed.mode === 'dark' ? 'light' : 'dark' }
      })
    : undefined;
  const includeHighContrast = flags['high-contrast'] === true || format === 'css-bundle';
  const highContrastLightTheme = includeHighContrast
    ? createTheme({ name: `${project.theme.name} High Contrast`, seed: project.theme.seed, highContrast: true })
    : undefined;
  const highContrastDarkTheme =
    includeHighContrast && darkTheme
      ? createTheme({ name: `${project.theme.name} Dark High Contrast`, seed: darkTheme.seed, highContrast: true })
      : undefined;

  const colorFormatFlag = getStringFlag(flags, 'color-format');
  if (colorFormatFlag && colorFormatFlag !== 'hex' && colorFormatFlag !== 'oklch') {
    fail(`Unsupported --color-format "${colorFormatFlag}". Use hex or oklch.`, 'build');
  }
  const colorFormat = (colorFormatFlag ?? (format === 'tailwind' || format === 'css-bundle' ? 'oklch' : 'hex')) as ThemeCssColorFormat;

  const darkModeFlag = getStringFlag(flags, 'dark-mode') ?? (format === 'css-bundle' ? 'attribute' : 'light-dark');
  if (!['attribute', 'media', 'light-dark'].includes(darkModeFlag)) {
    fail(`Unsupported --dark-mode "${darkModeFlag}". Use attribute, media, or light-dark.`, 'build');
  }
  const darkMode = darkModeFlag as ThemeCssDarkMode;

  const includeComponents = flags.components === true || format === 'css-bundle';
  if (includeComponents && format !== 'css' && format !== 'css-bundle' && format !== 'tailwind') {
    fail('Option --components is only supported with --format=css, --format=css-bundle, or --format=tailwind.', 'build');
  }

  let output: string;
  if (format === 'dtcg') {
    output = emitThemeDtcg(theme);
  } else if (format === 'tailwind') {
    output = emitThemeTailwind(theme, { colorFormat, darkTheme });
  } else if (format === 'ts') {
    output = emitThemeTs(theme, { exportName: getStringFlag(flags, 'export-name') });
  } else if (format === 'figma') {
    output = emitThemeFigmaVariables(theme, { darkTheme });
  } else if (format === 'json') {
    output = emitThemeJson(theme);
  } else if (format === 'html') {
    output = emitThemeSpecimenHtml(theme, { darkTheme });
  } else {
    output = emitThemeCss(theme, {
      colorFormat,
      darkTheme,
      darkMode,
      oklchFallback: flags['oklch-fallback'] === true,
      highContrastLightTheme,
      highContrastDarkTheme,
      emitDensityOverrides: flags['density-overrides'] === true || format === 'css-bundle',
      emitContainerUtilities: flags['container-utilities'] === true || format === 'css-bundle'
    });
  }

  if (includeComponents) {
    const verification = await loadComponentsVerificationModule();
    const entries = resolveComponentEntries(flags, 'build', verification);
    const specs = entries.map((entry) => entry.createRegistration(theme).spec);
    const lightComponentsCss = emitComponentsCss(specs, theme);
    const darkComponentsCss = darkTheme
      ? `\n\n${emitComponentsCss(specs, darkTheme, { scopeSelector: '[data-theme="dark"]' })}`
      : '';
    output = format === 'css-bundle'
      ? emitStandaloneCssBundle(output, `${lightComponentsCss}${darkComponentsCss}`)
      : `${output}\n\n${lightComponentsCss}${darkComponentsCss}`;
  }

  const outputFile = getStringFlag(flags, 'output');
  if (outputFile) {
    if (!io.writeFile) {
      fail('The CLI file adapter does not support writing files. Provide writeFile.', 'build');
    }
    await io.writeFile(path.resolve(io.cwd, outputFile), `${output}\n`);
  }
  return output;
}

function escapeGithubAnnotation(message: string): string {
  return message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function isThemeContractLike(value: unknown): value is ThemeContract {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.families === 'object' &&
    candidate.families !== null &&
    typeof candidate.aliases === 'object' &&
    candidate.aliases !== null &&
    typeof candidate.meta === 'object' &&
    candidate.meta !== null
  );
}

async function loadThemeFromFile(io: CliIO, filePath: string, helpCommand: string): Promise<ThemeContract> {
  const raw = await readJsonFile(io, filePath, helpCommand);
  const projectCheck = validateThemeProject(raw);
  if (projectCheck.valid) {
    return createProjectTheme(projectCheck.project.theme);
  }
  if (isThemeContractLike(raw)) {
    return raw;
  }
  fail(`File "${filePath}" is neither a valid ThemeProject nor a compiled ThemeContract JSON.`, helpCommand);
}

export async function renderDiff(
  flags: FlagMap,
  positional: string[],
  io: CliIO
): Promise<ProofCommandResult> {
  const helpCommand = 'diff';
  const format = resolveFormat(flags, 'text', ['text', 'markdown', 'json', 'github'], helpCommand);
  const beforePath = getStringFlag(flags, 'before') ?? positional[0];
  const afterPath = getStringFlag(flags, 'after') ?? positional[1];
  if (!beforePath || !afterPath) {
    fail('Usage: dk diff <before.json> <after.json> [--format=text|markdown|json|github] [--strict]', helpCommand);
  }

  const beforeTheme = await loadThemeFromFile(io, beforePath, helpCommand);
  const afterTheme = await loadThemeFromFile(io, afterPath, helpCommand);
  const report = diffThemes(beforeTheme, afterTheme);
  const reasons = report.contrastChanges
    .filter((entry) => entry.regression)
    .map(
      (entry) =>
        `${entry.pair}: APCA contrast regressed from Lc ${entry.beforeLc} to ${entry.afterLc} (min ${entry.minLc})`
    );

  let output: string;
  if (format === 'github') {
    const annotations: string[] = [];
    for (const reason of reasons) {
      annotations.push(
        `::error file=${escapeGithubAnnotation(afterPath)},title=DesignKit APCA Regression::${escapeGithubAnnotation(reason)}`
      );
    }
    const maxDeltaE = report.tokenChanges.reduce((max, change) => Math.max(max, change.deltaE ?? 0), 0);
    annotations.push(
      `::notice title=DesignKit Theme Diff::${escapeGithubAnnotation(
        `${report.summary.changed} changed, ${report.summary.added} added, ${report.summary.removed} removed, ${report.summary.contrastRegressions} regressions, max ΔE ${maxDeltaE.toFixed(1)}`
      )}`
    );
    output = [...annotations, '', formatThemeDiff(report, 'markdown')].join('\n');
  } else {
    output = formatThemeDiff(report, format as 'text' | 'markdown' | 'json');
  }

  return {
    output,
    pass: report.summary.pass,
    reasons
  };
}

export async function renderPreview(flags: FlagMap, io: CliIO): Promise<string> {
  const project = await readProject(flags, io, 'preview');
  const theme = createProjectTheme(project.theme);
  const darkTheme = createProjectTheme({
    ...project.theme,
    name: `${project.theme.name} Dark`,
    seed: { ...project.theme.seed, mode: project.theme.seed.mode === 'dark' ? 'light' : 'dark' }
  });
  const html = emitThemeSpecimenHtml(theme, {
    darkTheme,
    title: getStringFlag(flags, 'title') ?? `${project.theme.name} — DesignKit Specimen`
  });

  const outputFile = getStringFlag(flags, 'output');
  if (outputFile) {
    if (!io.writeFile) {
      fail('The CLI file adapter does not support writing files. Provide writeFile.', 'preview');
    }
    await io.writeFile(path.resolve(io.cwd, outputFile), html);
    return `Wrote interactive specimen to ${outputFile}`;
  }
  return html;
}

export async function renderCheck(flags: FlagMap, io: CliIO): Promise<ProofCommandResult> {
  const format = resolveFormat(flags, 'text', ['text', 'json', 'markdown', 'github'], 'check');
  if (flags.rendered === true || getStringFlag(flags, 'url')) {
    return renderRenderedCheckCommand(flags, format as 'text' | 'json' | 'markdown' | 'github');
  }
  const inputFile = getStringFlag(flags, 'input') ?? (await discoverProjectFile(io)) ?? 'dk.project.json';
  const project = await readProject(flags, io, 'check');
  const projectReport = await buildProjectMathReport(project);
  const reasons = [...projectMathReasons(projectReport)];

  const cssFile = getStringFlag(flags, 'css');
  let cssAudit:
    | {
        file: string;
        overall: number;
        pass: boolean;
        failures: string[];
        unsupported: string[];
      }
    | undefined;

  if (cssFile) {
    const css = await readTextFile(io, cssFile);
    const report = audit(css);
    const contrastIssues = report.categories
      .filter((category) => category.label === 'Contrast')
      .flatMap((category) => category.issues)
      .filter((issue) => issue.severity === 'fail')
      .map((issue) => issue.message);
    const unsupported = report.extracted.colorPairs.length === 0 ? ['contrast'] : [];
    const pass = contrastIssues.length === 0 && unsupported.length === 0;
    cssAudit = {
      file: cssFile,
      overall: report.overall,
      pass,
      failures: contrastIssues,
      unsupported
    };
    if (!pass) {
      reasons.push(
        ...contrastIssues.map((msg) => `css (${cssFile}): ${msg}`),
        ...unsupported.map((kind) => `css (${cssFile}): unsupported ${kind} check`)
      );
    }
  }

  const pass = projectReport.summary.pass && (cssAudit ? cssAudit.pass : true);
  const payload = {
    mode: 'check',
    pass,
    project: projectReport,
    ...(cssAudit ? { cssAudit } : {})
  };

  if (format === 'json') {
    return { output: formatJson(payload), pass, reasons };
  }

  if (format === 'github') {
    const annotations: string[] = [];
    for (const run of projectReport.runs) {
      for (const failure of run.failures) {
        for (const reason of failure.reasons) {
          annotations.push(
            `::error file=${escapeGithubAnnotation(inputFile)},title=DesignKit Proof Failed (${escapeGithubAnnotation(run.name)})::${escapeGithubAnnotation(`${failure.fixtureName}: ${reason}`)}`
          );
        }
      }
    }
    if (cssAudit) {
      for (const failure of cssAudit.failures) {
        annotations.push(
          `::error file=${escapeGithubAnnotation(cssAudit.file)},title=DesignKit CSS Audit::${escapeGithubAnnotation(failure)}`
        );
      }
      for (const kind of cssAudit.unsupported) {
        annotations.push(
          `::warning file=${escapeGithubAnnotation(cssAudit.file)},title=DesignKit CSS Audit::${escapeGithubAnnotation(`Unresolved ${kind} check in ${cssAudit.file}`)}`
        );
      }
    }
    annotations.push(
      `::notice title=DesignKit Check ${pass ? 'Passed' : 'Failed'}::${escapeGithubAnnotation(
        `${project.theme.name} rev ${project.revision}: ${projectReport.summary.passedRuns}/${projectReport.summary.runCount} components passed (${projectReport.summary.fixtureCount} fixtures)${cssAudit ? `; CSS ${cssAudit.overall}/100` : ''}`
      )}`
    );
    return { output: annotations.join('\n'), pass, reasons };
  }

  const lines = [
    `Check: ${project.theme.name} (revision ${project.revision})`,
    `Identity: ${projectReport.projectIdentity}`,
    `Components: ${projectReport.summary.passedRuns}/${projectReport.summary.runCount} runs passed (${projectReport.summary.fixtureCount} fixtures, ${projectReport.summary.failedFixtureCount} failed)`
  ];
  if (cssAudit) {
    lines.push(
      `CSS audit (${cssAudit.file}): ${cssAudit.overall}/100 (${cssAudit.pass ? 'PASS' : 'FAIL'})`
    );
  }
  lines.push(`Overall: ${pass ? 'PASS' : 'FAIL'}`);
  return { output: lines.join('\n'), pass, reasons };
}

export async function runWatchPass(
  flags: FlagMap,
  io: CliIO
): Promise<{ summary: string; pass: boolean }> {
  const buildFlags: FlagMap = { ...flags, watch: false };
  const outputFile = getStringFlag(flags, 'output');
  const built = await renderBuild(buildFlags, io);
  const bytes = Buffer.byteLength(built, 'utf8');
  const format = getStringFlag(flags, 'format') ?? 'css';
  const cssFile = getStringFlag(flags, 'css');
  let checkLine = '';
  let pass = true;

  if (cssFile) {
    const check = await renderCheck({ ...flags, format: 'text' }, io);
    pass = check.pass;
    checkLine = ` | check: ${check.pass ? 'PASS' : `FAIL (${check.reasons.length})`}`;
  }

  const timestamp = new Date().toISOString().slice(11, 19);
  const target = outputFile ? ` -> ${outputFile}` : '';
  return {
    summary: `[${timestamp}] built ${format} (${bytes} B)${target}${checkLine}`,
    pass
  };
}

export async function renderWatch(flags: FlagMap, io: CliIO): Promise<string> {
  const inputFile = getStringFlag(flags, 'input') ?? (await discoverProjectFile(io));
  if (!inputFile) {
    fail('Set --input to a portable theme project JSON file (or create dk.project.json with dk init).', 'watch');
  }
  const initial = await runWatchPass({ ...flags, input: inputFile }, io);
  if (flags.once === true) {
    return initial.summary;
  }

  const watchedFiles = [path.resolve(io.cwd, inputFile)];
  const cssFile = getStringFlag(flags, 'css');
  if (cssFile) {
    watchedFiles.push(path.resolve(io.cwd, cssFile));
  }

  io.stdout(initial.summary);
  io.stdout(`Watching ${watchedFiles.map((f) => path.relative(io.cwd, f) || f).join(', ')} (Ctrl+C to stop)...`);

  await new Promise<void>((resolve) => {
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    const watchers = watchedFiles.map((filePath) =>
      watch(filePath, () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          void runWatchPass({ ...flags, input: inputFile }, io)
            .then((result) => {
              io.stdout(result.summary);
            })
            .catch((error: unknown) => {
              io.stderr(error instanceof Error ? error.message : String(error));
            });
        }, 120);
      })
    );

    const stop = (): void => {
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const watcher of watchers) watcher.close();
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      resolve();
    };

    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  });

  return 'Stopped watch mode.';
}
