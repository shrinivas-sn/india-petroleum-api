import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES } from './stats-client.js';
import { validateStatsOutput } from './stats-validate.js';
import { validateStatsDataset } from '../backend/src/stats-dataset.js';

test('full statistics ingest copy-run into temp dir produces validated output across all 5 files', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'stats-copy-run-'));
  const fixturePages = {
    [PPAC_RESOURCES.consumption]: [
      { month: 'January', year: '2025', products: 'HSD*', quantity_000_metric_tonnes_: '7500.5', provisional: 'Y' },
      { month: 'January', year: '2025', products: 'MS', quantity_000_metric_tonnes_: '3300.2' },
      { month: 'January', year: '2025', products: 'TOTAL', quantity_000_metric_tonnes_: '19000' },
    ],
    [PPAC_RESOURCES.production]: [
      { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '9800.1' },
      { month: 'January', year: '2025', products: 'Motor Spirit', quantity_000_metric_tonnes_: '3900.0' },
    ],
    [PPAC_RESOURCES.trade]: [
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: "'000 MT", value: '20100' },
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: 'Rs Crore', value: '95000' },
      { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: 'US$ Million', value: '11200' },
      { month: 'January', year: '2025', import_export: 'Export', products: 'HSD', unit: "'000 MT", value: '2200' },
    ],
  };

  const fetchFn = async (url) => {
    const id = Object.values(PPAC_RESOURCES).find((rid) => url.includes(rid));
    const records = fixturePages[id] || [];
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records, total: records.length, updated_date: '2025-03-01' }),
      text: async () => JSON.stringify({ records, total: records.length, updated_date: '2025-03-01' }),
    };
  };

  const result = await runStats({
    apiKey: 'TEST_KEY',
    outDir,
    fetchFn,
    sleepFn: async () => {},
    now: new Date('2025-03-10T06:00:00Z'),
  });
  assert.equal(result.code, 0);

  const readOut = (name) => JSON.parse(readFileSync(join(outDir, name), 'utf8'));
  const bundle = {
    consumption: readOut('consumption.json'),
    production: readOut('production.json'),
    trade: readOut('trade.json'),
    products: readOut('products.json'),
    meta: readOut('meta.json'),
  };
  assert.doesNotThrow(() => validateStatsOutput(bundle));
  assert.doesNotThrow(() => validateStatsDataset(bundle, { now: new Date('2025-03-10T06:00:00Z') }));
});
