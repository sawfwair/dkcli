import Color from 'colorjs.io';

import type { ColorSpace, Gamut } from './types.ts';

export type ColorResult = {
  oklch: string;
  hex: string;
  css: string;
  l: number;
  c: number;
  h: number;
  gamut: Gamut;
};

export type ParsedColor = {
  hex: string;
  css: string;
  oklch: [number, number, number];
  cam16Ucs: [number, number, number];
  jzazbz: [number, number, number];
  gamut: Gamut;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number, digits: number = 4): number {
  return parseFloat(value.toFixed(digits));
}

function asColor(input: string): Color {
  return new Color(input);
}

function gamutSpace(gamut: Gamut): 'srgb' | 'p3' | 'rec2100pq' {
  if (gamut === 'p3') {
    return 'p3';
  }
  if (gamut === 'hdr') {
    return 'rec2100pq';
  }
  return 'srgb';
}

export function hexToSrgb(hex: string): [number, number, number] {
  const color = asColor(hex).to('srgb');
  return color.coords.map((value) => clamp(value ?? 0, 0, 1)) as [number, number, number];
}

export function srgbToHex(r: number, g: number, b: number): string {
  return new Color('srgb', [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)]).to('srgb').toString({
    format: 'hex'
  });
}

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function hexToOklch(input: string): [number, number, number] {
  const color = asColor(input).to('oklch');
  return color.coords as [number, number, number];
}

export function oklchToSrgb(L: number, C: number, H: number): [number, number, number] {
  const color = new Color('oklch', [L, C, H]).to('srgb');
  return color.coords.map((value) => clamp(value ?? 0, 0, 1)) as [number, number, number];
}

export function oklchToHex(L: number, C: number, H: number): string {
  return new Color('oklch', [L, C, H]).to('srgb').toString({ format: 'hex' });
}

export function oklchInGamut(L: number, C: number, H: number, gamut: Gamut = 'srgb'): boolean {
  return new Color('oklch', [L, C, H]).inGamut(gamutSpace(gamut));
}

export function gamutClip(L: number, C: number, H: number, gamut: Gamut = 'srgb'): [number, number, number] {
  const target = new Color('oklch', [L, C, H]).toGamut({ space: gamutSpace(gamut), method: 'css' }).to('oklch');
  return target.coords as [number, number, number];
}

export function hexToCam16Ucs(input: string): [number, number, number] {
  const [J, M, h] = asColor(input).to('cam16-jmh').coords as [number, number, number];
  const hue = (h * Math.PI) / 180;
  const jPrime = (1.7 * J) / (1 + 0.007 * J);
  const mPrime = Math.log(1 + 0.0228 * M) / 0.0228;
  return [round(jPrime), round(mPrime * Math.cos(hue)), round(mPrime * Math.sin(hue))];
}

export function hexToJzazbz(input: string): [number, number, number] {
  return asColor(input)
    .to('jzazbz')
    .coords.map((value) => round(value ?? 0, 6)) as [number, number, number];
}

/** Returns the original CSS color opacity before gamut conversion or hex rounding. */
export function cssColorAlpha(input: string): number {
  return Number(asColor(input).alpha);
}

export function parseCssColor(input: string, gamut: Gamut = 'srgb'): ParsedColor {
  const color = asColor(input).toGamut({ space: gamutSpace(gamut), method: 'css' });
  const hex = color.to('srgb').toString({ format: 'hex' });
  const oklch = color.to('oklch').coords as [number, number, number];
  const css =
    gamut === 'srgb'
      ? hex
      : color.to(gamutSpace(gamut)).toString({
          format: 'color'
        });

  return {
    hex,
    css,
    oklch,
    cam16Ucs: hexToCam16Ucs(hex),
    jzazbz: hexToJzazbz(hex),
    gamut
  };
}

export function toColorSpace(input: string, space: ColorSpace): [number, number, number] {
  if (space === 'cam16-ucs') {
    return hexToCam16Ucs(parseCssColor(input).hex);
  }
  if (space === 'jzazbz') {
    return hexToJzazbz(parseCssColor(input).hex);
  }
  return hexToOklch(parseCssColor(input).hex);
}

export function serializeColorSpace(
  coords: [number, number, number],
  space: ColorSpace = 'oklch',
  gamut: Gamut = 'srgb'
): string {
  if (space === 'jzazbz') {
    return `jzazbz(${round(coords[0], 6)} ${round(coords[1], 6)} ${round(coords[2], 6)})`;
  }
  if (space === 'cam16-ucs') {
    return `cam16-ucs(${round(coords[0], 3)} ${round(coords[1], 3)} ${round(coords[2], 3)})`;
  }
  const color = new Color('oklch', coords).toGamut({ space: gamutSpace(gamut), method: 'css' });
  return color.toString({ format: gamut === 'srgb' ? 'hex' : 'color' });
}

