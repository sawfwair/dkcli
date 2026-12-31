import { fail, formatJson, getStringFlag, type FlagMap, type ProofCommandResult } from './shared.ts';

export type RenderedFinding = {
  kind: 'http' | 'console' | 'overflow' | 'dark-slab' | 'contrast' | 'target-size' | 'focus';
  severity: 'fail' | 'warn';
  selector?: string;
  message: string;
};

export type RenderedPageCheck = {
  route: string;
  mode: 'light' | 'dark';
  viewport: { width: number; height: number };
  forcedColors: boolean;
  reducedMotion: boolean;
  zoom: number;
  status: number;
  overflowPx: number;
  findings: RenderedFinding[];
  pass: boolean;
};

export type RenderedCheckReport = {
  mode: 'rendered-check';
  evidence: {
    kind: 'rendered';
    browser: string;
    sandboxed: true;
  };
  baseUrl: string;
  summary: {
    totalChecks: number;
    passedChecks: number;
    failedChecks: number;
    errorCount: number;
    warningCount: number;
    pass: boolean;
  };
  checks: RenderedPageCheck[];
};

export type RenderedCheckOptions = {
  baseUrl: string;
  routes: string[];
  modes: Array<'light' | 'dark'>;
  viewports: Array<{ width: number; height: number }>;
  forcedColors: boolean;
  reducedMotion: boolean;
  zoom: number;
};

function escapeGithub(message: string): string {
  return message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function parseViewportList(raw: string | undefined): Array<{ width: number; height: number }> {
  if (!raw) {
    return [
      { width: 375, height: 812 },
      { width: 1440, height: 960 }
    ];
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const m = item.match(/^(\d+)x(\d+)$/i);
      if (!m) {
        fail(`Invalid viewport "${item}". Use WIDTHxHEIGHT (e.g. 375x812,1440x960).`, 'check');
      }
      const width = Number(m[1]);
      const height = Number(m[2]);
      if (width < 240 || width > 3840 || height < 240 || height > 3840) {
        fail(`Viewport "${item}" is out of range (240..3840).`, 'check');
      }
      return { width, height };
    });
}

export function summarizeRenderedChecks(
  baseUrl: string,
  browserVersion: string,
  checks: RenderedPageCheck[]
): RenderedCheckReport {
  const passedChecks = checks.filter((check) => check.pass).length;
  const failedChecks = checks.length - passedChecks;
  const errorCount = checks.reduce(
    (sum, check) => sum + check.findings.filter((finding) => finding.severity === 'fail').length,
    0
  );
  const warningCount = checks.reduce(
    (sum, check) => sum + check.findings.filter((finding) => finding.severity === 'warn').length,
    0
  );
  return {
    mode: 'rendered-check',
    evidence: {
      kind: 'rendered',
      browser: browserVersion,
      sandboxed: true
    },
    baseUrl,
    summary: {
      totalChecks: checks.length,
      passedChecks,
      failedChecks,
      errorCount,
      warningCount,
      pass: failedChecks === 0
    },
    checks
  };
}

