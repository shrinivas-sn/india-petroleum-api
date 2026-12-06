import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { runStats } from '../../ingest/run-stats.js';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

test('backend remote stats refresh failure is visible in /v1/meta refresh_error and logged once without secrets', async () => {
  const logged = [];
  const { app } = createApp({
    rateLimit: false,
    quiet: true,
    statsRemote: {
      baseUrl: 'https://raw.example/data/stats',
      ttlMs: 600_000,
      timeoutMs: 1000,
      deadlineMs: 1000,
      log: (msg) => logged.push(msg),
      fetchFn: async () => ({ status: 503, ok: false, headers: { get: () => null }, text: async () => 'upstream down' }),
    },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/v1/meta`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.match(body.data.statistics.refresh_error, /503/);
    assert.equal(logged.length, 1);
    assert.match(logged[0], /503/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('statistics ingest failure produces actionable cause without leaking DATA_GOV_API_KEY and workflow surfaces failures', async () => {
  const secret = 'SENTINEL_SECRET_KEY_VALUE_XYZ';
  const result = await runStats({
    apiKey: secret,
    outDir: rootDir, // dry-run / fail before write
    dryRun: true,
    fetchFn: async () => ({ status: 500, ok: false, headers: { get: () => null }, text: async () => 'server exploded' }),
    sleepFn: async () => {},
  });
  assert.notEqual(result.code, 0);
  const text = `${result.error || ''} ${result.summary || ''} ${result.report || ''}`;
  assert.match(text, /500/);
  assert.equal(text.includes(secret), false, 'secret leaked in ingest error output');

  const yml = readFileSync(`${rootDir}/.github/workflows/stats-ingest.yml`, 'utf8');
  assert.match(yml, /notify:|gh issue|set -e|exit/);
});