export function luminance(hex: string): number {
  const [sr, sg, sb] = hexToSrgb(hex);
  return 0.2126 * srgbToLinear(sr) + 0.7152 * srgbToLinear(sg) + 0.0722 * srgbToLinear(sb);
}

/** Computes the WCAG contrast ratio for two colors, without evaluating page compliance. */
export function contrastRatio(hex1: string, hex2: string): number {
  const y1 = luminance(hex1);
  const y2 = luminance(hex2);
  return (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);
}

/** Selects the higher-contrast light or dark foreground by contrast ratio. */
export function autoContrast(bgHex: string): string {
  return contrastRatio(bgHex, '#ffffff') >= contrastRatio(bgHex, '#0a0a0a')
    ? '#ffffff'
    : '#0a0a0a';
}

export type APCAResult = { Lc: number; polarity: 'light-bg' | 'dark-bg'; abs: number };
export type SizeWeightCheck = { pass: boolean; minLc: number; recommendation: string };

export function hexToY(hex: string): number {
  const [sr, sg, sb] = hexToSrgb(hex);
  const Y =
    0.2126729 * Math.pow(sr, 2.4) + 0.7151522 * Math.pow(sg, 2.4) + 0.0721750 * Math.pow(sb, 2.4);
  return Y > 0.022 ? Y : Y + Math.pow(0.022 - Y, 1.414);
}

/** Computes signed APCA lightness contrast for foreground and background colors. */
export function apcaContrast(fgHex: string, bgHex: string): APCAResult {
  const txtY = hexToY(fgHex);
  const bgY = hexToY(bgHex);

  if (Math.abs(bgY - txtY) < 0.0005) {
    return { Lc: 0, polarity: 'light-bg', abs: 0 };
  }

  let SAPC = 0.0;
  let outputContrast = 0.0;

  if (bgY > txtY) {
    SAPC = (Math.pow(bgY, 0.56) - Math.pow(txtY, 0.57)) * 1.14;
    outputContrast = SAPC < 0.1 ? 0.0 : SAPC - 0.027;
  } else {
    SAPC = (Math.pow(bgY, 0.65) - Math.pow(txtY, 0.62)) * 1.14;
    outputContrast = SAPC > -0.1 ? 0.0 : SAPC + 0.027;
  }

  const Lc = outputContrast * 100;
  return {
    Lc: round(Lc, 1),
    polarity: bgY > txtY ? 'light-bg' : 'dark-bg',
    abs: round(Math.abs(Lc), 1)
  };
}

/** Checks APCA contrast against DesignKit font size and weight thresholds, without WCAG certification. */
export function apcaCheck(Lc: number, size: number, weight: number): SizeWeightCheck {
  const absLc = Math.abs(Lc);
  let minLc: number;
  if (size <= 14 && weight <= 400) minLc = 90;
  else if (size <= 16 && weight <= 400) minLc = 75;
  else if (size <= 18 && weight <= 400) minLc = 60;
  else if (size <= 24 && weight <= 400) minLc = 45;
  else if (size <= 14 && weight <= 700) minLc = 75;
  else if (size <= 16 && weight <= 700) minLc = 60;
  else if (size <= 18 && weight <= 700) minLc = 45;
  else if (size <= 24 && weight <= 700) minLc = 30;
  else minLc = 30;
  return {
    pass: absLc >= minLc,
    minLc,
    recommendation: absLc >= minLc ? `Pass (Lc ${absLc} >= ${minLc})` : `Fail (Lc ${absLc} < ${minLc})`
  };
}

/** Selects the higher-contrast light or dark foreground by absolute APCA contrast. */
export function autoContrastAPCA(bgHex: string): string {
  const whiteResult = apcaContrast('#ffffff', bgHex);
  const blackResult = apcaContrast('#0a0a0a', bgHex);
  return Math.abs(whiteResult.Lc) >= Math.abs(blackResult.Lc) ? '#ffffff' : '#0a0a0a';
}

export type ApcaSolveOptions = {
  gamut?: Gamut;
  preferDirection?: 'closest' | 'darker' | 'lighter';
};

export type ApcaSolveResult = {
  originalHex: string;
  fixedHex: string;
  backgroundHex: string;
  originalLc: number;
  fixedLc: number;
  targetMinLc: number;
  deltaL: number;
  direction: 'unchanged' | 'darker' | 'lighter';
  changed: boolean;
  achieved: boolean;
};

