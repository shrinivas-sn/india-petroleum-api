import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchAllResourceRecords, PPAC_RESOURCES } from './stats-client.js';
import { runStats } from './run-stats.js';

test('429 and 5xx responses retry with growing jittered waits up to attempt limit and then fail cleanly', async () => {
  const waits = [];
  let calls = 0;
  await assert.rejects(
    fetchAllResourceRecords({
      resourceId: PPAC_RESOURCES.consumption,
      apiKey: 'TEST_KEY',
      maxAttempts: 4,
      baseDelayMs: 50,
      fetchFn: async () => {
        calls += 1;
        return { status: calls === 1 ? 429 : 503, ok: false, headers: { get: () => null }, text: async () => 'busy' };
      },
      sleepFn: async (ms) => { waits.push(ms); },
    }),
    /503|429|attempt/i,
  );
  assert.equal(calls, 4);
  assert.equal(waits.length, 3);
  assert.ok(waits[0] > 0 && waits[2] >= waits[0], `expected growing waits, got ${waits.join(', ')}`);
});

test('runStats keeps existing data/stats files untouched when retries exhaust', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'stats-retry-'));
  const sentinel = JSON.stringify({ records: [{ period: '2025-01' }] });
  writeFileSync(join(outDir, 'consumption.json'), sentinel);

  const res = await runStats({
    apiKey: 'TEST_KEY',
    outDir,
    maxAttempts: 2,
    fetchFn: async () => ({ status: 429, ok: false, headers: { get: () => null }, text: async () => 'rate limited' }),
    sleepFn: async () => {},
  });
  assert.equal(res.code, 1);
  assert.equal(readFileSync(join(outDir, 'consumption.json'), 'utf8'), sentinel);
});
