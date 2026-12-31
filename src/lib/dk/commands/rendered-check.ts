import { fail, formatJson, getStringFlag, type FlagMap, type ProofCommandResult } from './shared.ts';

export type RenderedFinding = {
  kind: 'http' | 'console' | 'overflow' | 'dark-slab' | 'contrast' | 'target-size' | 'focus' | 'clip' | 'color-scheme';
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
  discoveredRoutes?: string[];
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
  crawl?: boolean;
  maxPages?: number;
  interact?: boolean;
  checkFocus?: boolean;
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

/** Deduplicates and caps discovered routes, prioritizing top-level routes and sampling dynamic prefix siblings. */
export function selectCrawledRoutes(seedRoutes: string[], discovered: string[], maxPages: number): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  const push = (raw: string): void => {
    const clean = raw.split('#')[0].split('?')[0].replace(/\/+$/, '') || '/';
    if (!clean.startsWith('/')) return;
    if (/\.(?:png|jpe?g|gif|svg|webp|ico|css|js|mjs|json|xml|pdf|zip|woff2?)$/i.test(clean)) return;
    if (/^\/(?:api|_app|auth|sign-in)\b/i.test(clean)) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    normalized.push(clean);
  };

  for (const r of seedRoutes) push(r);
  for (const r of discovered) push(r);

  if (normalized.length <= maxPages) return normalized;

  // Keep all seed routes + top-level routes first, then sample dynamic children (/components/*, /foundations/*)
  const selected: string[] = [];
  const selectedSet = new Set<string>();
  const add = (route: string): void => {
    if (selected.length >= maxPages || selectedSet.has(route)) return;
    selectedSet.add(route);
    selected.push(route);
  };

  for (const r of seedRoutes) {
    const clean = r.split('#')[0].split('?')[0].replace(/\/+$/, '') || '/';
    if (seen.has(clean)) add(clean);
  }
  const topLevel = normalized.filter((r) => r.split('/').filter(Boolean).length <= 1);
  for (const r of topLevel) add(r);

  // Sample up to 3 routes per shared parent prefix (/components/*, /foundations/*, etc.)
  const prefixCounts = new Map<string, number>();
  const nested = normalized.filter((r) => r.split('/').filter(Boolean).length > 1);
  for (const r of nested) {
    if (selected.length >= maxPages) break;
    const prefix = '/' + r.split('/').filter(Boolean)[0];
    const count = prefixCounts.get(prefix) ?? 0;
    if (count < 3) {
      prefixCounts.set(prefix, count + 1);
      add(r);
    }
  }
  for (const r of nested) {
    if (selected.length >= maxPages) break;
    add(r);
  }
  return selected;
}

