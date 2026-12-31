import path from 'node:path';

import {
  emitComponentsCss,
  emitStandaloneCssBundle,
  generateComponentSource,
  importCssToProject,
  validateThemeProject,
  type ComponentFramework,
  type ThemeProject
} from '@dkcli/core';
import {
  buildFigmaPushPayload,
  createProjectTheme,
  createTheme,
  diffFigmaVariables,
  emitThemeCss,
  formatThemeDiff,
  parseFigmaVariables
} from '@dkcli/tokens';

import { loadComponentsVerificationModule } from './components-project.ts';
import {
  discoverProjectFile,
  fail,
  formatJson,
  getStringFlag,
  readJsonFile,
  readTextFile,
  resolveFormat,
  type CliIO,
  type FlagMap,
  type ProofCommandResult
} from './shared.ts';

/** `dk import <file.css>` — ingest existing CSS, cluster colors, auto-fix APCA + dark-mode hazards, emit dk.project.json. */
export async function renderImport(
  flags: FlagMap,
  positional: string[],
  io: CliIO
): Promise<string> {
  const helpCommand = 'import';
  const format = resolveFormat(flags, 'text', ['text', 'json', 'diff'], helpCommand);
  const inputFile = getStringFlag(flags, 'input') ?? positional[0];
  if (!inputFile) {
    fail('Usage: dk import <styles.css> [--output=dk.project.json] [--fix-out=fixed.css] [--name="My Theme"]', helpCommand);
  }

  const css = await readTextFile(io, inputFile);
  const thresholdFlag = getStringFlag(flags, 'cluster-threshold');
  const clusterThreshold = thresholdFlag ? Number(thresholdFlag) : 3.5;
  if (!Number.isFinite(clusterThreshold) || clusterThreshold <= 0) {
    fail('Option --cluster-threshold must be a positive number.', helpCommand);
  }

  const report = importCssToProject(css, {
    name: getStringFlag(flags, 'name'),
    id: getStringFlag(flags, 'id'),
    clusterThreshold,
    fixDarkModeHazards: flags['keep-dark-hazards'] !== true
  });

  const projectOut = getStringFlag(flags, 'output');
  if (projectOut) {
    if (!io.writeFile) fail('The CLI file adapter does not support writing files.', helpCommand);
    await io.writeFile(path.resolve(io.cwd, projectOut), `${formatJson(report.project)}\n`);
  }

  const fixOut = getStringFlag(flags, 'fix-out');
  if (fixOut) {
    if (!io.writeFile) fail('The CLI file adapter does not support writing files.', helpCommand);
    await io.writeFile(path.resolve(io.cwd, fixOut), `${report.fixedCss}\n`);
  }

  if (format === 'json') {
    return formatJson(report);
  }
  if (format === 'diff') {
    return report.unifiedDiff;
  }

  const lines = [
    `Imported CSS: ${inputFile}`,
    `Extracted seed: ${report.extractedSeed} (mode: ${report.detectedMode}, ratio: ${report.detectedRatio})`,
    `Color clusters: ${report.clusters.length} canonical (${report.duplicateColorCount} near-duplicates merged within ΔE ≤ ${clusterThreshold})`,
    `Audit score: ${report.beforeAudit.overall}/100 -> ${report.afterAudit.overall}/100`,
    `Contrast fixes applied: ${report.contrastFixes.fixes.length}`,
    `Dark-mode hazards: ${report.darkModeHazardsBefore.length} -> ${report.darkModeHazardsAfter.length} (${report.darkModeFixCount} repaired)`
  ];
  if (projectOut) lines.push(`Wrote project: ${projectOut}`);
  if (fixOut) lines.push(`Wrote repaired CSS: ${fixOut}`);
  return lines.join('\n');
}

async function loadOptionalProject(flags: FlagMap, io: CliIO, helpCommand: string): Promise<ThemeProject | null> {
  const input = getStringFlag(flags, 'input') ?? (await discoverProjectFile(io));
  if (!input) return null;
  const checked = validateThemeProject(await readJsonFile(io, input, helpCommand));
  if (!checked.valid) {
    fail(
      `Invalid theme project: ${Object.entries(checked.errors).map(([k, v]) => `${k}: ${v}`).join(' ')}`,
      helpCommand
    );
  }
  return checked.project;
}

