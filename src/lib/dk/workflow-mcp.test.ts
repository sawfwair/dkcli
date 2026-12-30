import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import {
  handleMcpMessage,
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_TOOLS,
  runCli,
  runMcpStdioServer,
  type CliIO
} from './cli.ts';

function makeVirtualIo(initialFiles: Record<string, string> = {}): {
  files: Map<string, string>;
  io: CliIO;
  readonly stdout: string;
  readonly stderr: string;
} {
  const files = new Map<string, string>(Object.entries(initialFiles));
  let stdout = '';
  let stderr = '';
  return {
    files,
    io: {
      cwd: '/virtual',
      executableName: 'dk',
      stdout: (text: string) => {
        stdout += `${text}\n`;
      },
      stderr: (text: string) => {
        stderr += `${text}\n`;
      },
      readFile: (filePath: string) => {
        const content = files.get(filePath);
        if (content === undefined) {
          return Promise.reject(new Error(`ENOENT: ${filePath}`));
        }
        return Promise.resolve(content);
      },
      writeFile: (filePath: string, content: string) => {
        files.set(filePath, content);
        return Promise.resolve();
      },
      readStdin: () => Promise.resolve(''),
      getEnv: () => undefined
    },
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    }
  };
}

describe('project workflow commands (init, build, check)', () => {
  it('scaffolds a valid project with dk init and protects against accidental overwrites', async () => {
    const env = makeVirtualIo();
    const code = await runCli(['init', '--name', 'Apollo', '--seed', '#D96F32', '--json'], env.io);
    expect(code).toBe(0);
    const created = JSON.parse(env.stdout) as { id: string; revision: number; theme: { name: string; seed: { color: string } } };
    expect(created.id).toBe('apollo');
    expect(created.revision).toBe(1);
    expect(created.theme.name).toBe('Apollo');
    expect(created.theme.seed.color).toBe('#d96f32');
    expect(env.files.has('/virtual/dk.project.json')).toBe(true);

    // Refuses overwrite without --force
    const duplicate = makeVirtualIo({ '/virtual/dk.project.json': env.files.get('/virtual/dk.project.json')! });
    expect(await runCli(['init', '--name', 'Apollo'], duplicate.io)).toBe(1);
    expect(duplicate.stderr).toContain('already exists');

    // Allows overwrite with --force
    const forced = makeVirtualIo({ '/virtual/dk.project.json': env.files.get('/virtual/dk.project.json')! });
    expect(await runCli(['init', '--name', 'Apollo 2', '--force'], forced.io)).toBe(0);
    expect(forced.stdout).toContain('Created dk.project.json');
  });

  it('auto-discovers dk.project.json and emits CSS, Tailwind v4, DTCG, and JSON via dk build', async () => {
    const env = makeVirtualIo();
    expect(await runCli(['init', '--name', 'Northstar', '--seed', '#295dff'], env.io)).toBe(0);
    const projectFile = env.files.get('/virtual/dk.project.json')!;

    const cssEnv = makeVirtualIo({ '/virtual/dk.project.json': projectFile });
    expect(await runCli(['build', '--dark', '--dark-mode=light-dark', '--color-format=oklch', '--output=tokens.css'], cssEnv.io)).toBe(0);
    expect(cssEnv.stdout).toContain('color-scheme: light dark;');
    expect(cssEnv.stdout).toContain('light-dark(oklch(');
    expect(cssEnv.files.get('/virtual/tokens.css')).toContain('--color-primary-500:');

    const twEnv = makeVirtualIo({ '/virtual/dk.project.json': projectFile });
    expect(await runCli(['build', '--tailwind', '--dark'], twEnv.io)).toBe(0);
    expect(twEnv.stdout).toContain('@theme {');
    expect(twEnv.stdout).toContain('[data-theme="dark"] {');

    const dtcgEnv = makeVirtualIo({ '/virtual/dk.project.json': projectFile });
    expect(await runCli(['build', '--dtcg'], dtcgEnv.io)).toBe(0);
    const dtcg = JSON.parse(dtcgEnv.stdout) as { color: { $type: string } };
    expect(dtcg.color.$type).toBe('color');
  });

  it('verifies a project and optional CSS audit in one command with dk check', async () => {
    const initEnv = makeVirtualIo();
    expect(await runCli(['init', '--name', 'CheckApp', '--seed', '#295dff'], initEnv.io)).toBe(0);
    const projectFile = initEnv.files.get('/virtual/dk.project.json')!;

    const passEnv = makeVirtualIo({
      '/virtual/dk.project.json': projectFile,
      '/virtual/app.css': ':root { --ink: #111111; --bg: #ffffff; } .card { color: var(--ink); background: var(--bg); font-size: 16px; }'
    });
    expect(await runCli(['check', '--css=app.css', '--json'], passEnv.io)).toBe(0);
    const report = JSON.parse(passEnv.stdout) as { pass: boolean; cssAudit: { pass: boolean; overall: number } };
    expect(report.cssAudit.pass).toBe(true);
    expect(report.cssAudit.overall).toBeGreaterThan(0);

    const failEnv = makeVirtualIo({
      '/virtual/dk.project.json': projectFile,
      '/virtual/bad.css': '.card { color: #bbbbbb; background: #ffffff; font-size: 16px; }'
    });
    expect(await runCli(['check', '--css=bad.css', '--strict', '--json'], failEnv.io)).toBe(1);
    const failed = JSON.parse(failEnv.stdout) as { pass: boolean; cssAudit: { pass: boolean } };
    expect(failed.cssAudit.pass).toBe(false);
    expect(failed.pass).toBe(false);
  });

  it('auto-fixes failing APCA contrast via dk audit --fix and --write', async () => {
    const css = ':root { --fg: #aaaaaa; } .card { color: var(--fg); background: #ffffff; font-size: 16px; }';
    const env = makeVirtualIo({ '/virtual/app.css': css });
    expect(await runCli(['audit', '--css=app.css', '--fix', '--write', '--strict', '--json'], env.io)).toBe(0);
    const out = JSON.parse(env.stdout) as { fixes: Array<{ fixedLc: number }>; verification: { pass: boolean } };
    expect(out.fixes).toHaveLength(1);
    expect(out.fixes[0].fixedLc).toBeGreaterThanOrEqual(75);
    expect(out.verification.pass).toBe(true);
    expect(env.files.get('/virtual/app.css')).not.toContain('#aaaaaa');

    const textEnv = makeVirtualIo({ '/virtual/app.css': css });
    expect(await runCli(['audit', '--css=app.css', '--fix', '--format=text'], textEnv.io)).toBe(0);
    expect(textEnv.stdout).toContain('Contrast auto-fix: 1 fix');
  });

  it('diffs two theme projects with dk diff and generates an interactive HTML specimen with dk preview', async () => {
    const initA = makeVirtualIo();
    expect(await runCli(['init', '--name', 'Theme A', '--seed', '#295dff', '--output=a.json'], initA.io)).toBe(0);
    const initB = makeVirtualIo();
    expect(await runCli(['init', '--name', 'Theme B', '--seed', '#d96f32', '--output=b.json'], initB.io)).toBe(0);

    const diffEnv = makeVirtualIo({
      '/virtual/a.json': initA.files.get('/virtual/a.json')!,
      '/virtual/b.json': initB.files.get('/virtual/b.json')!
    });
    expect(await runCli(['diff', 'a.json', 'b.json', '--format=markdown'], diffEnv.io)).toBe(0);
    expect(diffEnv.stdout).toContain('## Theme diff: Theme A -> Theme B');
    expect(diffEnv.stdout).toContain('### Semantic APCA contrast');

    const previewEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!
    });
    expect(await runCli(['preview', '--output=specimen.html'], previewEnv.io)).toBe(0);
    expect(previewEnv.stdout).toContain('Wrote interactive specimen to specimen.html');
    expect(previewEnv.files.get('/virtual/specimen.html')).toContain('<!doctype html>');

    const tsEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!
    });
    expect(await runCli(['build', '--format=ts', '--export-name=northstar'], tsEnv.io)).toBe(0);
    expect(tsEnv.stdout).toContain('export const northstar =');
    expect(tsEnv.stdout).toContain('} as const;');

    const figmaEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!
    });
    expect(await runCli(['build', '--format=figma', '--dark'], figmaEnv.io)).toBe(0);
    const figmaParsed = JSON.parse(figmaEnv.stdout) as { modes: unknown[]; variables: unknown[] };
    expect(figmaParsed.modes).toHaveLength(2);
    expect(figmaParsed.variables.length).toBeGreaterThan(20);

    const compEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!
    });
    expect(await runCli(['build', '--format=css', '--components', '--name=button'], compEnv.io)).toBe(0);
    expect(compEnv.stdout).toContain('[data-dk="button"]');

    const ghCheckEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!,
      '/virtual/app.css': '.bad { color: #bbbbbb; background: #ffffff; font-size: 16px; }'
    });
    expect(await runCli(['check', '--css=app.css', '--format=github', '--strict'], ghCheckEnv.io)).toBe(1);
    expect(ghCheckEnv.stdout).toContain('::error file=app.css,title=DesignKit CSS Audit::');
    expect(ghCheckEnv.stdout).toContain('::notice title=DesignKit Check Failed::');

    const ghDiffEnv = makeVirtualIo({
      '/virtual/a.json': initA.files.get('/virtual/a.json')!,
      '/virtual/b.json': initB.files.get('/virtual/b.json')!
    });
    expect(await runCli(['diff', 'a.json', 'b.json', '--format=github'], ghDiffEnv.io)).toBe(0);
    expect(ghDiffEnv.stdout).toContain('::notice title=DesignKit Theme Diff::');

    const watchEnv = makeVirtualIo({
      '/virtual/dk.project.json': initA.files.get('/virtual/a.json')!
    });
    expect(await runCli(['watch', '--once', '--format=tailwind', '--output=tokens.css'], watchEnv.io)).toBe(0);
    expect(watchEnv.stdout).toContain('built tailwind');
    expect(watchEnv.files.get('/virtual/tokens.css')).toContain('@theme {');
  });
});