export function summarizeRenderedChecks(
  baseUrl: string,
  browserVersion: string,
  checks: RenderedPageCheck[],
  discoveredRoutes?: string[]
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
    ...(discoveredRoutes ? { discoveredRoutes } : {}),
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
    ...(report.discoveredRoutes ? [`Crawled Routes (${report.discoveredRoutes.length}): ${report.discoveredRoutes.join(', ')}`] : []),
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

type PlaywrightPageLike = {
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  off: (event: string, listener: (...args: unknown[]) => void) => void;
  goto: (url: string, options: { waitUntil: string; timeout: number }) => Promise<{ status: () => number } | null>;
  waitForTimeout: (ms: number) => Promise<void>;
  evaluate: <T, A>(fn: (arg: A) => T, arg: A) => Promise<T>;
  keyboard: { press: (key: string) => Promise<void> };
};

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
        newPage: () => Promise<PlaywrightPageLike>;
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

/** Browser-side DOM audit: overflow, real composited APCA contrast, dark-mode slabs, target sizes, clipping, and color-scheme parity. */
async function evaluateRenderedDom(
  page: PlaywrightPageLike,
  evalOptions: { mode: 'light' | 'dark'; isMobile: boolean; stateLabel?: string }
): Promise<{ overflowPx: number; domFindings: RenderedFinding[] }> {
  return page.evaluate(
    (evalOpts: { mode: 'light' | 'dark'; isMobile: boolean; stateLabel?: string }) => {
      const prefix = evalOpts.stateLabel ? `[${evalOpts.stateLabel}] ` : '';
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const domFindings: RenderedFinding[] = [];
      if (overflowPx > 2) {
        domFindings.push({
          kind: 'overflow',
          severity: 'fail',
          message: `${prefix}Horizontal overflow of +${overflowPx}px (scrollWidth=${document.documentElement.scrollWidth}, innerWidth=${window.innerWidth})`
        });
      }

      if (evalOpts.mode === 'dark' && !evalOpts.stateLabel) {
        const scheme = (getComputedStyle(document.documentElement).colorScheme || '').toLowerCase();
        if (!scheme.includes('dark')) {
          domFindings.push({
            kind: 'color-scheme',
            severity: 'warn',
            selector: 'html',
            message: `Dark mode active without "color-scheme: dark" on <html> (computed="${scheme || 'normal'}"); native <select> menus and scrollbars may render in light mode`
          });
        }
      }

      // Offscreen 1x1 canvas normalizes oklch(), color(display-p3 ...), color-mix(), etc. to sRGB bytes
      const probeCanvas = document.createElement('canvas');
      probeCanvas.width = 1;
      probeCanvas.height = 1;
      const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
      const colorCache = new Map<string, { r: number; g: number; b: number; a: number } | null>();

      function parseCssColorRgba(str: string): { r: number; g: number; b: number; a: number } | null {
        const key = str.trim();
        if (!key || key === 'transparent' || key === 'none') return { r: 0, g: 0, b: 0, a: 0 };
        if (colorCache.has(key)) return colorCache.get(key) ?? null;

        const rgbMatch = key.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i
        );
        if (rgbMatch) {
          const alphaStr: string | undefined = rgbMatch[4];
          const alphaRaw = alphaStr ? Number(alphaStr) : 1;
          const a = rgbMatch[5] === '%' ? alphaRaw / 100 : alphaRaw;
          const parsed = { r: Number(rgbMatch[1]), g: Number(rgbMatch[2]), b: Number(rgbMatch[3]), a };
          colorCache.set(key, parsed);
          return parsed;
        }

        if (probeCtx) {
          try {
            probeCtx.clearRect(0, 0, 1, 1);
            probeCtx.fillStyle = 'rgba(0, 0, 0, 0)';
            probeCtx.fillStyle = key;
            probeCtx.fillRect(0, 0, 1, 1);
            const data = probeCtx.getImageData(0, 0, 1, 1).data;
            const parsed = { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
            colorCache.set(key, parsed);
            return parsed;
          } catch {
            colorCache.set(key, null);
            return null;
          }
        }
        colorCache.set(key, null);
        return null;
      }

      function composite(
        top: { r: number; g: number; b: number; a: number },
        bottom: { r: number; g: number; b: number }
      ): { r: number; g: number; b: number } {
        const a = Math.max(0, Math.min(1, top.a));
        return {
          r: top.r * a + bottom.r * (1 - a),
          g: top.g * a + bottom.g * (1 - a),
          b: top.b * a + bottom.b * (1 - a)
        };
      }

      function relLum(c: { r: number; g: number; b: number }): number {
        const lin = (v: number): number => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
      }

      // APCA 0.0.98G-4g perceptual lightness contrast
      function apcaLc(
        fg: { r: number; g: number; b: number },
        bg: { r: number; g: number; b: number }
      ): number {
        const linY = (c: { r: number; g: number; b: number }): number => {
          const r = Math.pow(Math.max(0, Math.min(255, c.r)) / 255, 2.4);
          const g = Math.pow(Math.max(0, Math.min(255, c.g)) / 255, 2.4);
          const b = Math.pow(Math.max(0, Math.min(255, c.b)) / 255, 2.4);
          let y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
          if (y < 0.022) y += Math.pow(0.022 - y, 1.414);
          return y;
        };
        const yTxt = linY(fg);
        const yBg = linY(bg);
        if (Math.abs(yBg - yTxt) < 0.0005) return 0;
        if (yBg > yTxt) {
          const sapc = (Math.pow(yBg, 0.56) - Math.pow(yTxt, 0.57)) * 1.14;
          return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
        }
        const sapc = (Math.pow(yBg, 0.65) - Math.pow(yTxt, 0.62)) * 1.14;
        return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
      }

      function extractGradientFallback(bgImage: string): { r: number; g: number; b: number; a: number } | null {
        if (!bgImage || bgImage === 'none' || /url\(/i.test(bgImage)) return null;
        // Prefer linear-gradient stops over decorative radial-gradient glows
        const linearMatch = bgImage.match(/linear-gradient\(([^)]*(?:\([^)]*\)[^)]*)*)\)/i);
        const source = linearMatch ? linearMatch[1] : bgImage;
        if (!linearMatch && /radial-gradient/i.test(bgImage)) return null;
        const colorTokens = source.match(/(?:rgba?|oklch|oklab|color|hsl)\([^)]*\)/gi);
        if (!colorTokens || colorTokens.length === 0) return null;
        const opaqueStops: Array<{ r: number; g: number; b: number; a: number }> = [];
        for (const token of colorTokens) {
          const parsed = parseCssColorRgba(token);
          if (parsed && parsed.a >= 0.6) opaqueStops.push(parsed);
        }
        if (opaqueStops.length === 0) return null;
        const sum = opaqueStops.reduce(
          (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b, a: acc.a + c.a }),
          { r: 0, g: 0, b: 0, a: 0 }
        );
        return {
          r: sum.r / opaqueStops.length,
          g: sum.g / opaqueStops.length,
          b: sum.b / opaqueStops.length,
          a: Math.min(1, sum.a / opaqueStops.length)
        };
      }

      function resolveEffectiveBg(el: Element): { bg: { r: number; g: number; b: number }; hasPhotoBg: boolean } {
        const layers: Array<{ r: number; g: number; b: number; a: number }> = [];
        let hasPhotoBg = false;
        let cur: Element | null = el;
        while (cur) {
          const st = getComputedStyle(cur);
          if (st.backgroundImage && /url\(/i.test(st.backgroundImage)) {
            hasPhotoBg = true;
          }
          const bg = parseCssColorRgba(st.backgroundColor);
          const op = Number.isFinite(Number(st.opacity)) ? Number(st.opacity) : 1;
          if (bg && bg.a > 0) {
            layers.push({ r: bg.r, g: bg.g, b: bg.b, a: bg.a * op });
            if (bg.a * op >= 0.99) break;
          }
          if (!bg || bg.a < 0.9) {
            const grad = extractGradientFallback(st.backgroundImage);
            if (grad && grad.a > 0) {
              layers.push({ r: grad.r, g: grad.g, b: grad.b, a: grad.a * op });
              if (grad.a * op >= 0.99) break;
            }
          }
          cur = cur.parentElement;
        }
        let acc = evalOpts.mode === 'dark' ? { r: 11, g: 12, b: 14 } : { r: 255, g: 255, b: 255 };
        for (let i = layers.length - 1; i >= 0; i--) {
          acc = composite(layers[i], acc);
        }
        return { bg: acc, hasPhotoBg };
      }

      function describeEl(el: Element): string {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : '';
        const cls = (el.getAttribute('class') || '')
          .trim()
          .split(/\s+/)
          .filter((c) => c && !c.startsWith('s-'))
          .slice(0, 2)
          .map((c) => `.${c}`)
          .join('');
        return `${tag}${id}${cls}`;
      }

      function getVisibleTextSample(el: Element): string {
        const tag = el.tagName.toLowerCase();
        if (tag === 'select') {
          const sel = el as HTMLSelectElement;
          const firstSelected = sel.selectedOptions.item(0);
          return (firstSelected?.textContent || sel.value || '').trim().slice(0, 28);
        }
        if (tag === 'input' || tag === 'textarea') {
          const inp = el as HTMLInputElement;
          if (inp.type === 'checkbox' || inp.type === 'radio' || inp.type === 'range' || inp.type === 'color' || inp.type === 'hidden') {
            return '';
          }
          return (inp.value || '').trim().slice(0, 28);
        }
        let direct = '';
        for (const node of Array.from(el.childNodes)) {
          if (node.nodeType === 3) {
            direct += node.textContent || '';
          }
        }
        return direct.replace(/\s+/g, ' ').trim().slice(0, 28);
      }

      function isDisabledOrHidden(el: Element): boolean {
        let cur: Element | null = el;
        while (cur) {
          if (
            cur.hasAttribute('disabled') ||
            cur.getAttribute('aria-disabled') === 'true' ||
            cur.getAttribute('aria-hidden') === 'true'
          ) {
            return true;
          }
          cur = cur.parentElement;
        }
        return false;
      }

      const root = document.querySelector('main') || document.body;
      let slabCount = 0;
      let smallTargetFails = 0;
      let smallTargetWarns = 0;
      let contrastFails = 0;
      let contrastWarns = 0;
      let clipWarns = 0;

      for (const el of Array.from(root.querySelectorAll('*'))) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.1) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        const tag = el.tagName.toLowerCase();

        // 1. Dark-mode bright slab detection
        if (evalOpts.mode === 'dark' && rect.width >= 180 && rect.height >= 36 && tag !== 'iframe' && tag !== 'canvas' && tag !== 'svg') {
          const bg = parseCssColorRgba(style.backgroundColor);
          if (bg && bg.a >= 0.5 && relLum(bg) > 0.74 && slabCount < 5) {
            const cls = el.getAttribute('class') ?? '';
            if (!/swatch|specimen|preview-bg|palette|contrast/i.test(cls)) {
              slabCount += 1;
              domFindings.push({
                kind: 'dark-slab',
                severity: 'fail',
                selector: describeEl(el),
                message: `${prefix}Bright light-mode slab <${tag}> (${Math.round(rect.width)}x${Math.round(rect.height)}, bg=${style.backgroundColor}) inside dark mode`
              });
            }
          }
        }

        // 2. Real composited-background APCA contrast check on visible text & form controls
        if (
          tag !== 'svg' &&
          tag !== 'path' &&
          tag !== 'canvas' &&
          tag !== 'iframe' &&
          tag !== 'script' &&
          tag !== 'style' &&
          tag !== 'option' &&
          rect.width > 2 &&
          rect.height > 2 &&
          !isDisabledOrHidden(el)
        ) {
          const sample = getVisibleTextSample(el);
          if (sample.length > 0 && !/swatch|specimen|preview-bg|palette/i.test(el.getAttribute('class') ?? '')) {
            const fgRaw = parseCssColorRgba(style.color);
            if (fgRaw) {
              const { bg, hasPhotoBg } = resolveEffectiveBg(el);
              if (!hasPhotoBg) {
                const effFg = composite({ ...fgRaw, a: fgRaw.a * (Number(style.opacity) || 1) }, bg);
                const lc = Math.abs(apcaLc(effFg, bg));
                const fontSize = Number.parseFloat(style.fontSize) || 16;
                const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
                const isFormControl = tag === 'select' || tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'label';
                const isHeading = /^h[1-6]$/.test(tag);
                const isLarge = fontSize >= 24 || (fontSize >= 18.67 && fontWeight >= 600);
                const failThreshold = isFormControl || isHeading ? 45 : isLarge ? 35 : 38;
                const warnThreshold = isFormControl ? 55 : isLarge ? 45 : 50;

                if (lc < failThreshold && contrastFails < 10) {
                  contrastFails += 1;
                  domFindings.push({
                    kind: 'contrast',
                    severity: 'fail',
                    selector: describeEl(el),
                    message: `${prefix}Unreadable APCA contrast (Lc ${lc.toFixed(1)}, need >= ${failThreshold}) on <${tag}> "${sample}": fg=rgb(${Math.round(effFg.r)}, ${Math.round(effFg.g)}, ${Math.round(effFg.b)}) on bg=rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`
                  });
                } else if (lc < warnThreshold && contrastWarns < 5) {
                  contrastWarns += 1;
                  domFindings.push({
                    kind: 'contrast',
                    severity: 'warn',
                    selector: describeEl(el),
                    message: `${prefix}Low APCA contrast (Lc ${lc.toFixed(1)}, target >= ${warnThreshold}) on <${tag}> "${sample}"`
                  });
                }
              }
            }
          }
        }

        // 3. Target-size check (WCAG 2.2 SC 2.5.8 + 44px mobile touch target)
        if ((tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select') && style.pointerEvents !== 'none') {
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
                selector: describeEl(el),
                message: `${prefix}Interactive <${tag}> is ${Math.round(rect.width)}x${Math.round(rect.height)}px (< 24px WCAG 2.2 minimum)`
              });
            } else if (evalOpts.isMobile && minDim < 44 && smallTargetWarns < 5) {
              smallTargetWarns += 1;
              domFindings.push({
                kind: 'target-size',
                severity: 'warn',
                selector: describeEl(el),
                message: `${prefix}Mobile interactive <${tag}> is ${Math.round(rect.width)}x${Math.round(rect.height)}px (< 44px touch target)`
              });
            }
          }
        }

        // 4. Unintended horizontal text clipping on buttons, labels, and headings
        if (
          (tag === 'button' || tag === 'label' || tag === 'h1' || tag === 'h2' || tag === 'h3') &&
          style.overflowX === 'hidden' &&
          style.textOverflow !== 'ellipsis' &&
          rect.width > 24 &&
          el.scrollWidth > el.clientWidth + 4 &&
          clipWarns < 5
        ) {
          clipWarns += 1;
          domFindings.push({
            kind: 'clip',
            severity: 'warn',
            selector: describeEl(el),
            message: `${prefix}Clipped text in <${tag}> "${getVisibleTextSample(el)}" (scrollWidth=${el.scrollWidth}px > clientWidth=${el.clientWidth}px)`
          });
        }
      }

      return { overflowPx, domFindings };
    },
    evalOptions
  );
}