/** `dk figma <pull|push>` — bidirectional Figma Variables sync with ΔE + APCA regression checks. */
export async function renderFigma(
  flags: FlagMap,
  positional: string[],
  io: CliIO
): Promise<ProofCommandResult> {
  const helpCommand = 'figma';
  const subcommand = (positional[0] ?? '').toLowerCase();
  if (subcommand !== 'pull' && subcommand !== 'push') {
    fail('Usage: dk figma <pull|push> [options]', helpCommand);
  }

  if (subcommand === 'pull') {
    const format = resolveFormat(flags, 'text', ['text', 'json', 'markdown'], helpCommand);
    const filePath = getStringFlag(flags, 'file') ?? positional[1];
    const fileKey = getStringFlag(flags, 'file-key');
    let rawJson = '';

    if (filePath) {
      rawJson = await readTextFile(io, filePath);
    } else if (fileKey) {
      const token = getStringFlag(flags, 'token') ?? process.env.FIGMA_TOKEN;
      if (!token) {
        fail('Provide --token or set FIGMA_TOKEN environment variable when pulling by --file-key.', helpCommand);
      }
      const resp = await (io.fetch ?? fetch)(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/variables/local`, {
        headers: { 'X-Figma-Token': token }
      });
      if (!resp.ok) {
        fail(`Figma Variables API returned ${resp.status}.`, helpCommand);
      }
      rawJson = await resp.text();
    } else {
      fail('Provide a local Figma Variables JSON path or --file-key=<FIGMA_FILE_KEY>.', helpCommand);
    }

    const parsed = parseFigmaVariables(rawJson);
    const existingProject = await loadOptionalProject(flags, io, helpCommand);

    if (existingProject) {
      const lightTheme = createProjectTheme(existingProject.theme);
      const darkTheme = createProjectTheme({
        ...existingProject.theme,
        name: `${existingProject.theme.name} Dark`,
        seed: { ...existingProject.theme.seed, mode: existingProject.theme.seed.mode === 'dark' ? 'light' : 'dark' }
      });
      const syncDiff = diffFigmaVariables(rawJson, lightTheme, darkTheme);
      const outputFile = getStringFlag(flags, 'output');
      if (outputFile) {
        if (!io.writeFile) fail('The CLI file adapter does not support writing files.', helpCommand);
        const merged: ThemeProject = {
          ...existingProject,
          revision: existingProject.revision + 1,
          theme: {
            ...existingProject.theme,
            overrides: {
              ...existingProject.theme.overrides,
              ...syncDiff.lightOverrides
            }
          }
        };
        await io.writeFile(path.resolve(io.cwd, outputFile), `${formatJson(merged)}\n`);
      }

      const reasons = syncDiff.lightDiff.contrastChanges
        .filter((entry) => entry.regression)
        .map((entry) => `${entry.pair}: APCA regressed ${entry.beforeLc} -> ${entry.afterLc} Lc`);

      const output =
        format === 'json'
          ? formatJson(syncDiff)
          : format === 'markdown'
            ? formatThemeDiff(syncDiff.lightDiff, 'markdown')
            : [
                `Figma Pull: ${syncDiff.collectionName} (${syncDiff.variableCount} variables)`,
                formatThemeDiff(syncDiff.lightDiff, 'text'),
                ...(outputFile ? [`Updated project: ${outputFile}`] : [])
              ].join('\n');

      return { output, pass: syncDiff.lightDiff.summary.pass, reasons };
    }

    const output =
      format === 'json'
        ? formatJson(parsed)
        : [
            `Figma Pull: ${parsed.collectionName} (${parsed.variableCount} variables)`,
            `Extracted seed: ${parsed.extractedSeed ?? 'none'}`,
            `Light override families: ${Object.keys(parsed.lightOverrides).join(', ') || 'none'}`,
            `Dark override families: ${Object.keys(parsed.darkOverrides).join(', ') || 'none'}`
          ].join('\n');

    return { output, pass: true, reasons: [] };
  }

  // Push flow
  const format = resolveFormat(flags, 'json', ['text', 'json'], helpCommand);
  const project = await loadOptionalProject(flags, io, helpCommand);
  if (!project) {
    fail('Set --input=<dk.project.json> or run inside a workspace with dk.project.json.', helpCommand);
  }
  const lightTheme = createProjectTheme(project.theme);
  const darkTheme = flags.dark !== false
    ? createProjectTheme({
        ...project.theme,
        name: `${project.theme.name} Dark`,
        seed: { ...project.theme.seed, mode: project.theme.seed.mode === 'dark' ? 'light' : 'dark' }
      })
    : undefined;
  const payload = buildFigmaPushPayload(lightTheme, {
    darkTheme,
    collectionName: project.theme.name
  });

  const outputFile = getStringFlag(flags, 'output');
  if (outputFile) {
    if (!io.writeFile) fail('The CLI file adapter does not support writing files.', helpCommand);
    await io.writeFile(path.resolve(io.cwd, outputFile), `${formatJson(payload)}\n`);
  }

  const fileKey = getStringFlag(flags, 'file-key');
  if (fileKey) {
    const token = getStringFlag(flags, 'token') ?? process.env.FIGMA_TOKEN;
    if (!token) {
      fail('Provide --token or set FIGMA_TOKEN environment variable when pushing to --file-key.', helpCommand);
    }
    const resp = await (io.fetch ?? fetch)(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/variables`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Figma-Token': token
      },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) {
      fail(`Figma Variables POST API returned ${resp.status}.`, helpCommand);
    }
  }

  const output =
    format === 'json'
      ? formatJson(payload)
      : [
          `Figma Push Payload: ${project.theme.name}`,
          `Variables: ${payload.variables.length} (${payload.variableModeValues.length} mode values)`,
          ...(outputFile ? [`Wrote payload: ${outputFile}`] : []),
          ...(fileKey ? [`Pushed to Figma file: ${fileKey}`] : [])
        ].join('\n');

  return { output, pass: true, reasons: [] };
}

