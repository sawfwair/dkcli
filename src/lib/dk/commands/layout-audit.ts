import path from 'node:path';

import {
  analyzeEmbeddingTopologyHeuristic,
  analyzeImportance,
  applyAuditFixes,
  audit,
  diagnoseFutureTopology,
  formatAuditCss,
  generateLayoutCss,
  refineFutureItems,
  scoreComposition,
  scoreDesignComposition,
  solveDesignLayout,
  solveStackLayout,
  type FutureDiagnosis,
  type FutureTopologyItem,
  type FutureTopologyReport,
  type ImportanceMode,
  type LayoutItem,
  type Rect
} from '@dkcli/core';

import {
  describeRuntime,
  fail,
  formatJson,
  getIntegerFlag,
  getNumberFlag,
  getStringFlag,
  localRuntime,
  parseDesignDocument,
  parseDimension,
  parseEngineMode,
  parseLayoutItems,
  parseRects,
  postRuntimeJson,
  readJsonFile,
  readTextFile,
  resolveFormat,
  resolveRuntimeBaseUrl,
  safePad,
  type CliIO,
  type FlagMap,
  type ProofCommandResult
} from './shared.ts';

export const LAYOUT_SCENARIOS: Record<string, LayoutItem[]> = {
  dashboard: [
    { id: 'nav', min: 120, preferred: 160, max: 220, grow: 0.6, shrink: 0.6 },
    { id: 'main', min: 280, preferred: 420, grow: 2.4, shrink: 2.4 },
    { id: 'aside', min: 140, preferred: 180, max: 240, grow: 0.8, shrink: 0.8 }
  ],
  console: [
    { id: 'log', min: 220, preferred: 360, grow: 2, shrink: 2 },
    { id: 'inspector', min: 160, preferred: 220, max: 300, grow: 1, shrink: 1 },
    { id: 'controls', min: 120, preferred: 160, max: 220, grow: 0.7, shrink: 0.7 }
  ],
  dense: [
    { id: 'A', min: 72, preferred: 92, max: 120, grow: 1, shrink: 1.5 },
    { id: 'B', min: 84, preferred: 110, max: 150, grow: 1.1, shrink: 1.2 },
    { id: 'C', min: 96, preferred: 132, max: 180, grow: 1.25, shrink: 1.1 },
    { id: 'D', min: 88, preferred: 124, max: 170, grow: 0.95, shrink: 1 }
  ]
};

export const COMPOSE_VARIANTS: Record<string, Rect[]> = {
  balanced: [
    { id: 'hero', x: 36, y: 30, width: 150, height: 72 },
    { id: 'body', x: 36, y: 124, width: 150, height: 126 },
    { id: 'aside', x: 214, y: 54, width: 124, height: 168 }
  ],
  poster: [
    { id: 'hero', x: 24, y: 24, width: 180, height: 180 },
    { id: 'caption', x: 230, y: 42, width: 96, height: 54 },
    { id: 'note', x: 222, y: 126, width: 110, height: 96 }
  ],
  'left-heavy': [
    { id: 'hero', x: 18, y: 30, width: 208, height: 210 },
    { id: 'support', x: 26, y: 254, width: 150, height: 42 },
    { id: 'chip', x: 248, y: 258, width: 64, height: 34 }
  ]
};

