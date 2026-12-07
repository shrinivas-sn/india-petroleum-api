import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

test('README documents start steps and stats settings/routes', () => {
  const readme = readFileSync(`${rootDir}/README.md`, 'utf8');
  assert.match(readme, /npm start/);
  assert.match(readme, /\/v1\/stats\/latest/);
  assert.match(readme, /\/statistics/);
});

test('starting from README entrypoint serves /health, /v1/prices/latest, /v1/stats/latest, and /statistics end to end', async () => {
  const port = await getFreePort();
  const child = spawn(process.execPath, ['backend/src/index.js'], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(port), DATA_REMOTE: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d.toString(); });
  child.stderr.on('data', (d) => { logs += d.toString(); });

  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 40; i += 1) {
      if (child.exitCode !== null) break;
      try {
        const res = await fetch(`${base}/health`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // wait for listen
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, `server failed to start on port ${port}; exit=${child.exitCode}; logs=${logs}`);

    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.data.status, 'operational');

    const prices = await fetch(`${base}/v1/prices/latest`);
    assert.equal(prices.status, 200);
    const pricesJson = await prices.json();
    assert.equal(pricesJson.success, true);
    assert.ok(pricesJson.data.petrol && pricesJson.data.diesel);

    const stats = await fetch(`${base}/v1/stats/latest`);
    assert.equal(stats.status, 200);
    const statsJson = await stats.json();
    assert.equal(statsJson.success, true);
    assert.ok(statsJson.data.consumption && statsJson.data.production && statsJson.data.trade);

    // `npm test` also runs on a clean runner before any build (ci, fuel-ingest, stats-ingest), where
    // there is no page to serve. After a build, frontend/scripts/after-build always checks this page.
    if (existsSync(`${rootDir}/frontend/dist/statistics/index.html`)) {
      const page = await fetch(`${base}/statistics`, { headers: { Accept: 'text/html' } });
      assert.equal(page.status, 200);
      assert.match(page.headers.get('content-type') || '', /text\/html/);
      const html = await page.text();
      assert.match(html, /Petroleum Planning &amp; Analysis Cell \(PPAC\)/);
      assert.match(html, /<h1[ >]/);
    }
  } finally {
    child.kill();
  }
});
