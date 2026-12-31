import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  type ColorResult,
  type ColorSpace,
  type CvdModel,
  type DesignDocument,
  type EngineMode,
  type FluidScaleStep,
  type Frame,
  type Gamut,
  type ImportanceMode,
  type LayoutItem,
  type Rect,
  type ScaleStep,
  type WhiteSpaceMode
} from '@dkcli/core';

import { isRecord, readJsonResponse } from '../../json-boundary.ts';

export type OutputFormat =
  | 'css'
  | 'css-bundle'
  | 'diff'
  | 'json'
  | 'tailwind'
  | 'dtcg'
  | 'ts'
  | 'figma'
  | 'html'
  | 'markdown'
  | 'github'
  | 'text';
export type ProofCommandResult = { output: string; pass: boolean; reasons: string[] };
export type FlagValue = string | boolean;
export type FlagMap = Record<string, FlagValue>;

export type ParsedArgs = {
  command: string | null;
  flags: FlagMap;
  positional: string[];
};

export type CliIO = {
  cwd: string;
  executableName: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  readFile: (filePath: string) => Promise<string>;
  readStdin: () => Promise<string>;
  writeFile?: (filePath: string, content: string) => Promise<void>;
  fetch?: typeof fetch;
  getEnv?: (name: string) => string | undefined;
};

export type RuntimeDescriptor = {
  source: 'local' | 'remote';
  baseUrl?: string;
  reason?: string;
};

export type FlowSpec = {
  leadWidthPx: number;
  leadLines: number;
  bodyWidthPx: number;
};

export const OPTICAL_TYPES = ['icon', 'text', 'circle', 'button', 'card'] as const;

export const BOOLEAN_FLAGS = new Set([
  'help',
  'h',
  'json',
  'tailwind',
  'dtcg',
  'stdin',
  'fluid',
  'audit',
  'refine',
  'publish',
  'all',
  'strict',
  'force',
  'dark',
  'oklch-fallback',
  'fix',
  'write',
  'components',
  'watch',
  'once'
]);

export const DEFAULT_PROJECT_FILENAMES = ['dk.project.json', '.dkproject.json'] as const;

export class CliError extends Error {
  helpCommand?: string;

  constructor(message: string, helpCommand?: string) {
    super(message);
    this.name = 'CliError';
    this.helpCommand = helpCommand;
  }
}

export function fail(message: string, helpCommand?: string): never {
  throw new CliError(message, helpCommand);
}

export function writeLine(write: (text: string) => void, text: string): void {
  write(text.endsWith('\n') ? text : `${text}\n`);
}

export async function readAllStdin(): Promise<string> {
  let content = '';
  for await (const chunk of process.stdin) {
    content += String(chunk);
  }
  return content;
}

export function createNodeIO(): CliIO {
  const scriptPath = process.argv[1] ?? 'dk';
  const executableName = path.parse(scriptPath).name || 'dk';

  return {
    cwd: process.cwd(),
    executableName,
    stdout: (text) => {
      writeLine((value) => {
        process.stdout.write(value);
      }, text);
    },
    stderr: (text) => {
      writeLine((value) => {
        process.stderr.write(value);
      }, text);
    },
    readFile: (filePath) => readFile(filePath, 'utf8'),
    writeFile: (filePath, content) => writeFile(filePath, content, 'utf8'),
    readStdin: readAllStdin,
    fetch: (input, init) => fetch(input, init),
    getEnv: (name) => process.env[name]
  };
}