/** Tabs through visible controls in <main> and verifies :focus-visible renders a visible focus indicator. */
async function evaluateKeyboardFocus(page: PlaywrightPageLike): Promise<RenderedFinding[]> {
  const findings: RenderedFinding[] = [];
  const checked = new Set<string>();
  const maxTabs = 5;

  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 2 || rect.height <= 2) return null;
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const cls = (el.getAttribute('class') || '')
        .trim()
        .split(/\s+/)
        .filter((c) => c && !c.startsWith('s-'))
        .slice(0, 2)
        .map((c) => `.${c}`)
        .join('');
      const selector = `${tag}${id}${cls}`;
      const focused = getComputedStyle(el);
      const hasOutline = focused.outlineStyle !== 'none' && (Number.parseFloat(focused.outlineWidth) || 0) >= 1;
      const hasShadow = focused.boxShadow !== 'none' && focused.boxShadow !== '';
      const focusBorder = focused.borderColor;
      const focusBg = focused.backgroundColor;
      const focusDeco = focused.textDecorationLine;

      if (hasOutline || hasShadow) {
        return { selector, tag, visible: true };
      }

      // Compare against unfocused state to allow border/bg/underline focus indicators
      el.blur();
      const unfocused = getComputedStyle(el);
      const changed =
        unfocused.borderColor !== focusBorder ||
        unfocused.backgroundColor !== focusBg ||
        unfocused.textDecorationLine !== focusDeco;
      el.focus();
      return { selector, tag, visible: changed };
    }, undefined);

    if (!info || checked.has(info.selector)) continue;
    checked.add(info.selector);
    if (!info.visible) {
      findings.push({
        kind: 'focus',
        severity: 'fail',
        selector: info.selector,
        message: `Keyboard-focused <${info.tag}> (${info.selector}) has no visible focus indicator (no outline, box-shadow, or border/background delta)`
      });
    }
  }
  return findings;
}