export function formatRenderedCheckReport(
  report: RenderedCheckReport,
  format: 'text' | 'json' | 'markdown' | 'github'
): string {
  if (format === 'json') {
    return formatJson(report);
  }
  if (format === 'github') {
    const lines: string[] = [];
    for (const check of report.checks) {
      for (const finding of check.findings) {
        const level = finding.severity === 'fail' ? 'error' : 'warning';
        lines.push(
          `::${level} title=DesignKit Rendered (${escapeGithub(`${check.route} ${check.mode} ${check.viewport.width}x${check.viewport.height}`)})::${escapeGithub(finding.message)}`
        );
      }
    }
    lines.push(
      `::notice title=DesignKit Rendered Check ${report.summary.pass ? 'Passed' : 'Failed'}::${escapeGithub(
        `${report.summary.passedChecks}/${report.summary.totalChecks} renders passed (${report.summary.errorCount} errors, ${report.summary.warningCount} warnings) on ${report.evidence.browser}`
      )}`
    );
    return lines.join('\n');
  }
  if (format === 'markdown') {
    const lines = [
      `## DesignKit Rendered Check ${report.summary.pass ? 'PASSED' : 'FAILED'}`,
      '',
      `- **Target:** \`${report.baseUrl}\``,
      `- **Browser:** ${report.evidence.browser} (sandboxed)`,
      `- **Renders:** ${report.summary.passedChecks}/${report.summary.totalChecks} passed (${report.summary.errorCount} errors, ${report.summary.warningCount} warnings)`,
      '',
      '| Route | Mode | Viewport | Status | Overflow | Findings |',
      '| --- | --- | --- | --- | --- | --- |'
    ];
    for (const check of report.checks) {
      const fails = check.findings.filter((f) => f.severity === 'fail').length;
      const warns = check.findings.filter((f) => f.severity === 'warn').length;
      lines.push(
        `| \`${check.route}\` | ${check.mode} | ${check.viewport.width}×${check.viewport.height} | ${check.pass ? 'PASS' : 'FAIL'} | ${check.overflowPx}px | ${fails} err, ${warns} warn |`
      );
    }
    const failing = report.checks.filter((check) => check.findings.length > 0);
    if (failing.length > 0) {
      lines.push('', '### Findings');
      for (const check of failing) {
        for (const finding of check.findings) {
          lines.push(
            `- **[${finding.severity.toUpperCase()}]** \`${check.route}\` (${check.mode}, ${check.viewport.width}px) \`${finding.kind}\`: ${finding.message}`
          );
        }
      }
    }
    return lines.join('\n');
  }

  const lines = [
    `Rendered Check: ${report.baseUrl}`,
    `Browser: ${report.evidence.browser} (chromiumSandbox: true)`,
    `Summary: ${report.summary.passedChecks}/${report.summary.totalChecks} passed (${report.summary.errorCount} errors, ${report.summary.warningCount} warnings)`
  ];
  for (const check of report.checks) {
    lines.push(
      `  ${check.pass ? 'PASS' : 'FAIL'} [${check.mode.padEnd(5)}] ${check.route} (${check.viewport.width}x${check.viewport.height}, overflow=${check.overflowPx}px)`
    );
    for (const finding of check.findings) {
      lines.push(`    - [${finding.severity}] (${finding.kind}) ${finding.message}`);
    }
  }
  lines.push(`Overall: ${report.summary.pass ? 'PASS' : 'FAIL'}`);
  return lines.join('\n');
}

type PlaywrightLike = {
  chromium: {
    launch: (options: { channel: string; chromiumSandbox: boolean; headless: boolean }) => Promise<{
      version: () => string;
      newContext: (options: {
        viewport: { width: number; height: number };
        colorScheme: 'light' | 'dark';
        forcedColors?: 'active' | 'none';
        reducedMotion?: 'reduce' | 'no-preference';
      }) => Promise<{
        addInitScript: (fn: (mode: string) => void, arg: string) => Promise<void>;
        newPage: () => Promise<{
          on: (event: string, listener: (...args: unknown[]) => void) => void;
          off: (event: string, listener: (...args: unknown[]) => void) => void;
          goto: (url: string, options: { waitUntil: string; timeout: number }) => Promise<{ status: () => number } | null>;
          waitForTimeout: (ms: number) => Promise<void>;
          evaluate: <T, A>(fn: (arg: A) => T, arg: A) => Promise<T>;
        }>;
        close: () => Promise<void>;
      }>;
      close: () => Promise<void>;
    }>;
  };
};

async function loadPlaywright(): Promise<PlaywrightLike> {
  const candidates = ['playwright', '@playwright/test'];
  for (const specifier of candidates) {
    try {
      const mod: unknown = await import(specifier);
      if (
        typeof mod === 'object' &&
        mod !== null &&
        'chromium' in mod &&
        typeof (mod as PlaywrightLike).chromium.launch === 'function'
      ) {
        return mod as PlaywrightLike;
      }
    } catch {
      // try next
    }
  }
  fail(
    'Rendered browser check requires Playwright ("playwright" or "@playwright/test") and an installed Google Chrome. Install with: npm i -D playwright',
    'check'
  );
}