export function parseArgs(argv: string[]): ParsedArgs {
  const flags: FlagMap = {};
  const positional: string[] = [];
  let command: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--') {
      positional.push(...argv.slice(index + 1));
      break;
    }

    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
        continue;
      }

      const key = arg.slice(2);
      const next = argv.at(index + 1);
      if (!BOOLEAN_FLAGS.has(key) && next !== undefined && !next.startsWith('-')) {
        flags[key] = next;
        index += 1;
      } else {
        flags[key] = true;
      }
      continue;
    }

    if (arg === '-h') {
      flags.h = true;
      continue;
    }

    if (!command) {
      command = arg;
    } else {
      positional.push(arg);
    }
  }

  if (flags.json) {
    flags.format = 'json';
  }
  if (flags.tailwind) {
    flags.format = 'tailwind';
  }
  if (flags.dtcg) {
    flags.format = 'dtcg';
  }

  return { command, flags, positional };
}

export function getStringFlag(flags: FlagMap, name: string): string | undefined {
  const value = flags[name] as FlagValue | undefined;
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    fail(`Option --${name} requires a value.`, name);
  }
  return value;
}

export function getNumberFlag(flags: FlagMap, name: string, fallback: number, helpCommand: string): number {
  const value = getStringFlag(flags, name);
  if (value === undefined) {
    return fallback;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    fail(`Option --${name} requires a finite number. Received "${value}".`, helpCommand);
  }
  return number;
}

export function getIntegerFlag(flags: FlagMap, name: string, fallback: number, helpCommand: string): number {
  const value = getNumberFlag(flags, name, fallback, helpCommand);
  if (!Number.isInteger(value)) fail(`Option --${name} requires an integer.`, helpCommand);
  return value;
}

export function resolveFormat(
  flags: FlagMap,
  defaultFormat: OutputFormat,
  supported: OutputFormat[],
  helpCommand: string
): OutputFormat {
  const format = (getStringFlag(flags, 'format') as OutputFormat | undefined) ?? defaultFormat;
  if (!supported.includes(format)) {
    fail(
      `Unsupported format "${format}" for dk ${helpCommand}. Supported formats: ${supported.join(', ')}.`,
      helpCommand
    );
  }
  return format;
}

export function normalizeHex(value: string, label: string, helpCommand: string): string {
  const normalized = value.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(normalized)) {
    fail(`${label} must be a 3- or 6-digit hex color. Received "${value}".`, helpCommand);
  }
  return `#${normalized.length === 3 ? normalized.replace(/(.)/g, '$1$1') : normalized}`.toLowerCase();
}

export function parseDimension(value: string, helpCommand: string): Frame {
  const match = value.match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i);
  if (!match) {
    fail(`Frame must use WIDTHxHEIGHT syntax. Received "${value}".`, helpCommand);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

export function safePad(value: string, width: number): string {
  return value.padEnd(width, ' ');
}

export function renderPaletteLine(name: string, value: string | ColorResult, prefix: string): string {
  if (typeof value === 'string') {
    return `  --${prefix}-${name}: ${value};`;
  }
  return `  --${prefix}-${name}: ${value.oklch}; /* ${value.hex} */`;
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export async function readTextFile(io: CliIO, filePath: string): Promise<string> {
  return io.readFile(path.resolve(io.cwd, filePath));
}

export async function readJsonFile(io: CliIO, filePath: string, helpCommand: string): Promise<unknown> {
  const raw = await readTextFile(io, filePath);
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    fail(
      `Could not parse JSON from ${filePath}: ${error instanceof Error ? error.message : 'unknown error'}.`,
      helpCommand
    );
  }
}

export async function discoverProjectFile(io: CliIO): Promise<string | undefined> {
  for (const candidate of DEFAULT_PROJECT_FILENAMES) {
    const resolved = path.resolve(io.cwd, candidate);
    try {
      await io.readFile(resolved);
      return candidate;
    } catch {
      // Try next default filename.
    }
  }
  return undefined;
}

export function resolveRuntimeBaseUrl(flags: FlagMap, io: CliIO): string | undefined {
  return (
    getStringFlag(flags, 'runtime-url') ??
    io.getEnv?.('DK_RUNTIME_URL') ??
    process.env.DK_RUNTIME_URL
  );
}

export function describeRuntime(runtime: RuntimeDescriptor): string {
  if (runtime.source === 'remote') {
    return `runtime remote ${runtime.baseUrl ?? ''}`.trimEnd();
  }
  return runtime.reason ? `runtime local (${runtime.reason})` : 'runtime local';
}

export function localRuntime(mode: ImportanceMode): RuntimeDescriptor {
  if (mode === 'heuristic') {
    return { source: 'local' };
  }
  return {
    source: 'local',
    reason: 'No runtime URL configured. Using local heuristic analysis.'
  };
}

export async function postRuntimeJson<T>(
  io: CliIO,
  baseUrl: string,
  endpoint: string,
  payload: unknown,
  helpCommand: string
): Promise<T> {
  const fetchImpl = io.fetch ?? fetch;

  let url: string;
  try {
    url = new URL(endpoint, baseUrl).toString();
  } catch {
    fail(`Invalid runtime URL "${baseUrl}".`, helpCommand);
  }

  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const message = await response.text().catch(() => '');
    fail(
      `Runtime request to ${url} failed with ${response.status}${message ? `: ${message}` : '.'}`,
      helpCommand
    );
  }

  return readJsonResponse(response, `Runtime response from ${url}`, (value): value is T => isRecord(value));
}