describe('dk mcp server', () => {
  it('handles initialize, ping, tools/list, and unknown methods cleanly', async () => {
    const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init?.result).toMatchObject({ serverInfo: { name: 'dkcli' } });

    const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
    expect(ping?.result).toEqual({});

    const list = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect((list?.result as { tools: typeof MCP_TOOLS }).tools).toHaveLength(MCP_TOOLS.length);

    const notif = await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(notif).toBeNull();

    const missing = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'nonexistent/method' });
    expect(missing?.error?.code).toBe(-32601);
  });

  it('executes core DesignKit tools through tools/call', async () => {
    const contrast = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'dk_contrast', arguments: { foreground: '#111111', background: '#ffffff', fontSize: 16 } }
    });
    const contrastData = JSON.parse(
      (contrast?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { pass: boolean; abs: number };
    expect(contrastData.pass).toBe(true);
    expect(contrastData.abs).toBeGreaterThan(90);

    const theme = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'dk_theme', arguments: { color: '#295dff', format: 'tailwind', includeDark: true } }
    });
    const themeData = JSON.parse(
      (theme?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { format: string; output: string };
    expect(themeData.format).toBe('tailwind');
    expect(themeData.output).toContain('@theme {');

    const auditResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'dk_audit',
        arguments: { css: ':root { --fg: #111; } .a { color: var(--fg); background: #fff; font-size: 16px; }' }
      }
    });
    const auditData = JSON.parse(
      (auditResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { overall: number };
    expect(auditData.overall).toBeGreaterThan(0);

    const fixResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'dk_fix_contrast', arguments: { foreground: '#aaaaaa', background: '#ffffff', targetMinLc: 75 } }
    });
    const fixData = JSON.parse(
      (fixResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { achieved: boolean; fixedLc: number };
    expect(fixData.achieved).toBe(true);
    expect(fixData.fixedLc).toBeGreaterThanOrEqual(75);

    const diffResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'dk_diff_themes', arguments: { beforeColor: '#295dff', afterColor: '#d96f32', format: 'markdown' } }
    });
    const diffData = JSON.parse(
      (diffResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { formatted: string };
    expect(diffData.formatted).toContain('## Theme diff:');

    const specResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: { name: 'dk_specimen', arguments: { color: '#295dff', name: 'Agent Demo' } }
    });
    const specData = JSON.parse(
      (specResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { html: string };
    expect(specData.html).toContain('<!doctype html>');

    const tsThemeResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 16,
      method: 'tools/call',
      params: { name: 'dk_theme', arguments: { color: '#295dff', format: 'ts' } }
    });
    const tsThemeData = JSON.parse(
      (tsThemeResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { format: string; output: string };
    expect(tsThemeData.format).toBe('ts');
    expect(tsThemeData.output).toContain('as const');

    const compCssResp = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 17,
      method: 'tools/call',
      params: { name: 'dk_component_css', arguments: { component: 'button', color: '#295dff' } }
    });
    const compCssData = JSON.parse(
      (compCssResp?.result as { content: Array<{ text: string }> }).content[0].text
    ) as { components: string[]; css: string };
    expect(compCssData.components).toEqual(['button']);
    expect(compCssData.css).toContain('[data-dk="button"]');
  });

  it('exposes MCP resources and prompts for ratios, spring presets, harmonies, and workflows', async () => {
    const resList = await handleMcpMessage({ jsonrpc: '2.0', id: 20, method: 'resources/list' });
    expect((resList?.result as { resources: typeof MCP_RESOURCES }).resources).toHaveLength(MCP_RESOURCES.length);

    for (const res of MCP_RESOURCES) {
      const read = await handleMcpMessage({
        jsonrpc: '2.0',
        id: 21,
        method: 'resources/read',
        params: { uri: res.uri }
      });
      const contents = (read?.result as { contents: Array<{ uri: string; text: string }> }).contents;
      expect(contents[0].uri).toBe(res.uri);
      expect(Object.keys(JSON.parse(contents[0].text) as Record<string, unknown>).length).toBeGreaterThan(0);
    }

    const promptList = await handleMcpMessage({ jsonrpc: '2.0', id: 22, method: 'prompts/list' });
    expect((promptList?.result as { prompts: typeof MCP_PROMPTS }).prompts).toHaveLength(MCP_PROMPTS.length);

    const promptGet = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 23,
      method: 'prompts/get',
      params: { name: 'design-system-from-brand', arguments: { brandColor: '#295dff', targetFormat: 'tailwind' } }
    });
    const messages = (promptGet?.result as { messages: Array<{ content: { text: string } }> }).messages;
    expect(messages[0].content.text).toContain('#295dff');
  });

  it('speaks both Content-Length and newline-delimited JSON-RPC over stdio streams', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let received = '';
    output.on('data', (chunk: Buffer) => {
      received += chunk.toString('utf8');
    });

    const serverPromise = runMcpStdioServer(input, output);
    const msg1 = JSON.stringify({ jsonrpc: '2.0', id: 'a', method: 'ping' });
    input.write(`Content-Length: ${Buffer.byteLength(msg1, 'utf8')}\r\n\r\n${msg1}`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 'b', method: 'ping' })}\n`);
    input.end();

    await serverPromise;
    expect(received).toContain('Content-Length:');
    expect(received).toContain('"id":"a"');
    expect(received).toContain('"id":"b"');
  });
});
