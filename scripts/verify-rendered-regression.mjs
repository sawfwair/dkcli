import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const homeHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Regression Home</title>
  <style>
    html[data-theme="dark"] { background: #0b0c0e; color: #f8fafc; color-scheme: dark; }
    body { margin: 0; font-family: system-ui, sans-serif; padding: 24px; background: inherit; color: inherit; }
    a { display: inline-flex; align-items: center; min-height: 44px; color: #93c5fd; }
  </style>
</head>
<body>
  <main>
    <h1>Home</h1>
    <a href="/components/badge">Badge component</a>
  </main>
</body>
</html>`;

const brokenBadgeHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Broken Badge Regression</title>
  <style>
    html[data-theme="dark"] { background: #0b0c0e; color: #f8fafc; }
    body { margin: 0; font-family: system-ui, sans-serif; padding: 24px; background: inherit; color: inherit; }
    /* Exact /components/badge failure: dark label on dark canvas + white-on-white select */
    .bad-label { color: #1c1917; font-size: 14px; display: block; margin-bottom: 6px; }
    .bad-select { background: #fcf8f3; border: 1px solid #d6d3d1; padding: 10px 14px; min-height: 44px; min-width: 220px; color: inherit; }
    .no-focus-btn { background: #1e293b; color: #f8fafc; border: 1px solid #475569; padding: 10px 16px; min-height: 44px; outline: none; }
    .no-focus-btn:focus, .no-focus-btn:focus-visible { outline: none; box-shadow: none; }
    .stage { margin-top: 16px; padding: 24px; border-radius: 12px; background: #181a1f; color: #f8fafc; min-height: 100px; }
    .stage.linen-broken { background: #fcf8f3; color: #f8fafc; }
  </style>
</head>
<body>
  <main>
    <h1>Badge</h1>
    <button class="no-focus-btn" type="button">Trigger</button>
    <label>
      <span class="bad-label">Tone</span>
      <select class="bad-select" aria-label="Tone">
        <option value="danger" selected>danger</option>
        <option value="brand">brand</option>
      </select>
    </label>
    <label>
      <span style="display:block;margin-top:16px;color:#cbd5e1;">Design system</span>
      <select id="sys" aria-label="Design system" style="background:#181a1f;color:#f8fafc;min-height:44px;padding:8px 12px;">
        <option value="cobalt" selected>Cobalt</option>
        <option value="linen">Linen</option>
      </select>
    </label>
    <div id="stage" class="stage"><span>Beta</span></div>
    <script>
      document.getElementById('sys').addEventListener('change', (e) => {
        document.getElementById('stage').classList.toggle('linen-broken', e.target.value === 'linen');
      });
    </script>
  </main>
</body>
</html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  if (req.url === '/components/badge') {
    res.end(brokenBadgeHtml);
  } else {
    res.end(homeHtml);
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const url = `http://127.0.0.1:${port}`;

try {
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      '/Users/nerd/projects/dkcli/dist/bin/dk.js',
      'check',
      '--rendered',
      `--url=${url}`,
      '--crawl',
      '--interact',
      '--modes=dark',
      '--viewports=1440x960',
      '--format=json'
    ],
    { maxBuffer: 4 * 1024 * 1024 }
  );
  const report = JSON.parse(stdout);
  const badgeCheck = report.checks.find((c) => c.route === '/components/badge');
  if (!badgeCheck) {
    throw new Error(`--crawl failed to discover /components/badge! Discovered: ${JSON.stringify(report.discoveredRoutes)}`);
  }
  const hasWhiteOnWhiteSelect = badgeCheck.findings.some(
    (f) => f.kind === 'contrast' && f.severity === 'fail' && f.message.includes('<select>') && f.message.includes('danger')
  );
  const hasDarkOnDarkLabel = badgeCheck.findings.some(
    (f) => f.kind === 'contrast' && f.severity === 'fail' && f.message.includes('Tone')
  );
  const hasMissingFocus = badgeCheck.findings.some((f) => f.kind === 'focus' && f.severity === 'fail');
  const hasColorSchemeWarn = badgeCheck.findings.some((f) => f.kind === 'color-scheme');
  const hasInteractStateContrast = badgeCheck.findings.some(
    (f) => f.kind === 'contrast' && f.severity === 'fail' && f.message.includes('after Design system="Linen"')
  );

  console.log(
    JSON.stringify(
      {
        discoveredRoutes: report.discoveredRoutes,
        hasWhiteOnWhiteSelect,
        hasDarkOnDarkLabel,
        hasMissingFocus,
        hasColorSchemeWarn,
        hasInteractStateContrast,
        findingCount: badgeCheck.findings.length
      },
      null,
      2
    )
  );

  if (
    !hasWhiteOnWhiteSelect ||
    !hasDarkOnDarkLabel ||
    !hasMissingFocus ||
    !hasColorSchemeWarn ||
    !hasInteractStateContrast
  ) {
    console.error('FINDINGS:', badgeCheck.findings);
    process.exitCode = 1;
  }
} finally {
  server.close();
}
