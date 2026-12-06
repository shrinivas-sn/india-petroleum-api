import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES } from './stats-client.js';

function identicalFetch() {
  const data = {
    [PPAC_RESOURCES.consumption]: [
      { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7500' },
      { month: 'January', year: '2025', products: 'LPG', quantity_000_metric_tonnes_: '2800' },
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
    const id = Object.values(PPAC_RESOURCES).find((rid) => url.includes(rid));
    const records = data[id] || [];
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records, total: records.length, updated_date: '2025-03-01' }),
      text: async () => JSON.stringify({ records, total: records.length, updated_date: '2025-03-01' }),
    };
  };
}

test('running statistics ingest twice on identical pages writes zero duplicates and identical records', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'stats-rerun-'));
  const fetchFn = identicalFetch();
  const now = new Date('2025-03-10T06:00:00Z');

  const r1 = await runStats({ apiKey: 'TEST_KEY', outDir, fetchFn, sleepFn: async () => {}, now });
  assert.equal(r1.code, 0);
  const snap1 = ['consumption.json', 'production.json', 'trade.json', 'products.json'].map((f) =>
    readFileSync(join(outDir, f), 'utf8'),
  );

  const r2 = await runStats({ apiKey: 'TEST_KEY', outDir, fetchFn, sleepFn: async () => {}, now });
  assert.equal(r2.code, 0);
  const snap2 = ['consumption.json', 'production.json', 'trade.json', 'products.json'].map((f) =>
    readFileSync(join(outDir, f), 'utf8'),
  );

  assert.deepEqual(snap2, snap1);
});
