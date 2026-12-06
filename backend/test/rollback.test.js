import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('backend serves both fuel and statistics against current data/', async () => {
  const { app } = createApp({ rateLimit: false, quiet: true });
  const { server, url } = await listen(app);
  try {
    for (const path of ['/health', '/v1/prices/latest', '/v1/stats/latest']) {
      const res = await fetch(`${url}${path}`);
      assert.equal(res.status, 200, path);
      assert.equal((await res.json()).success, true, path);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('backend falls back cleanly to fuel-only data when stats directory is absent (rollback safety)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rollback-fuel-only-'));
  const fuelDir = join(dir, 'fuel');
  const missingStatsDir = join(dir, 'stats-missing');
  cpSync(join(rootDir, 'data', 'fuel'), fuelDir, { recursive: true });

  const { app } = createApp({
    dataDir: fuelDir,
    statsDataDir: missingStatsDir,
    rateLimit: false,
    quiet: true,
  });
  const { server, url } = await listen(app);
  try {
    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).data.status, 'operational');

    const prices = await fetch(`${url}/v1/prices/latest`);
    assert.equal(prices.status, 200);
    assert.equal((await prices.json()).success, true);

    const stats = await fetch(`${url}/v1/stats/latest`);
    assert.ok(stats.status >= 400 && stats.status < 600);
    assert.match(stats.headers.get('content-type') || '', /application\/json/);
    const statsBody = await stats.json();
    assert.equal(statsBody.success, false);
    assert.ok(statsBody.error && statsBody.error.code);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