export function parseRects(input: unknown, helpCommand: string): Rect[] {
  const candidate =
    Array.isArray(input) ? input : input && typeof input === 'object' && 'rects' in input ? input.rects : undefined;
  if (!Array.isArray(candidate)) {
    fail('Rect input must be a JSON array or an object with a "rects" array.', helpCommand);
  }
  return candidate.map((item, index) => {
    if (!item || typeof item !== 'object') {
      fail(`Rect ${index + 1} must be an object.`, helpCommand);
    }
    const rect = item as Record<string, unknown>;
    const values = ['x', 'y', 'width', 'height'].map((key) => Number(rect[key]));
    if (values.some((value) => !Number.isFinite(value))) {
      fail(`Rect ${index + 1} must include numeric x, y, width, and height fields.`, helpCommand);
    }
    return {
      id: typeof rect.id === 'string' ? rect.id : `rect-${index + 1}`,
      x: values[0],
      y: values[1],
      width: values[2],
      height: values[3]
    };
  });
}

export function parseEngineMode(flags: FlagMap, helpCommand: string): EngineMode {
  const engine = (getStringFlag(flags, 'engine') ?? 'auto') as EngineMode;
  if (!['basic', 'advanced', 'auto'].includes(engine)) {
    fail(`Unknown engine "${engine}".`, helpCommand);
  }
  return engine;
}

export function parseWhiteSpaceMode(flags: FlagMap, helpCommand: string): WhiteSpaceMode {
  const whiteSpace = getStringFlag(flags, 'white-space') ?? 'normal';
  if (whiteSpace !== 'normal' && whiteSpace !== 'pre-wrap') {
    fail(`Unknown white-space mode "${whiteSpace}".`, helpCommand);
  }
  return whiteSpace;
}

export function parseFlowSpec(flags: FlagMap, helpCommand: string): FlowSpec | undefined {
  const value = getStringFlag(flags, 'flow');
  if (value === undefined) {
    return undefined;
  }

  const match = value.match(/^(\d+(?:\.\d+)?)x(\d+)x(\d+(?:\.\d+)?)$/i);
  if (!match) {
    fail(`Option --flow requires LEAD_WIDTHxLEAD_LINESxBODY_WIDTH syntax. Received "${value}".`, helpCommand);
  }

  const leadWidthPx = Number(match[1]);
  const leadLines = Number(match[2]);
  const bodyWidthPx = Number(match[3]);
  if (!Number.isFinite(leadWidthPx) || !Number.isFinite(bodyWidthPx) || !Number.isFinite(leadLines)) {
    fail(`Option --flow requires numeric values. Received "${value}".`, helpCommand);
  }
  if (leadWidthPx <= 0 || bodyWidthPx <= 0 || leadLines < 1) {
    fail(`Option --flow requires positive widths and at least one lead line. Received "${value}".`, helpCommand);
  }

  return {
    leadWidthPx,
    leadLines: Math.round(leadLines),
    bodyWidthPx
  };
}