export async function renderAudit(flags: FlagMap, io: CliIO): Promise<ProofCommandResult> {
  const helpCommand = 'audit';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const mode = getStringFlag(flags, 'mode') ?? 'source';
  if (mode === 'rendered') {
    fail('Rendered audits require the private dkweb runtime. Use source mode in dkcli.', helpCommand);
  }
  if (mode !== 'source') {
    fail(`Unknown audit mode "${mode}". Supported: source.`, helpCommand);
  }
  let css: string | undefined;
  const cssFile = getStringFlag(flags, 'css');
  if (cssFile) {
    css = await readTextFile(io, cssFile);
  } else if (flags.stdin) {
    css = await io.readStdin();
  }
  if (!css) {
    fail('Usage: dk audit --css=<file> or dk audit --stdin', helpCommand);
  }
  if (flags.fix === true) {
    const fixed = applyAuditFixes(css);
    if (flags.write === true) {
      if (!cssFile) {
        fail('Option --write requires --css=<file>.', helpCommand);
      }
      if (!io.writeFile) {
        fail('The CLI file adapter does not support writing files. Provide writeFile.', helpCommand);
      }
      await io.writeFile(path.resolve(io.cwd, cssFile), fixed.css);
    }
    const afterFailures = fixed.afterReport.categories.flatMap((category) =>
      category.issues
        .filter((issue) => issue.severity === 'fail')
        .map((issue) => `${category.label}: ${issue.message}`)
    );
    const afterUnsupported = fixed.afterReport.extracted.colorPairs.length === 0 ? ['contrast'] : [];
    const afterPass = afterFailures.length === 0 && afterUnsupported.length === 0;
    const afterReasons = [
      ...afterFailures,
      ...afterUnsupported.map((proof) => `${proof}: no resolvable text and background pairs in source CSS`)
    ];
    const evidence = { kind: 'source-heuristic', rendered: 'not-collected' };
    const verification = { pass: afterPass, unsupported: afterUnsupported, failures: afterFailures };

    let output: string;
    if (format === 'json') {
      output = formatJson({
        ...fixed.afterReport,
        beforeOverall: fixed.beforeReport.overall,
        fixes: fixed.fixes,
        repairedCss: fixed.css,
        evidence,
        verification
      });
    } else if (format === 'text') {
      const lines = [
        `Contrast auto-fix: ${fixed.fixes.length} fix${fixed.fixes.length === 1 ? '' : 'es'} (${fixed.beforeReport.overall}/100 -> ${fixed.afterReport.overall}/100)`
      ];
      for (const fix of fixed.fixes) {
        const target = fix.tokenName ? `${fix.selector} (${fix.tokenName})` : fix.selector;
        lines.push(
          `  ${target}: ${fix.originalHex} -> ${fix.fixedHex} on ${fix.backgroundHex} (Lc ${fix.originalLc} -> ${fix.fixedLc}, min ${fix.minLc})`
        );
      }
      if (flags.write === true && cssFile) {
        lines.push(`Wrote repaired CSS to ${cssFile}`);
      }
      output = lines.join('\n');
    } else {
      output = fixed.css;
    }

    return { output, pass: afterPass, reasons: afterReasons };
  }

  const report = audit(css);
  const failures = report.categories.flatMap((category) => category.issues
    .filter((issue) => issue.severity === 'fail')
    .map((issue) => `${category.label}: ${issue.message}`));
  const unsupported = report.extracted.colorPairs.length === 0 ? ['contrast'] : [];
  const pass = failures.length === 0 && unsupported.length === 0;
  const reasons = [...failures, ...unsupported.map((proof) => `${proof}: no resolvable text and background pairs in source CSS`)];
  const evidence = { kind: 'source-heuristic', rendered: 'not-collected' };
  const verification = { pass, unsupported, failures };
  return {
    output: format === 'json' ? formatJson({ ...report, evidence, verification }) : [
      `/* source heuristic checks: ${pass ? 'pass' : 'fail'}; rendered evidence not collected */`,
      ...unsupported.map((proof) => `/* unsupported ${proof}: no resolvable text and background pairs */`),
      formatAuditCss(report)
    ].join('\n'),
    pass,
    reasons
  };
}