/** `dk add <component...>` — copy owned React, Svelte 5, or zero-JS HTML+CSS components into the user's repo. */
export async function renderAdd(
  flags: FlagMap,
  positional: string[],
  io: CliIO
): Promise<string> {
  const helpCommand = 'add';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const frameworkRaw = (getStringFlag(flags, 'framework') ?? 'react').toLowerCase();
  if (!['react', 'svelte', 'html'].includes(frameworkRaw)) {
    fail(`Unsupported --framework "${frameworkRaw}". Choose react, svelte, or html.`, helpCommand);
  }
  const framework = frameworkRaw as ComponentFramework;

  const verification = await loadComponentsVerificationModule();
  const requestedNames = positional.length > 0
    ? positional.flatMap((arg) => arg.split(',').map((s) => s.trim()).filter(Boolean))
    : [];

  if (flags.all !== true && requestedNames.length === 0) {
    fail(
      `Usage: dk add <component...> [--framework=react|svelte|html] [--out=src/components/dk]\nAvailable: ${verification.COMPONENT_VERIFICATION_REGISTRY.map((c) => c.slug).join(', ')}`,
      helpCommand
    );
  }

  const entries = flags.all === true
    ? [...verification.COMPONENT_VERIFICATION_REGISTRY]
    : requestedNames.map((name) => {
        const found = verification.findComponentVerificationEntry(name);
        if (!found) {
          fail(`Unknown component "${name}".`, helpCommand);
        }
        return found;
      });

  const project = await loadOptionalProject(flags, io, helpCommand);
  const theme = project
    ? createProjectTheme(project.theme)
    : createTheme({
        name: 'DesignKit Default',
        seed: { color: '#295dff', ratio: 'perfect-fourth', mode: 'light', density: 'comfortable', motion: 'snappy' }
      });
  const darkTheme = createTheme({
    name: `${theme.name} Dark`,
    seed: { ...theme.seed, mode: theme.seed.mode === 'dark' ? 'light' : 'dark' }
  });
  const hcLight = createTheme({ name: `${theme.name} HC Light`, seed: theme.seed, highContrast: true });
  const hcDark = createTheme({ name: `${theme.name} HC Dark`, seed: darkTheme.seed, highContrast: true });

  const specs = entries.map((entry) => entry.createRegistration(theme).spec);
  const generatedFiles = specs.map((spec) => generateComponentSource(spec, framework));

  const themeCss = emitThemeCss(theme, {
    colorFormat: 'oklch',
    darkTheme,
    darkMode: 'attribute',
    highContrastLightTheme: hcLight,
    highContrastDarkTheme: hcDark,
    emitDensityOverrides: true,
    emitContainerUtilities: true
  });
  const lightCompCss = emitComponentsCss(specs, theme);
  const darkCompCss = emitComponentsCss(specs, darkTheme, { scopeSelector: '[data-theme="dark"]' });
  const cssBundle = emitStandaloneCssBundle(themeCss, `${lightCompCss}\n\n${darkCompCss}`);

  const outDir = getStringFlag(flags, 'out') ?? 'src/components/dk';
  const cssFileName = getStringFlag(flags, 'css-out') ?? path.join(outDir, 'dk-components.css');
  const dryRun = flags['dry-run'] === true;

  if (!dryRun) {
    if (!io.writeFile) fail('The CLI file adapter does not support writing files.', helpCommand);
    for (const file of generatedFiles) {
      await io.writeFile(path.resolve(io.cwd, outDir, file.filename), file.content);
    }
    await io.writeFile(path.resolve(io.cwd, cssFileName), `${cssBundle}\n`);
  }

  if (format === 'json') {
    return formatJson({
      framework,
      outDir,
      cssFile: cssFileName,
      dryRun,
      files: generatedFiles.map((file) => ({
        filename: file.filename,
        componentId: file.componentId,
        bytes: Buffer.byteLength(file.content, 'utf8'),
        ...(dryRun ? { content: file.content } : {})
      })),
      cssBytes: Buffer.byteLength(cssBundle, 'utf8')
    });
  }

  return [
    `${dryRun ? 'Dry-run generated' : 'Added'} ${generatedFiles.length} ${framework} component(s) to ${outDir}:`,
    ...generatedFiles.map((file) => `  - ${path.join(outDir, file.filename)}`),
    `  - ${cssFileName} (tokens + light/dark/high-contrast + density + compiled component CSS)`
  ].join('\n');
}

