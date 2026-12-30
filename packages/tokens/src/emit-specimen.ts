import {
  STOPS,
  apcaContrast,
  autoContrastAPCA,
  fmtOklch,
  parseCssColor,
  type ThemeContract
} from '@dkcli/core';

import { createTheme } from './create-theme.ts';
import { emitThemeCss } from './emit-css.ts';
import { assertThemeExportable } from './validate-export.ts';

export type EmitThemeSpecimenOptions = {
  /** Optional paired opposite-mode theme for live Light/Dark toggling. Auto-generated when omitted. */
  darkTheme?: ThemeContract;
  /** Document title override. */
  title?: string;
};

function escapeHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSwatchCard(token: string, rawValue: string | number): string {
  const value = String(rawValue);
  let hex = value;
  let oklch = value;
  let ink = '#111111';
  let lc = 0;
  try {
    const parsed = parseCssColor(value);
    hex = parsed.hex;
    oklch = fmtOklch(parsed.oklch[0], parsed.oklch[1], Number.isFinite(parsed.oklch[2]) ? parsed.oklch[2] : 0);
    ink = autoContrastAPCA(hex);
    lc = apcaContrast(ink, hex).abs;
  } catch {
    // Fallback for non-standard values
  }

  return `<button class="swatch" type="button" data-copy="--color-${escapeHtml(token)}" style="background:var(--color-${escapeHtml(token)});color:${escapeHtml(ink)}" title="Click to copy --color-${escapeHtml(token)}">
    <span class="swatch-top"><strong>${escapeHtml(token)}</strong><span class="lc">Lc ${lc}</span></span>
    <span class="swatch-meta"><span>${escapeHtml(hex)}</span><span>${escapeHtml(oklch)}</span></span>
  </button>`;
}