export async function renderLayout(flags: FlagMap, io: CliIO): Promise<string> {
  const helpCommand = 'layout';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const engine = parseEngineMode(flags, helpCommand);
  const designInput = getStringFlag(flags, 'input');
  if (designInput) {
    const document = parseDesignDocument(await readJsonFile(io, designInput, helpCommand), helpCommand);
    const importanceMode = (getStringFlag(flags, 'importance') ?? 'heuristic') as ImportanceMode;
    const runtimeBaseUrl = resolveRuntimeBaseUrl(flags, io);
    const runtime = runtimeBaseUrl ? { source: 'remote' as const, baseUrl: runtimeBaseUrl } : localRuntime(importanceMode);
    const response = runtimeBaseUrl
      ? await postRuntimeJson<{
          importance: ReturnType<typeof analyzeImportance>;
          layout: ReturnType<typeof solveDesignLayout>;
          composition: ReturnType<typeof scoreDesignComposition>;
        }>(io, runtimeBaseUrl, '/api/dk/layout', { document, mode: importanceMode }, helpCommand)
      : null;
    const importance = response?.importance ?? analyzeImportance(document, 'heuristic');
    const result = response?.layout ?? solveDesignLayout(document, { importanceReport: importance });
    const composition =
      response?.composition ??
      scoreDesignComposition(
        {
          ...document,
          elements: result.elements
        },
        importance
      );
    if (format === 'json') {
      return formatJson({ engine, document, importance, result, composition, runtime });
    }
    return [
      `Layout score: ${composition.total}`,
      `frame ${document.frame.width}x${document.frame.height}  engine ${engine}  importance requested ${importanceMode}, resolved ${importance.mode}`,
      describeRuntime(runtime),
      `overlap ${result.metrics.overlapPenalty}  safe ${result.metrics.safeRegionPenalty}  alignment ${result.metrics.alignment}`,
      ''
    ]
      .concat(
        result.elements.map(
          (item) =>
            `${safePad(item.id, 10)} ${safePad(`${item.x},${item.y}`, 14)} ${safePad(`${item.width}x${item.height}`, 12)} importance ${item.importance}`
        )
      )
      .join('\n');
  }
  const scenario = getStringFlag(flags, 'scenario') ?? 'dashboard';
  const itemsFlag = getStringFlag(flags, 'items');
  const presetItems = Object.hasOwn(LAYOUT_SCENARIOS, scenario) ? LAYOUT_SCENARIOS[scenario] : undefined;
  const items = itemsFlag
    ? parseLayoutItems(await readJsonFile(io, itemsFlag, helpCommand), helpCommand)
    : flags.stdin
      ? parseLayoutItems(JSON.parse(await io.readStdin()), helpCommand)
      : presetItems;

  if (!items) {
    fail(`Unknown layout scenario "${scenario}".`, helpCommand);
  }

  const options = {
    container: getNumberFlag(flags, 'container', 860, helpCommand),
    gap: getNumberFlag(flags, 'gap', 24, helpCommand),
    padding: getNumberFlag(flags, 'padding', 28, helpCommand),
    align: (getStringFlag(flags, 'align') ?? 'start') as 'start' | 'center' | 'end'
  };
  const result = solveStackLayout(items, options);
  if (format === 'json') {
    return formatJson({ scenario, options, items, result });
  }

  const lines = [
    `Layout: ${itemsFlag || flags.stdin ? 'custom' : scenario}`,
    `container ${options.container} px  gap ${options.gap} px  padding ${options.padding} px  align ${options.align}`,
    `used ${result.metrics.used} px  free ${result.metrics.free} px  overflow ${result.metrics.overflow} px  compression ${result.metrics.compression}`,
    ''
  ];
  for (const item of result.items) {
    lines.push(
      `${safePad(item.id, 10)} size ${safePad(`${item.size} px`, 9)} range ${safePad(`${item.min}/${item.preferred}/${item.max ?? 'inf'}`, 18)} position ${safePad(`${item.start} px to ${item.end} px`, 20)} delta ${item.delta >= 0 ? '+' : ''}${item.delta} px`
    );
  }
  return lines.join('\n');
}

