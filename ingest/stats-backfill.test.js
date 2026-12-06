import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES } from './stats-client.js';

function historicalFetch(reverse = false) {
  const cons = [
    { month: 'April', year: '2022', products: 'HSD', quantity_000_metric_tonnes_: '6900' },
    { month: 'January', year: '2023', products: 'HSD', quantity_000_metric_tonnes_: '7100' },
    { month: 'June', year: '2024', products: 'MS', quantity_000_metric_tonnes_: '3300' },
  ];
  const prod = [
    { month: 'April', year: '2022', products: 'HSD', quantity_000_metric_tonnes_: '9100' },
    { month: 'January', year: '2023', products: 'HSD', quantity_000_metric_tonnes_: '9400' },
  ];
  const trade = [
    { month: 'April', year: '2022', import_export: 'Import', products: 'CRUDE OIL', unit: "'000 MT", value: '19000' },
    { month: 'April', year: '2022', import_export: 'Import', products: 'CRUDE OIL', unit: 'Rs Crore', value: '88000' },
    { month: 'April', year: '2022', import_export: 'Import', products: 'CRUDE OIL', unit: 'US$ Million', value: '11500' },
    { month: 'January', year: '2023', import_export: 'Import', products: 'CRUDE OIL', unit: "'000 MT", value: '19500' },
  ];
  const map = {
    [PPAC_RESOURCES.consumption]: reverse ? [...cons].reverse() : cons,
    [PPAC_RESOURCES.production]: reverse ? [...prod].reverse() : prod,
    [PPAC_RESOURCES.trade]: reverse ? [...trade].reverse() : trade,
  };
  return async (url) => {
    const id = Object.values(PPAC_RESOURCES).find((rid) => url.includes(rid));
    const records = map[id] || [];
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records, total: records.length, updated_date: '2025-03-01' }),
      text: async () => JSON.stringify({ records, total: records.length, updated_date: '2025-03-01' }),
    };
  };
}

test('multi-year historical backfill from 2022 onward rebuilds deterministically regardless of upstream order', async () => {
  const dirA = mkdtempSync(join(tmpdir(), 'stats-backfill-a-'));
  const dirB = mkdtempSync(join(tmpdir(), 'stats-backfill-b-'));
  const now = new Date('2025-03-10T06:00:00Z');

  const rA = await runStats({ apiKey: 'TEST_KEY', outDir: dirA, fetchFn: historicalFetch(false), sleepFn: async () => {}, now });
  const rB = await runStats({ apiKey: 'TEST_KEY', outDir: dirB, fetchFn: historicalFetch(true), sleepFn: async () => {}, now });
  assert.equal(rA.code, 0);
  assert.equal(rB.code, 0);

  for (const file of ['consumption.json', 'production.json', 'trade.json', 'products.json']) {
    assert.equal(
      readFileSync(join(dirB, file), 'utf8'),
      readFileSync(join(dirA, file), 'utf8'),
      `${file} differed on backfill order`,
    );
  }
  const cons = JSON.parse(readFileSync(join(dirA, 'consumption.json'), 'utf8')).records;
  assert.deepEqual(cons.map((r) => r.period), ['2022-04', '2023-01', '2024-06']);
});