/** Scaffolds AI-native agent integration files (`.mcp.json`, `.agents/skills/designkit/SKILL.md`, `.cursor/rules/designkit.mdc`) for `dk init --ai`. */
export async function writeAiOnboardingFiles(
  project: ThemeProject,
  projectFile: string,
  io: CliIO
): Promise<string[]> {
  if (!io.writeFile) return [];
  const written: string[] = [];

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        designkit: {
          command: 'npx',
          args: ['-y', '@dkcli/cli', 'mcp']
        }
      }
    },
    null,
    2
  );
  await io.writeFile(path.resolve(io.cwd, '.mcp.json'), `${mcpJson}\n`);
  written.push('.mcp.json');

  const skillMd = `---
name: designkit
description: Enforce DesignKit (${project.theme.name}) OKLCH tokens, APCA contrast, 5-tier tonal surfaces, and dark-mode safety.
---

# DesignKit Rules for ${project.theme.name}

- Source of truth: \`${projectFile}\` (seed \`${project.theme.seed.color}\`, ratio \`${project.theme.seed.ratio}\`).
- **Never** hardcode raw hex colors or \`color-mix(..., white)\` / high-opacity \`rgba(255, 255, 255, 0.5+)\` in component styles.
- Always use semantic surface elevation tokens (\`--color-surface-lowest\`, \`--color-surface-low\`, \`--color-surface-container\`, \`--color-surface-high\`, \`--color-surface-highest\`) and adaptive tinted container pairs (\`--color-primary-tint\` / \`--color-on-primary-tint\`).
- Rebuild tokens with \`npx dk build --dark --high-contrast --density-overrides --container-utilities\`.
- Run \`npx dk check --css <stylesheet> --strict\` and \`npx dk check --rendered --url <dev-url>\` before shipping.
- Prefer calling DesignKit MCP tools (\`dk_theme\`, \`dk_audit\`, \`dk_fix_contrast\`, \`dk_import_css\`, \`dk_component_css\`) instead of guessing color math.
`;
  await io.writeFile(path.resolve(io.cwd, '.agents/skills/designkit/SKILL.md'), skillMd);
  written.push('.agents/skills/designkit/SKILL.md');

  const cursorRule = `---
description: DesignKit token and dark-mode verification rules
globs: ["**/*.css", "**/*.svelte", "**/*.tsx", "**/*.jsx", "**/*.html"]
alwaysApply: true
---

Use DesignKit semantic CSS variables generated from \`${projectFile}\`.
Never write \`color-mix(..., white)\`, light-only hex gradients, or unverified text/background contrast pairs.
Run \`npx dk check --strict\` after editing styles or tokens.
`;
  await io.writeFile(path.resolve(io.cwd, '.cursor/rules/designkit.mdc'), cursorRule);
  written.push('.cursor/rules/designkit.mdc');

  return written;
}