export function parseGamut(flags: FlagMap, helpCommand: string): Gamut {
  const gamut = getStringFlag(flags, 'gamut') ?? 'srgb';
  if (gamut !== 'srgb' && gamut !== 'p3' && gamut !== 'hdr') {
    fail(`Unknown gamut "${gamut}".`, helpCommand);
  }
  return gamut;
}

export function parseColorSpaceFlag(flags: FlagMap, helpCommand: string): ColorSpace {
  const space = getStringFlag(flags, 'space') ?? 'oklch';
  if (space !== 'oklch' && space !== 'cam16-ucs' && space !== 'jzazbz') {
    fail(`Unknown color space "${space}".`, helpCommand);
  }
  return space;
}

export function parseCvdModel(flags: FlagMap, helpCommand: string): CvdModel {
  const model = getStringFlag(flags, 'cvd-model') ?? 'simple';
  if (model !== 'simple' && model !== 'machado') {
    fail(`Unknown CVD model "${model}".`, helpCommand);
  }
  return model;
}

export function parseDesignDocument(input: unknown, helpCommand: string): DesignDocument {
  if (!isRecord(input) || !isRecord(input.frame) || !Array.isArray(input.elements)) {
    fail('Expected a DesignDocument JSON object with frame and elements.', helpCommand);
  }
  return input as DesignDocument;
}

export function parseLayoutItems(input: unknown, helpCommand: string): LayoutItem[] {
  if (!Array.isArray(input)) {
    fail('Expected a JSON array of layout items.', helpCommand);
  }
  return input.map((item, index) => {
    if (!item || typeof item !== 'object') {
      fail(`Layout item at index ${index} must be an object.`, helpCommand);
    }
    const candidate = item as Record<string, unknown>;
    const min = Number(candidate.min);
    const preferred = Number(candidate.preferred);
    const max = candidate.max === undefined ? undefined : Number(candidate.max);
    const grow = candidate.grow === undefined ? undefined : Number(candidate.grow);
    const shrink = candidate.shrink === undefined ? undefined : Number(candidate.shrink);
    const priority = candidate.priority === undefined ? undefined : Number(candidate.priority);
    if (!Number.isFinite(min) || !Number.isFinite(preferred)) {
      fail(`Layout item at index ${index} requires numeric min and preferred values.`, helpCommand);
    }
    return {
      id: typeof candidate.id === 'string' ? candidate.id : `item-${index + 1}`,
      min,
      preferred,
      max: max !== undefined && Number.isFinite(max) ? max : undefined,
      grow: grow !== undefined && Number.isFinite(grow) ? grow : undefined,
      shrink: shrink !== undefined && Number.isFinite(shrink) ? shrink : undefined,
      priority: priority !== undefined && Number.isFinite(priority) ? priority : undefined
    };
  });
}

export function parseColorList(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function describeCollisions(collisions: Array<{ left: string; right: string; deltaE: number }>): string[] {
  if (collisions.length === 0) {
    return ['none'];
  }
  return collisions.map((collision) => `${collision.left} vs ${collision.right} (ΔE ${collision.deltaE})`);
}

export function describeScaleRows(scale: ScaleStep[] | FluidScaleStep[], fluid: boolean): string[] {
  const maxToken = Math.max(...scale.map((step) => step.token.length));
  return scale.map((step) => {
    if (fluid && 'pxMin' in step) {
      return `  ${safePad(step.token, maxToken)}: ${step.value}; /* ${step.pxMin} px to ${step.pxMax} px */`;
    }
    return `  ${safePad(step.token, maxToken)}: ${step.value.padStart(10)}; /* ${step.px} px */`;
  });
}