export async function renderCompose(flags: FlagMap, io: CliIO): Promise<string> {
  const helpCommand = 'compose';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const designInput = getStringFlag(flags, 'input');
  if (designInput) {
    const document = parseDesignDocument(await readJsonFile(io, designInput, helpCommand), helpCommand);
    const importanceMode = (getStringFlag(flags, 'importance') ?? 'heuristic') as ImportanceMode;
    const runtimeBaseUrl = resolveRuntimeBaseUrl(flags, io);
    const runtime = runtimeBaseUrl ? { source: 'remote' as const, baseUrl: runtimeBaseUrl } : localRuntime(importanceMode);
    const response = runtimeBaseUrl
      ? await postRuntimeJson<{
          importance: ReturnType<typeof analyzeImportance>;
          composition: ReturnType<typeof scoreDesignComposition>;
        }>(io, runtimeBaseUrl, '/api/dk/compose', { document, mode: importanceMode }, helpCommand)
      : null;
    const importance = response?.importance ?? analyzeImportance(document, 'heuristic');
    const result = response?.composition ?? scoreDesignComposition(document, importance);
    if (format === 'json') {
      return formatJson({ document, importance, result, runtime });
    }
    return [
      `Composition score: ${result.total}`,
      `importance requested ${importanceMode}, resolved ${importance.mode}`,
      describeRuntime(runtime),
      `weighted balance ${result.metrics.weightedBalance}  hierarchy ${result.metrics.hierarchy}  saliency ${result.metrics.saliencyRespect}`,
      ''
    ]
      .concat(
        Object.entries(result.metrics).map(
          ([name, value]) => `${safePad(name, 16)} ${typeof value === 'number' ? Math.round(value * 100) / 100 : value}`
        )
      )
      .join('\n');
  }
  const frame = parseDimension(getStringFlag(flags, 'frame') ?? '360x320', helpCommand);
  const rectsFlag = getStringFlag(flags, 'rects');
  const variant = getStringFlag(flags, 'variant') ?? 'balanced';
  const presetRects = Object.hasOwn(COMPOSE_VARIANTS, variant) ? COMPOSE_VARIANTS[variant] : undefined;
  const rects = rectsFlag
    ? parseRects(await readJsonFile(io, rectsFlag, helpCommand), helpCommand)
    : flags.stdin
      ? parseRects(JSON.parse(await io.readStdin()), helpCommand)
      : presetRects;

  if (!rects) {
    fail(`Unknown composition variant "${variant}".`, helpCommand);
  }

  const result = scoreComposition(rects, frame);
  if (format === 'json') {
    return formatJson({ frame, rects, result });
  }

  const lines = [
    `Composition score: ${result.total}`,
    `frame ${frame.width}x${frame.height}`,
    ''
  ];
  for (const [name, value] of Object.entries(result.metrics)) {
    lines.push(`${safePad(name, 10)} ${Math.round(value * 100)}/100`);
  }
  return lines.join('\n');
}


export async function renderSaliency(flags: FlagMap, io: CliIO): Promise<string> {
  const helpCommand = 'saliency';
  const format = resolveFormat(flags, 'text', ['text', 'json'], helpCommand);
  const inputPath = getStringFlag(flags, 'input');
  const document = inputPath
    ? parseDesignDocument(await readJsonFile(io, inputPath, helpCommand), helpCommand)
    : flags.stdin
      ? parseDesignDocument(JSON.parse(await io.readStdin()), helpCommand)
      : fail('Usage: dk saliency --input=<file> or --stdin', helpCommand);
  const mode = (getStringFlag(flags, 'importance') ?? 'heuristic') as ImportanceMode;
  const runtimeBaseUrl = resolveRuntimeBaseUrl(flags, io);
  const runtime = runtimeBaseUrl ? { source: 'remote' as const, baseUrl: runtimeBaseUrl } : localRuntime(mode);
  const report = runtimeBaseUrl
    ? await postRuntimeJson<ReturnType<typeof analyzeImportance>>(
        io,
        runtimeBaseUrl,
        '/api/dk/saliency',
        { document, mode },
        helpCommand
      )
    : analyzeImportance(document, 'heuristic');
  if (format === 'json') {
    return formatJson({ document, report, runtime });
  }
  return [
    `Importance: requested ${mode}, resolved ${report.mode}`,
    describeRuntime(runtime),
    ...report.elements.map(
      (item) =>
        `${safePad(item.id, 12)} score ${safePad(String(item.score), 8)} normalized ${safePad(String(item.normalized), 8)} ${item.reasons.join(', ')}`
    )
  ].join('\n');
}


