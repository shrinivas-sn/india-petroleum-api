import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { StatsStore } from '../src/data-store.js';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

test('backend rejects non-HTTPS DATA_BASE_URL naming DATA_BASE_URL', () => {
  const res = spawnSync(process.execPath, ['backend/src/index.js'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: '0',
      DATA_REMOTE: 'on',
      DATA_BASE_URL: 'http://insecure.example/data/fuel',
    },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.notEqual(res.status, 0);
  assert.match(`${res.stdout}\n${res.stderr}`, /DATA_BASE_URL|https/i);
  assert.match(`${res.stdout}\n${res.stderr}`, /DATA_BASE_URL/);

  assert.throws(
    () => new StatsStore({ service: { meta: {}, load: () => {} }, remote: { baseUrl: 'http://insecure.example/data/stats' } }),
    /https/i,
  );
});

test('ingest stops immediately with exit code 2 when DATA_GOV_API_KEY is missing and names DATA_GOV_API_KEY', () => {
  const env = { ...process.env };
  delete env.DATA_GOV_API_KEY;
  const res = spawnSync(process.execPath, ['ingest/run-stats.js', '--dry-run'], {
    cwd: rootDir,
    env,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(res.status, 2);
  assert.match(`${res.stdout}\n${res.stderr}`, /DATA_GOV_API_KEY/);
});