/** Runs sandboxed Chrome rendered audit checks across routes, light/dark modes, viewports, forced-colors, and zoom. */
export async function runRenderedBrowserCheck(options: RenderedCheckOptions): Promise<RenderedCheckReport> {
  const pw = await loadPlaywright();
  const browser = await pw.chromium.launch({
    channel: 'chrome',
    chromiumSandbox: true,
    headless: true
  });
  const browserVersion = `Chrome ${browser.version()}`;
  const checks: RenderedPageCheck[] = [];

  try {
    for (const mode of options.modes) {
      for (const viewport of options.viewports) {
        const context = await browser.newContext({
          viewport,
          colorScheme: mode,
          forcedColors: options.forcedColors ? 'active' : 'none',
          reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference'
        });

        await context.addInitScript((targetMode: string) => {
          const apply = (): void => {
            document.documentElement.dataset.theme = targetMode;
            document.documentElement.dataset.dkMode = targetMode;
          };
          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', apply, { once: true });
          } else {
            apply();
          }
        }, mode);

        const page = await context.newPage();

        for (const route of options.routes) {
          const findings: RenderedFinding[] = [];
          const onConsole = (msg: unknown): void => {
            const m = msg as { type?: () => string; text?: () => string };
            if (m.type?.() === 'error') {
              findings.push({
                kind: 'console',
                severity: 'fail',
                message: `console.error: ${m.text?.() ?? 'unknown error'}`
              });
            }
          };
          const onPageError = (err: unknown): void => {
            const message = err instanceof Error ? err.message : String(err);
            findings.push({ kind: 'console', severity: 'fail', message: `pageerror: ${message}` });
          };
          page.on('console', onConsole);
          page.on('pageerror', onPageError);

          const targetUrl = new URL(route, options.baseUrl).toString();
          let status = 0;
          try {
            const resp = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 25_000 });
            status = resp?.status() ?? 0;
            if (status >= 400 || status === 0) {
              findings.push({ kind: 'http', severity: 'fail', message: `HTTP status ${status} at ${route}` });
            }
            if (options.zoom !== 100) {
              await page.evaluate((zoomPct: number) => {
                document.documentElement.style.zoom = `${zoomPct}%`;
              }, options.zoom);
            }
            await page.waitForTimeout(150);
          } catch (error) {
            findings.push({
              kind: 'http',
              severity: 'fail',
              message: `Navigation failed: ${error instanceof Error ? error.message : String(error)}`
            });
          }

          const domEval = await page.evaluate(
            (evalOpts: { mode: 'light' | 'dark'; isMobile: boolean }) => {
              const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
              const domFindings: RenderedFinding[] = [];
              if (overflowPx > 2) {
                domFindings.push({
                  kind: 'overflow',
                  severity: 'fail',
                  message: `Horizontal overflow of +${overflowPx}px (scrollWidth=${document.documentElement.scrollWidth}, innerWidth=${window.innerWidth})`
                });
              }

              function parseRgb(str: string): { r: number; g: number; b: number; a: number } | null {
                const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
                if (!m) return null;
                return {
                  r: Number(m[1]),
                  g: Number(m[2]),
                  b: Number(m[3]),
                  a: m[4] ? Number(m[4]) : 1
                };
              }

              function relLum(c: { r: number; g: number; b: number }): number {
                const lin = (v: number): number => {
                  const s = v / 255;
                  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
                };
                return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
              }

              const root = document.querySelector('main') || document.body;
              let slabCount = 0;
              let smallTargetFails = 0;
              let smallTargetWarns = 0;

              for (const el of Array.from(root.querySelectorAll('*'))) {
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.1) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width < 1 || rect.height < 1) continue;
                const tag = el.tagName.toLowerCase();

                if (evalOpts.mode === 'dark' && rect.width >= 180 && rect.height >= 36 && tag !== 'iframe' && tag !== 'canvas' && tag !== 'svg') {
                  const bg = parseRgb(style.backgroundColor);
                  if (bg && bg.a >= 0.5 && relLum(bg) > 0.74 && slabCount < 5) {
                    const cls = el.getAttribute('class') ?? '';
                    if (!/swatch|specimen|preview-bg|palette|contrast/i.test(cls)) {
                      slabCount += 1;
                      domFindings.push({
                        kind: 'dark-slab',
                        severity: 'fail',
                        selector: tag,
                        message: `Bright light-mode slab <${tag}> (${Math.round(rect.width)}x${Math.round(rect.height)}, bg=${style.backgroundColor}) inside dark mode`
                      });
                    }
                  }
                }

                if ((tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select') && style.pointerEvents !== 'none') {
                  // WCAG 2.2 SC 2.5.8 exempts inline text links, visually hidden sr-only inputs, and UA range sliders.
                  const isInlineLink = tag === 'a' && style.display === 'inline';
                  const isSrOnly = rect.width <= 2 || rect.height <= 2;
                  const isRange = tag === 'input' && el.getAttribute('type') === 'range';
                  if (!isInlineLink && !isSrOnly && !isRange) {
                    const minDim = Math.min(rect.width, rect.height);
                    if (minDim < 24 && smallTargetFails < 5) {
                      smallTargetFails += 1;
                      domFindings.push({
                        kind: 'target-size',
                        severity: 'fail',
                        selector: tag,
                        message: `Interactive <${tag}> is ${Math.round(rect.width)}x${Math.round(rect.height)}px (< 24px WCAG 2.2 minimum)`
                      });
                    } else if (evalOpts.isMobile && minDim < 44 && smallTargetWarns < 5) {
                      smallTargetWarns += 1;
                      domFindings.push({
                        kind: 'target-size',
                        severity: 'warn',
                        selector: tag,
                        message: `Mobile interactive <${tag}> is ${Math.round(rect.width)}x${Math.round(rect.height)}px (< 44px touch target)`
                      });
                    }
                  }
                }
              }

              return { overflowPx, domFindings };
            },
            { mode, isMobile: viewport.width <= 480 }
          );

          page.off('console', onConsole);
          page.off('pageerror', onPageError);
          findings.push(...domEval.domFindings);
          checks.push({
            route,
            mode,
            viewport,
            forcedColors: options.forcedColors,
            reducedMotion: options.reducedMotion,
            zoom: options.zoom,
            status,
            overflowPx: domEval.overflowPx,
            findings,
            pass: findings.every((finding) => finding.severity !== 'fail')
          });
        }

        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  return summarizeRenderedChecks(options.baseUrl, browserVersion, checks);
}