/** Generates a self-contained interactive HTML design system specimen for a compiled theme. */
export function emitThemeSpecimenHtml(
  contract: ThemeContract,
  options: EmitThemeSpecimenOptions = {}
): string {
  assertThemeExportable(contract);
  const darkTheme =
    options.darkTheme ??
    createTheme({
      name: `${contract.name} Dark`,
      seed: {
        ...contract.seed,
        mode: contract.seed.mode === 'dark' ? 'light' : 'dark'
      }
    });
  assertThemeExportable(darkTheme);

  const css = emitThemeCss(contract, {
    darkTheme,
    darkMode: 'attribute',
    darkSelector: '[data-theme="dark"]'
  }).replace(/</g, '\\3c ');

  const title = options.title ?? `${contract.name} — DesignKit Specimen`;
  const primarySwatches = STOPS.map((stop) => {
    const key = `primary-${stop}`;
    return contract.families.color[key] !== undefined
      ? renderSwatchCard(key, contract.families.color[key])
      : '';
  }).join('\n');

  const neutralSwatches = STOPS.map((stop) => {
    const key = `neutral-${stop}`;
    return contract.families.color[key] !== undefined
      ? renderSwatchCard(key, contract.families.color[key])
      : '';
  }).join('\n');

  const semanticKeys = [
    'primary',
    'on-primary',
    'primary-container',
    'on-primary-container',
    'surface',
    'on-surface',
    'surface-dim',
    'surface-bright',
    'outline',
    'success',
    'warning',
    'error'
  ];
  const semanticSwatches = semanticKeys
    .filter((key) => contract.families.color[key] !== undefined)
    .map((key) => renderSwatchCard(key, contract.families.color[key]))
    .join('\n');

  const typeRows = Object.entries(contract.families.type)
    .filter(([token]) => !token.startsWith('font-'))
    .map(
      ([token, value]) => `<div class="type-row">
      <div class="token-meta"><code>--type-${escapeHtml(token)}</code><span>${escapeHtml(value)}</span></div>
      <div class="type-sample" style="font-size:var(--type-${escapeHtml(token)})">Mathematical typography scales effortlessly.</div>
    </div>`
    )
    .join('\n');

  const spaceRows = Object.entries(contract.families.space)
    .map(
      ([token, value]) => `<div class="space-row">
      <code>--space-${escapeHtml(token)}</code>
      <div class="space-bar-track"><span class="space-bar" style="inline-size:var(--space-${escapeHtml(token)})"></span></div>
      <span class="token-val">${escapeHtml(value)}</span>
    </div>`
    )
    .join('\n');

  const radiusCards = Object.entries(contract.families.radius)
    .map(
      ([token, value]) => `<div class="demo-card" style="border-radius:var(--radius-${escapeHtml(token)})">
      <strong>radius.${escapeHtml(token)}</strong>
      <code>${escapeHtml(value)}</code>
    </div>`
    )
    .join('\n');

  const elevationCards = Object.entries(contract.families.elevation)
    .map(
      ([token, value]) => `<div class="demo-card elev" style="box-shadow:var(--elevation-${escapeHtml(token)})">
      <strong>elevation.${escapeHtml(token)}</strong>
      <code>${escapeHtml(value)}</code>
    </div>`
    )
    .join('\n');

  const aliasRows = Object.entries(contract.aliases)
    .slice(0, 30)
    .map(
      ([name, target]) => `<tr><td><code>--${escapeHtml(name)}</code></td><td><code>${escapeHtml(target)}</code></td></tr>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en" data-theme="${contract.meta.mode === 'dark' ? 'dark' : 'light'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
${css}

    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--type-font-body, system-ui, -apple-system, sans-serif);
      background: var(--color-surface);
      color: var(--color-on-surface);
      line-height: 1.5;
      transition: background var(--motion-normal) ease, color var(--motion-normal) ease;
    }
    body[data-cvd="protan"] { filter: url(#dk-protan); }
    body[data-cvd="deutan"] { filter: url(#dk-deutan); }
    body[data-cvd="tritan"] { filter: url(#dk-tritan); }
    .shell { max-width: 1180px; margin: 0 auto; padding: 2rem clamp(1rem, 4vw, 2.5rem) 4rem; display: grid; gap: 2.5rem; }
    header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; border-bottom: 1px solid var(--color-outline); padding-bottom: 1.25rem; }
    h1, h2, h3, p { margin: 0; }
    h1 { font-size: var(--type-2xl, 2rem); letter-spacing: -0.025em; }
    h2 { font-size: var(--type-lg, 1.35rem); margin-bottom: 0.75rem; }
    .meta { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.4rem; font-size: 0.85rem; opacity: 0.85; }
    .pill { background: var(--color-surface-dim); border: 1px solid var(--color-outline); border-radius: var(--radius-pill); padding: 0.2rem 0.7rem; }
    .controls { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .btn {
      background: var(--color-surface-bright);
      color: var(--color-on-surface);
      border: 1px solid var(--color-outline);
      border-radius: var(--radius-md);
      padding: 0.5rem 0.9rem;
      min-block-size: 44px;
      cursor: pointer;
      font: inherit;
      font-weight: 600;
    }
    .btn.primary, .btn[aria-pressed="true"] {
      background: var(--color-primary);
      color: var(--color-on-primary);
      border-color: var(--color-primary);
    }
    .swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 0.75rem; }
    .swatch {
      display: grid;
      gap: 0.75rem;
      text-align: left;
      padding: 0.85rem;
      border-radius: var(--radius-md);
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      cursor: pointer;
      font: inherit;
      min-block-size: 88px;
      transition: transform var(--motion-fast) var(--motion-easing, ease);
    }
    .swatch:hover { transform: translateY(-2px); }
    .swatch-top { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; font-size: 0.9rem; }
    .lc { font-size: 0.75rem; font-weight: 700; opacity: 0.9; }
    .swatch-meta { display: grid; gap: 0.1rem; font-size: 0.75rem; font-family: var(--type-font-mono, ui-monospace, monospace); opacity: 0.9; }
    .type-stack, .space-stack { display: grid; gap: 0.85rem; }
    .type-row { display: grid; gap: 0.25rem; padding: 0.85rem; background: var(--color-surface-bright); border: 1px solid var(--color-outline); border-radius: var(--radius-md); }
    .token-meta { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.8rem; opacity: 0.8; font-family: var(--type-font-mono, ui-monospace, monospace); }
    .space-row { display: grid; grid-template-columns: 140px minmax(0, 1fr) 210px; align-items: center; gap: 1rem; font-size: 0.85rem; }
    .space-bar-track { background: var(--color-surface-dim); border-radius: var(--radius-sm); padding: 0.35rem; }
    .space-bar { display: block; block-size: 14px; background: var(--color-primary); border-radius: 4px; }
    .card-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 1rem; }
    .demo-card { background: var(--color-surface-bright); border: 1px solid var(--color-outline); padding: 1.15rem; display: grid; gap: 0.4rem; }
    .demo-card code, .token-val { font-size: 0.78rem; font-family: var(--type-font-mono, ui-monospace, monospace); opacity: 0.8; overflow-wrap: anywhere; }
    .motion-stage { display: grid; gap: 0.75rem; background: var(--color-surface-bright); border: 1px solid var(--color-outline); border-radius: var(--radius-lg); padding: 1.25rem; }
    .motion-track { position: relative; block-size: 48px; background: var(--color-surface-dim); border-radius: var(--radius-pill); padding: 6px; overflow: hidden; }
    .motion-puck { inline-size: 36px; block-size: 36px; border-radius: 999px; background: var(--color-primary); transform: translateX(0); transition: transform var(--motion-slow) var(--motion-easing, ease); }
    .motion-stage[data-active="true"] .motion-puck { transform: translateX(min(520px, 70vw)); }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.55rem 0.75rem; border-bottom: 1px solid var(--color-outline); }
    code { font-family: var(--type-font-mono, ui-monospace, monospace); }
    #dk-toast { position: fixed; right: 1rem; bottom: 1rem; background: var(--color-primary); color: var(--color-on-primary); padding: 0.6rem 1rem; border-radius: var(--radius-md); font-weight: 600; opacity: 0; pointer-events: none; transition: opacity 150ms ease; }
    #dk-toast[data-visible="true"] { opacity: 1; }
  </style>
</head>
<body>
  <svg width="0" height="0" aria-hidden="true" style="position:absolute">
    <defs>
      <filter id="dk-protan"><feColorMatrix type="matrix" values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0" /></filter>
      <filter id="dk-deutan"><feColorMatrix type="matrix" values="0.625 0.375 0 0 0  0.700 0.300 0 0 0  0 0.300 0.700 0 0  0 0 0 1 0" /></filter>
      <filter id="dk-tritan"><feColorMatrix type="matrix" values="0.950 0.050 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0" /></filter>
    </defs>
  </svg>

  <main class="shell">
    <header>
      <div>
        <h1>${escapeHtml(contract.name)}</h1>
        <div class="meta">
          <span class="pill">Seed ${escapeHtml(contract.meta.optimizedSeed)}</span>
          <span class="pill">Score ${escapeHtml(contract.meta.paletteScore)}</span>
          <span class="pill">Ratio ${escapeHtml(contract.meta.ratioName)} (${escapeHtml(contract.meta.ratioValue)})</span>
          <span class="pill">Density ${escapeHtml(contract.meta.density)}</span>
          <span class="pill">Motion ${escapeHtml(contract.seed.motion)}</span>
        </div>
      </div>
      <div class="controls" role="toolbar" aria-label="Specimen controls">
        <button class="btn primary" type="button" id="toggle-mode">Toggle Light / Dark</button>
        <button class="btn" type="button" data-cvd-btn="none" aria-pressed="true">Normal</button>
        <button class="btn" type="button" data-cvd-btn="protan" aria-pressed="false">Protanopia</button>
        <button class="btn" type="button" data-cvd-btn="deutan" aria-pressed="false">Deuteranopia</button>
        <button class="btn" type="button" data-cvd-btn="tritan" aria-pressed="false">Tritanopia</button>
      </div>
    </header>

    <section>
      <h2>Semantic &amp; State Colors</h2>
      <div class="swatch-grid">${semanticSwatches}</div>
    </section>

    <section>
      <h2>Primary OKLCH Scale</h2>
      <div class="swatch-grid">${primarySwatches}</div>
    </section>

    <section>
      <h2>Neutral Tinted Scale</h2>
      <div class="swatch-grid">${neutralSwatches}</div>
    </section>

    <section>
      <h2>Fluid Typography Scale</h2>
      <div class="type-stack">${typeRows}</div>
    </section>

    <section>
      <h2>Fluid Spacing Scale</h2>
      <div class="space-stack">${spaceRows}</div>
    </section>

    <section>
      <h2>Radius &amp; Elevation</h2>
      <div class="card-row">${radiusCards}${elevationCards}</div>
    </section>

    <section>
      <h2>Spring Motion (${escapeHtml(contract.seed.motion)})</h2>
      <div class="motion-stage" id="motion-stage" data-active="false">
        <div class="token-meta">
          <span>fast: ${escapeHtml(contract.families.motion.fast)} · normal: ${escapeHtml(contract.families.motion.normal)} · slow: ${escapeHtml(contract.families.motion.slow)}</span>
          <button class="btn" type="button" id="replay-motion">Play Spring</button>
        </div>
        <div class="motion-track"><div class="motion-puck"></div></div>
        <code>--motion-easing: ${escapeHtml(contract.families.motion.easing ?? 'linear')}</code>
      </div>
    </section>

    <section>
      <h2>Semantic Aliases</h2>
      <table>
        <thead><tr><th>CSS Variable</th><th>Target</th></tr></thead>
        <tbody>${aliasRows}</tbody>
      </table>
    </section>
  </main>

  <div id="dk-toast" role="status" aria-live="polite"></div>

  <script>
    const root = document.documentElement;
    const toast = document.getElementById('dk-toast');
    let toastTimer;
    function notify(msg) {
      toast.textContent = msg;
      toast.dataset.visible = 'true';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.dataset.visible = 'false'; }, 1600);
    }
    document.getElementById('toggle-mode').addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    });
    document.querySelectorAll('[data-cvd-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-cvd-btn');
        document.body.dataset.cvd = mode === 'none' ? '' : mode;
        document.querySelectorAll('[data-cvd-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      });
    });
    document.getElementById('replay-motion').addEventListener('click', () => {
      const stage = document.getElementById('motion-stage');
      stage.dataset.active = stage.dataset.active === 'true' ? 'false' : 'true';
    });
    document.querySelectorAll('[data-copy]').forEach((el) => {
      el.addEventListener('click', () => {
        const token = el.getAttribute('data-copy');
        if (navigator.clipboard) navigator.clipboard.writeText('var(' + token + ')').catch(() => {});
        notify('Copied var(' + token + ')');
      });
    });
  </script>
</body>
</html>`;
}