/** Discovers same-origin internal routes from sitemap.xml and rendered navigation/page links. */
async function crawlSiteRoutes(
  page: PlaywrightPageLike,
  baseUrl: string,
  seedRoutes: string[],
  maxPages: number
): Promise<string[]> {
  const origin = new URL(baseUrl).origin;
  const discovered: string[] = [];

  // 1. Try /sitemap.xml first
  try {
    const resp = await fetch(new URL('/sitemap.xml', baseUrl).toString(), { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      const xml = await resp.text();
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
        try {
          const parsed = new URL(m[1].trim());
          if (parsed.origin === origin) discovered.push(parsed.pathname);
        } catch {
          // ignore invalid loc
        }
      }
    }
  } catch {
    // sitemap is optional
  }

  // 2. Crawl links from each seed route (plus up to 4 discovered top-level hub pages to reach detail routes like /components/badge)
  const extractLinks = async (route: string): Promise<string[]> => {
    try {
      await page.goto(new URL(route, baseUrl).toString(), { waitUntil: 'networkidle', timeout: 20_000 });
      return await page.evaluate((targetOrigin: string) => {
        const out: string[] = [];
        for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
          try {
            const url = new URL(a.href, window.location.href);
            if (url.origin === targetOrigin) out.push(url.pathname);
          } catch {
            // ignore
          }
        }
        return out;
      }, origin);
    } catch {
      return [];
    }
  };

  for (const seed of seedRoutes) {
    discovered.push(...(await extractLinks(seed)));
  }

  // Hop 2: inspect up to 4 top-level directory pages (e.g. /components, /foundations) to find detail routes
  const seedSet = new Set(seedRoutes.map((r) => r.split('#')[0].split('?')[0].replace(/\/+$/, '') || '/'));
  const hopCandidates = [...new Set(discovered)]
    .map((r) => r.split('#')[0].split('?')[0].replace(/\/+$/, '') || '/')
    .filter((r) => !seedSet.has(r) && r.split('/').filter(Boolean).length === 1 && !/^\/(?:api|_app|auth|sign-in)\b/i.test(r))
    .slice(0, 4);
  for (const hub of hopCandidates) {
    discovered.push(...(await extractLinks(hub)));
  }

  return selectCrawledRoutes(seedRoutes, discovered, maxPages);
}