/** Binary-searches OKLCH lightness preserving hue and chroma to find the closest foreground meeting targetMinLc. */
export function solveApcaContrast(
  fgInput: string,
  bgInput: string,
  targetMinLc: number,
  options: ApcaSolveOptions = {}
): ApcaSolveResult {
  const gamut = options.gamut ?? 'srgb';
  const preferDirection = options.preferDirection ?? 'closest';
  const fgParsed = parseCssColor(fgInput, gamut);
  const bgParsed = parseCssColor(bgInput, gamut);
  const originalHex = fgParsed.hex.toLowerCase();
  const backgroundHex = bgParsed.hex.toLowerCase();
  const initial = apcaContrast(originalHex, backgroundHex);

  if (initial.abs >= targetMinLc) {
    return {
      originalHex,
      fixedHex: originalHex,
      backgroundHex,
      originalLc: initial.abs,
      fixedLc: initial.abs,
      targetMinLc,
      deltaL: 0,
      direction: 'unchanged',
      changed: false,
      achieved: true
    };
  }

  const [l0, c0, h0Raw] = fgParsed.oklch;
  const h0 = Number.isFinite(h0Raw) ? h0Raw : 0;

  const evalL = (l: number): { hex: string; abs: number } => {
    const color = makeColor(l, c0, h0, gamut);
    return { hex: color.hex.toLowerCase(), abs: apcaContrast(color.hex, backgroundHex).abs };
  };

  // Search darker: [0, l0] — look for highest L <= l0 meeting targetMinLc
  let darkerCandidate: { l: number; hex: string; abs: number } | null = null;
  const darkest = evalL(0);
  if (darkest.abs >= targetMinLc) {
    let lo = 0;
    let hi = l0;
    let best = { l: 0, hex: darkest.hex, abs: darkest.abs };
    for (let step = 0; step < 24; step += 1) {
      const mid = (lo + hi) / 2;
      const sample = evalL(mid);
      if (sample.abs >= targetMinLc) {
        best = { l: mid, hex: sample.hex, abs: sample.abs };
        lo = mid;
      } else {
        hi = mid;
      }
    }
    darkerCandidate = best;
  }

  // Search lighter: [l0, 1] — look for lowest L >= l0 meeting targetMinLc
  let lighterCandidate: { l: number; hex: string; abs: number } | null = null;
  const lightest = evalL(1);
  if (lightest.abs >= targetMinLc) {
    let lo = l0;
    let hi = 1;
    let best = { l: 1, hex: lightest.hex, abs: lightest.abs };
    for (let step = 0; step < 24; step += 1) {
      const mid = (lo + hi) / 2;
      const sample = evalL(mid);
      if (sample.abs >= targetMinLc) {
        best = { l: mid, hex: sample.hex, abs: sample.abs };
        hi = mid;
      } else {
        lo = mid;
      }
    }
    lighterCandidate = best;
  }

  let chosen: { l: number; hex: string; abs: number; direction: 'darker' | 'lighter'; achieved: boolean };

  if (darkerCandidate && lighterCandidate) {
    if (preferDirection === 'darker') {
      chosen = { ...darkerCandidate, direction: 'darker', achieved: true };
    } else if (preferDirection === 'lighter') {
      chosen = { ...lighterCandidate, direction: 'lighter', achieved: true };
    } else {
      const darkDist = Math.abs(l0 - darkerCandidate.l);
      const lightDist = Math.abs(lighterCandidate.l - l0);
      chosen =
        darkDist <= lightDist
          ? { ...darkerCandidate, direction: 'darker', achieved: true }
          : { ...lighterCandidate, direction: 'lighter', achieved: true };
    }
  } else if (darkerCandidate) {
    chosen = { ...darkerCandidate, direction: 'darker', achieved: true };
  } else if (lighterCandidate) {
    chosen = { ...lighterCandidate, direction: 'lighter', achieved: true };
  } else {
    // Target unreachable on this background; choose highest-contrast extreme
    chosen =
      darkest.abs >= lightest.abs
        ? { l: 0, hex: darkest.hex, abs: darkest.abs, direction: 'darker', achieved: false }
        : { l: 1, hex: lightest.hex, abs: lightest.abs, direction: 'lighter', achieved: false };
  }

  return {
    originalHex,
    fixedHex: chosen.hex,
    backgroundHex,
    originalLc: initial.abs,
    fixedLc: chosen.abs,
    targetMinLc,
    deltaL: round(chosen.l - l0, 4),
    direction: chosen.direction,
    changed: chosen.hex !== originalHex,
    achieved: chosen.achieved
  };
}

export function fmtOklch(L: number, C: number, H: number): string {
  return `oklch(${round(L, 3)} ${round(C, 4)} ${Math.round(H)})`;
}

export function makeColor(L: number, C: number, H: number, gamut: Gamut = 'srgb'): ColorResult {
  const [cl, cc, ch] = gamutClip(L, C, H, gamut);
  const css =
    gamut === 'srgb'
      ? oklchToHex(cl, cc, ch)
      : new Color('oklch', [cl, cc, ch])
          .toGamut({ space: gamutSpace(gamut), method: 'css' })
          .to(gamutSpace(gamut))
          .toString({ format: 'color' });
  return {
    oklch: fmtOklch(cl, cc, ch),
    hex: oklchToHex(cl, cc, ch),
    css,
    l: cl,
    c: cc,
    h: ch,
    gamut
  };
}
