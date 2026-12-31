import { describe, expect, it } from 'vitest';

import { handleMcpMessage, runCli, type CliIO } from '../cli.ts';
import { formatRenderedCheckReport, selectCrawledRoutes, summarizeRenderedChecks } from './rendered-check.ts';

function createMemoryIo(files: Record<string, string> = {}): {
  io: CliIO;
  stdout: string[];
  stderr: string[];
  written: Record<string, string>;
} {
  const store: Record<string, string> = { ...files };
  const written: Record<string, string> = {};
  const stdout: string[] = [];
  const stderr: string[] = [];

  const io: CliIO = {
    cwd: '/workspace',
    executableName: 'dk',
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    readFile: (filePath) => {
      const normalized = filePath.replace(/^\/workspace\//, '');
      if (normalized in store) return Promise.resolve(store[normalized]);
      if (filePath in store) return Promise.resolve(store[filePath]);
      return Promise.reject(new Error(`ENOENT: ${filePath}`));
    },
    readStdin: () => Promise.resolve(''),
    writeFile: (filePath, content) => {
      const normalized = filePath.replace(/^\/workspace\//, '');
      store[normalized] = content;
      written[normalized] = content;
      return Promise.resolve();
    }
  };

  return { io, stdout, stderr, written };
}

describe('Ecosystem CLI commands (init --ai, add, import, figma, css-bundle, rendered-check)', () => {
  it('scaffolds project + AI onboarding files with dk init --ai', async () => {
    const { io, written, stdout } = createMemoryIo();
    const code = await runCli(['init', '--name', 'Apollo', '--seed', '#295dff', '--ai'], io);
    expect(code).toBe(0);
    expect(written['dk.project.json']).toBeTruthy();
    expect(written['.mcp.json']).toContain('@dkcli/cli');
    expect(written['.agents/skills/designkit/SKILL.md']).toContain('Apollo');
    expect(written['.cursor/rules/designkit.mdc']).toContain('dk.project.json');
    expect(stdout.join('\n')).toContain('AI onboarding files');
  });

  it('scaffolds expressive archetype presets (swiss, brutalist, terminal, synth, editorial, botanical) with DNA tokens', async () => {
    for (const preset of ['swiss', 'brutalist', 'editorial', 'terminal', 'synth', 'botanical'] as const) {
      const { io, written } = createMemoryIo();
      const code = await runCli(['init', `--preset=${preset}`, '--output', `${preset}.json`], io);
      expect(code).toBe(0);
      const parsed = JSON.parse(written[`${preset}.json`]) as {
        theme: { seed: { shape?: string; elevation?: string; typography?: string; surfaceChroma?: string } };
      };
      expect(parsed.theme.seed.shape).toBeTruthy();
      expect(parsed.theme.seed.elevation).toBeTruthy();
      expect(parsed.theme.seed.typography).toBeTruthy();
      expect(parsed.theme.seed.surfaceChroma).toBeTruthy();
    }
  });

  it('imports messy CSS and writes repaired CSS + dk.project.json', async () => {
    const { io, written, stdout } = createMemoryIo({
      'legacy.css': '.box { background: color-mix(in oklch, white 88%, #eef4ff); color: #94a3b8; font-size: 16px; }'
    });
    const code = await runCli(
      ['import', 'legacy.css', '--output', 'dk.project.json', '--fix-out', 'fixed.css'],
      io
    );
    expect(code).toBe(0);
    expect(written['dk.project.json']).toContain('"schemaVersion": 1');
    expect(written['fixed.css']).toContain('var(--color-surface-container');
    expect(stdout.join('\n')).toContain('Dark-mode hazards: 1 -> 0');
  });

  it('adds React, Svelte, and HTML components with standalone CSS bundle via dk add', async () => {
    const { io, written } = createMemoryIo();
    expect(await runCli(['init', '--seed', '#295dff'], io)).toBe(0);

    expect(await runCli(['add', 'button,badge', '--framework', 'react', '--out', 'ui'], io)).toBe(0);
    expect(written['ui/Button.tsx']).toContain('export function Button');
    expect(written['ui/Badge.tsx']).toContain('export function Badge');
    expect(written['ui/dk-components.css']).toContain('prefers-contrast: more');
    expect(written['ui/dk-components.css']).toContain('[data-density="compact"]');

    expect(await runCli(['add', 'button', '--framework', 'svelte', '--out', 'ui-svelte'], io)).toBe(0);
    expect(written['ui-svelte/Button.svelte']).toContain('$props()');
  });

  it('supports bidirectional dk figma push and pull diff', async () => {
    const { io, written, stdout } = createMemoryIo();
    expect(await runCli(['init', '--seed', '#295dff'], io)).toBe(0);

    expect(await runCli(['build', '--format=figma', '--dark', '--output', 'figma-export.json'], io)).toBe(0);
    expect(await runCli(['figma', 'push', '--output', 'figma-rest.json', '--format=text'], io)).toBe(0);
    expect(written['figma-rest.json']).toContain('"variableCollections"');

    const pullCode = await runCli(['figma', 'pull', 'figma-export.json', '--format=json'], io);
    expect(pullCode).toBe(0);
    expect(stdout.at(-1)).toContain('"collectionName"');
  });

  it('emits standalone css-bundle via dk build --format=css-bundle', async () => {
    const { io, stdout } = createMemoryIo();
    expect(await runCli(['init', '--seed', '#295dff'], io)).toBe(0);
    const code = await runCli(['build', '--format=css-bundle', '--name=button'], io);
    expect(code).toBe(0);
    const out = stdout.at(-1) ?? '';
    expect(out).toContain('DesignKit Standalone CSS Bundle');
    expect(out).toContain('@media (prefers-contrast: more)');
    expect(out).toContain('[data-density="spacious"]');
    expect(out).toContain('.dk-container');
  });

  it('formats rendered check reports in text, json, markdown, and github formats', () => {
    const report = summarizeRenderedChecks('http://127.0.0.1:4174', 'Chrome 160', [
      {
        route: '/layout',
        mode: 'dark',
        viewport: { width: 1440, height: 960 },
        forcedColors: false,
        reducedMotion: false,
        zoom: 100,
        status: 200,
        overflowPx: 0,
        findings: [],
        pass: true
      },
      {
        route: '/broken',
        mode: 'dark',
        viewport: { width: 375, height: 812 },
        forcedColors: false,
        reducedMotion: false,
        zoom: 100,
        status: 200,
        overflowPx: 14,
        findings: [{ kind: 'overflow', severity: 'fail', message: 'Horizontal overflow +14px' }],
        pass: false
      }
    ]);

    expect(report.summary.pass).toBe(false);
    expect(formatRenderedCheckReport(report, 'markdown')).toContain('## DesignKit Rendered Check FAILED');
    expect(formatRenderedCheckReport(report, 'github')).toContain('::error title=DesignKit Rendered');
    expect(formatRenderedCheckReport(report, 'text')).toContain('Overall: FAIL');
    const parsedJson = JSON.parse(formatRenderedCheckReport(report, 'json')) as { summary: { failedChecks: number } };
    expect(parsedJson.summary.failedChecks).toBe(1);

    const crawled = selectCrawledRoutes(
      ['/'],
      [
        '/components',
        '/components/badge',
        '/components/button',
        '/components/dialog',
        '/components/table',
        '/components/tabs',
        '/audit',
        '/api/health',
        '/logo.png'
      ],
      6
    );
    expect(crawled).toContain('/');
    expect(crawled).toContain('/components');
    expect(crawled).toContain('/audit');
    expect(crawled).not.toContain('/api/health');
    expect(crawled).not.toContain('/logo.png');
    expect(crawled.length).toBeLessThanOrEqual(6);
    expect(crawled.filter((r) => r.startsWith('/components/')).length).toBe(3);
  });

  it('exposes dk_import_css, dk_figma_sync, and dk_add_component over MCP', async () => {
    const importResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: {
        name: 'dk_import_css',
        arguments: { css: '.card { background: color-mix(in oklch, white 90%, #eef); color: #aaa; }' }
      }
    });
    expect((importResp?.result as { isError: boolean }).isError).toBe(false);

    const addResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'dk_add_component',
        arguments: { component: 'button', framework: 'react', color: '#295dff' }
      }
    });
    expect((addResp?.result as { isError: boolean }).isError).toBe(false);

    const figmaResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'dk_figma_sync',
        arguments: { action: 'push', color: '#295dff' }
      }
    });
    expect((figmaResp?.result as { isError: boolean }).isError).toBe(false);
  });
});
