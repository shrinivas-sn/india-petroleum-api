import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES } from './stats-client.js';

function paginatedFetch({ failOnPage2 = false } = {}) {
  const pages = {
    [PPAC_RESOURCES.consumption]: [
      { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7500' },
      { month: 'February', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7600' },
    ],
    [PPAC_RESOURCES.production]: [
      { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '9800' },
    ],
    [PPAC_RESOURCES.trade]: [
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: "'000 MT", value: '20100' },
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'Rs Crore', value: '95000' },
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'US$ Million', value: '11200' },
    ],
  };

  return async (url) => {
    const u = new URL(url);
    const id = Object.values(PPAC_RESOURCES).find((rid) => u.pathname.includes(rid));
    const offset = Number(u.searchParams.get('offset') || '0');
    const limit = Number(u.searchParams.get('limit') || '100');
    if (failOnPage2 && id === PPAC_RESOURCES.consumption && offset > 0) {
      throw new Error('simulated mid-pagination crash');
    }
    const all = pages[id] || [];
    const slice = all.slice(offset, offset + limit);
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records: slice, total: all.length, updated_date: '2025-03-01' }),
      text: async () => JSON.stringify({ records: slice, total: all.length, updated_date: '2025-03-01' }),
    };
  };
}

test('crash mid-pagination leaves existing files untouched without partial temp files, and subsequent run completes', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'stats-crash-'));
  const now = new Date('2025-03-10T06:00:00Z');

  const seed = await runStats({
    apiKey: 'TEST_KEY',
    outDir,
    limit: 1,
    fetchFn: paginatedFetch({ failOnPage2: false }),
    sleepFn: async () => {},
    now,
  });
  assert.equal(seed.code, 0);
  const beforeFiles = readdirSync(outDir).sort();
  const beforeBytes = Object.fromEntries(beforeFiles.map((f) => [f, readFileSync(join(outDir, f), 'utf8')]));

  const crashed = await runStats({
    apiKey: 'TEST_KEY',
    outDir,
    limit: 1,
    maxAttempts: 1,
    fetchFn: paginatedFetch({ failOnPage2: true }),
    sleepFn: async () => {},
    now,
  });
  assert.notEqual(crashed.code, 0);
  assert.deepEqual(readdirSync(outDir).sort(), beforeFiles, 'no leftover .tmp files allowed');
  for (const f of beforeFiles) {
    assert.equal(readFileSync(join(outDir, f), 'utf8'), beforeBytes[f], `${f} modified on crashed run`);
  }

  const resumed = await runStats({
    apiKey: 'TEST_KEY',
    outDir,
    limit: 1,
    fetchFn: paginatedFetch({ failOnPage2: false }),
    sleepFn: async () => {},
    now,
  });
  assert.equal(resumed.code, 0);
  assert.equal(JSON.parse(readFileSync(join(outDir, 'consumption.json'), 'utf8')).records.length, 2);
});