/** CLI entry point for `dk check --rendered --url <url>`. */
export async function renderRenderedCheckCommand(
  flags: FlagMap,
  format: 'text' | 'json' | 'markdown' | 'github'
): Promise<ProofCommandResult> {
  const baseUrl = getStringFlag(flags, 'url');
  if (!baseUrl) {
    fail('Set --url=<http://localhost:PORT> when using --rendered.', 'check');
  }
  try {
    const parsed = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('protocol');
    }
  } catch {
    fail(`Invalid --url "${baseUrl}". Use an http:// or https:// URL.`, 'check');
  }

  const routes = (getStringFlag(flags, 'routes') ?? '/')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
  const modesRaw = (getStringFlag(flags, 'modes') ?? 'light,dark')
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter(Boolean);
  const modes: Array<'light' | 'dark'> = modesRaw.map((m) => {
    if (m !== 'light' && m !== 'dark') {
      fail(`Invalid mode "${m}" in --modes. Use light and/or dark.`, 'check');
    }
    return m;
  });
  const viewports = parseViewportList(getStringFlag(flags, 'viewports'));
  const forcedColors = flags['forced-colors'] === true;
  const reducedMotion = flags['reduced-motion'] === true;
  const zoomRaw = getStringFlag(flags, 'zoom');
  const zoom = zoomRaw ? Number(zoomRaw) : 100;
  if (!Number.isFinite(zoom) || zoom < 50 || zoom > 400) {
    fail('Option --zoom must be a number between 50 and 400.', 'check');
  }

  const report = await runRenderedBrowserCheck({
    baseUrl,
    routes,
    modes,
    viewports,
    forcedColors,
    reducedMotion,
    zoom
  });

  const reasons = report.checks.flatMap((check) =>
    check.findings
      .filter((finding) => finding.severity === 'fail')
      .map((finding) => `${check.route} (${check.mode}, ${check.viewport.width}px): ${finding.message}`)
  );

  return {
    output: formatRenderedCheckReport(report, format),
    pass: report.summary.pass,
    reasons
  };
}