/** Exercises up to 3 visible <select> controls on a page to catch state-dependent contrast/slab regressions. */
async function probeInteractiveSelects(
  page: PlaywrightPageLike,
  evalOptions: { mode: 'light' | 'dark'; isMobile: boolean }
): Promise<RenderedFinding[]> {
  const findings: RenderedFinding[] = [];
  const probes = await page.evaluate(() => {
    const root = document.querySelector('main') || document.body;
    const selects = Array.from(root.querySelectorAll<HTMLSelectElement>('select'));
    const plan: Array<{ index: number; label: string; targetValue: string; targetText: string }> = [];
    for (let i = 0; i < selects.length && plan.length < 3; i++) {
      const sel = selects[i];
      if (sel.disabled) continue;
      const rect = sel.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;
      const enabledOpts = Array.from(sel.options).filter((o) => !o.disabled && o.value !== sel.value);
      if (enabledOpts.length === 0) continue;
      // Prefer theme/system switching options like "linen", "dark", "light", or the last option
      const preferred =
        enabledOpts.find((o) => /linen|ember|dark|light|compact/i.test(`${o.value} ${o.text}`)) ??
        enabledOpts[enabledOpts.length - 1];
      const label = sel.getAttribute('aria-label') || sel.name || `select#${i + 1}`;
      plan.push({
        index: i,
        label,
        targetValue: preferred.value,
        targetText: (preferred.textContent || preferred.value).trim()
      });
    }
    return plan;
  }, undefined);

  const seenMessages = new Set<string>();
  for (const probe of probes) {
    const changed = await page.evaluate(
      (p: { index: number; targetValue: string }) => {
        const root = document.querySelector('main') || document.body;
        const sel = Array.from(root.querySelectorAll<HTMLSelectElement>('select')).at(p.index);
        if (!sel) return false;
        sel.value = p.targetValue;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      { index: probe.index, targetValue: probe.targetValue }
    );
    if (!changed) continue;
    await page.waitForTimeout(150);
    const stateLabel = `after ${probe.label}="${probe.targetText}"`;
    const evalRes = await evaluateRenderedDom(page, { ...evalOptions, stateLabel });
    for (const f of evalRes.domFindings) {
      if (f.severity !== 'fail') continue;
      const dedupKey = `${f.kind}:${f.selector}:${f.message.replace(/^\[[^\]]+\]\s*/, '')}`;
      if (seenMessages.has(dedupKey)) continue;
      seenMessages.add(dedupKey);
      findings.push(f);
    }
  }
  return findings;
}

/** Runs sandboxed Chrome rendered audit checks across routes, light/dark modes, viewports, forced-colors, zoom, crawl, focus, and interactive states. */
export async function runRenderedBrowserCheck(options: RenderedCheckOptions): Promise<RenderedCheckReport> {
  const pw = await loadPlaywright();
  const browser = await pw.chromium.launch({
    channel: 'chrome',
    chromiumSandbox: true,
    headless: true
  });
  const browserVersion = `Chrome ${browser.version()}`;
  const checks: RenderedPageCheck[] = [];
  let routes = options.routes;
  let discoveredRoutes: string[] | undefined;

  try {
    if (options.crawl) {
      const crawlContext = await browser.newContext({
        viewport: { width: 1440, height: 960 },
        colorScheme: 'light'
      });
      const crawlPage = await crawlContext.newPage();
      routes = await crawlSiteRoutes(crawlPage, options.baseUrl, options.routes, options.maxPages ?? 20);
      discoveredRoutes = routes;
      await crawlContext.close();
    }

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

        for (const route of routes) {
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
            await page.waitForTimeout(350);
          } catch (error) {
            findings.push({
              kind: 'http',
              severity: 'fail',
              message: `Navigation failed: ${error instanceof Error ? error.message : String(error)}`
            });
          }

          const domEval = await evaluateRenderedDom(page, {
            mode,
            isMobile: viewport.width <= 480
          });
          findings.push(...domEval.domFindings);

          if ((options.checkFocus ?? true) && viewport.width >= 1024 && status > 0 && status < 400) {
            const focusFindings = await evaluateKeyboardFocus(page);
            findings.push(...focusFindings);
          }

          if (options.interact && status > 0 && status < 400) {
            const baseSig = new Set(findings.map((f) => `${f.kind}:${f.selector}:${f.message}`));
            const interactFindings = await probeInteractiveSelects(page, {
              mode,
              isMobile: viewport.width <= 480
            });
            for (const f of interactFindings) {
              const stripped = `${f.kind}:${f.selector}:${f.message.replace(/^\[[^\]]+\]\s*/, '')}`;
              if (!baseSig.has(stripped)) {
                findings.push(f);
              }
            }
          }

          page.off('console', onConsole);
          page.off('pageerror', onPageError);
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

  return summarizeRenderedChecks(options.baseUrl, browserVersion, checks, discoveredRoutes);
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
  const crawl = flags.crawl === true;
  const interact = flags.interact === true;
  const checkFocus = flags['no-focus'] !== true;
  const maxPagesRaw = getStringFlag(flags, 'max-pages');
  const maxPages = maxPagesRaw ? Number(maxPagesRaw) : 20;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 200) {
    fail('Option --max-pages must be an integer between 1 and 200.', 'check');
  }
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
    zoom,
    crawl,
    maxPages,
    interact,
    checkFocus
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