export async function renderFuture(flags: FlagMap, positional: string[], io: CliIO): Promise<string> {
  const helpCommand = 'future';
  const format = resolveFormat(flags, 'css', ['css', 'json', 'text'], helpCommand);
  const doAudit = flags.audit === true;
  const doRefine = flags.refine === true;
  const iterations = getIntegerFlag(flags, 'iterations', 3, helpCommand);
  const queryFlag = getStringFlag(flags, 'query') ?? (positional.length > 0 ? positional.join(' ') : '');
  const file = getStringFlag(flags, 'items');

  let itemsJson: string;
  if (file) {
    itemsJson = await readTextFile(io, file);
  } else if (flags.stdin) {
    itemsJson = await io.readStdin();
  } else {
    fail('Use --items=path.json or pipe JSON with --stdin.', helpCommand);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(itemsJson) as unknown;
  } catch {
    fail('The items input contains invalid JSON.', helpCommand);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    fail('Items must be a non-empty JSON array.', helpCommand);
  }
  const items = parsed as FutureTopologyItem[];

  const query = queryFlag || 'Arrange these content items into a coherent layout.';
  const runtimeUrl = getStringFlag(flags, 'runtime-url') ?? io.getEnv?.('DK_RUNTIME_URL') ?? process.env.DK_RUNTIME_URL;

  type Pass = { iteration: number; report: FutureTopologyReport; layoutCss: string; auditScore: number | null; diagnosis: FutureDiagnosis };
  const passes: Pass[] = [];

  // If --refine with a runtime URL, delegate the full loop to the server
  if (doRefine && runtimeUrl) {
    const result = await postRuntimeJson<{
      passes: Array<{
        iteration: number;
        report: FutureTopologyReport;
        layoutCss: string;
        auditReport?: {
          overall: number;
        };
        diagnosis: FutureDiagnosis;
        items: FutureTopologyItem[];
      }>;
      finalItems: FutureTopologyItem[];
      converged: boolean;
    }>(io, runtimeUrl, '/api/dk/future/refine', { items, query, iterations }, helpCommand);

    for (const pass of result.passes) {
      passes.push({
        iteration: pass.iteration,
        report: pass.report,
        layoutCss: pass.layoutCss,
        auditScore: pass.auditReport?.overall ?? (doAudit ? audit(pass.layoutCss).overall : null),
        diagnosis: pass.diagnosis
      });
    }
  } else {
    // Local: heuristic topology + heuristic refinement
    let currentItems = items;
    let report = analyzeEmbeddingTopologyHeuristic(currentItems, query);
    let layoutCss = generateLayoutCss(report);
    const auditResult = doAudit ? audit(layoutCss) : null;
    let diagnosis = diagnoseFutureTopology(report, auditResult ?? undefined);
    passes.push({ iteration: 1, report, layoutCss, auditScore: auditResult?.overall ?? null, diagnosis });

    if (doRefine) {
      for (let i = 2; i <= iterations; i += 1) {
        if (diagnosis.stable) break;
        currentItems = refineFutureItems(currentItems, diagnosis.refinements);
        report = analyzeEmbeddingTopologyHeuristic(currentItems, query);
        layoutCss = generateLayoutCss(report);
        const iterAudit = doAudit ? audit(layoutCss) : null;
        diagnosis = diagnoseFutureTopology(report, iterAudit ?? undefined);
        passes.push({
          iteration: i,
          report,
          layoutCss,
          auditScore: iterAudit?.overall ?? null,
          diagnosis
        });
      }
    }
  }

  const latest = passes[passes.length - 1];

  if (format === 'json') {
    return formatJson(passes.map(p => ({
      iteration: p.iteration,
      verdict: p.report.evaluation.verdict,
      metrics: p.report.metrics,
      clusters: p.report.clusters.length,
      anchor: p.report.recommendation.anchorId,
      bridge: p.report.recommendation.bridgeId,
      slotPlan: p.report.recommendation.slotPlan,
      readingOrder: p.report.recommendation.readingOrder,
      auditScore: p.auditScore,
      stable: p.diagnosis.stable,
      notes: p.diagnosis.notes,
      layoutCss: p.layoutCss
    })));
  }

  if (format === 'text') {
    const lines: string[] = [];
    for (const pass of passes) {
      const r = pass.report;
      if (passes.length > 1) lines.push(`Pass ${pass.iteration}`);
      lines.push(`Topology: ${r.evaluation.verdict} (${r.clusters.length} clusters)`);
      lines.push(`  separation: ${r.metrics.clusterSeparation}  adjacency: ${r.metrics.adjacencyConfidence}  query-align: ${r.metrics.queryAlignment}`);
      lines.push(`  anchor: ${r.recommendation.anchorId}  bridge: ${r.recommendation.bridgeId}`);
      lines.push(`  reading order: ${r.recommendation.readingOrder.join(' → ')}`);
      for (const slot of r.recommendation.slotPlan) {
        lines.push(`  ${slot.slot}: ${slot.itemIds.join(', ')}`);
      }
      if (pass.auditScore !== null) {
        lines.push(`  audit score: ${pass.auditScore}/100`);
      }
      if (pass.diagnosis.notes.length > 0) {
        lines.push('');
        for (const note of pass.diagnosis.notes) {
          lines.push(`  ${note}`);
        }
      }
      if (pass.diagnosis.stable) {
        lines.push('');
        lines.push('  Topology is stable.');
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  return latest.layoutCss;
}

