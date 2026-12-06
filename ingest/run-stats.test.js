import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES } from './stats-client.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

function makeUpstreamFetch() {
  const pages = {
    [PPAC_RESOURCES.consumption]: [
      [
        { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7500' },
        { month: 'January', year: '2025', products: 'LPG', quantity_000_metric_tonnes_: '2800' },
      ],
      [
        { month: 'February', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7600' },
      ],
    ],
    [PPAC_RESOURCES.production]: [
      [
        { month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '9800' },
        { month: 'February', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '9900' },
      ],
    ],
    [PPAC_RESOURCES.trade]: [
      [
        { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: "'000 MT", value: '20100' },
        { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'Rs Crore', value: '95000' },
        { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'US$ Million', value: '11200' },
        { month: 'January', year: '2025', import_export: 'Export', products: 'HSD', unit: "'000 MT", value: '2200' },
      ],
    ],
  };

  return async (url) => {
    const u = new URL(url);
    const id = Object.values(PPAC_RESOURCES).find((rid) => u.pathname.includes(rid));
    const offset = Number(u.searchParams.get('offset') || '0');
    const limit = Number(u.searchParams.get('limit') || '100');
    const all = (pages[id] || []).flat();
    const slice = all.slice(offset, offset + limit);
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        records: slice,
        total: all.length,
        count: slice.length,
        updated_date: '2025-03-01',
      }),
      text: async () => JSON.stringify({ records: slice, total: all.length, count: slice.length, updated_date: '2025-03-01' }),
    };
  };
}

test('runStats paginates all 3 PPAC resources, writes 5 JSON files atomically, and second identical run writes zero duplicates', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'run-stats-'));
  const fetchFn = makeUpstreamFetch();
  const first = await runStats({
    apiKey: 'TEST_KEY_FOR_MOCK',
    outDir,
    limit: 2,
    fetchFn,
    sleepFn: async () => {},
    now: new Date('2025-03-10T06:00:00Z'),
  });
  assert.equal(first.code, 0);
  assert.deepEqual(readdirSync(outDir).sort(), ['consumption.json', 'meta.json', 'products.json', 'production.json', 'trade.json']);

  const cons1 = JSON.parse(readFileSync(join(outDir, 'consumption.json'), 'utf8'));
  assert.equal(cons1.records.length, 3);
  const meta1 = JSON.parse(readFileSync(join(outDir, 'meta.json'), 'utf8'));
  assert.equal(meta1.first_period, '2025-01');
  assert.equal(meta1.last_period, '2025-02');
  assert.equal(meta1.vintage, '2025-03-01');

  const second = await runStats({
    apiKey: 'TEST_KEY_FOR_MOCK',
    outDir,
    limit: 2,
    fetchFn,
    sleepFn: async () => {},
    now: new Date('2025-03-10T06:00:00Z'),
  });
  assert.equal(second.code, 0);
  const cons2 = JSON.parse(readFileSync(join(outDir, 'consumption.json'), 'utf8'));
  assert.deepEqual(cons2.records, cons1.records);
});

test('stats-ingest.yml exists with least-privilege permissions, concurrency, npm ci, and secret env usage', () => {
  const yml = readFileSync(`${rootDir}/.github/workflows/stats-ingest.yml`, 'utf8');
  assert.match(yml, /schedule:/);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /concurrency:/);
  assert.match(yml, /cancel-in-progress:\s*false/);
  assert.match(yml, /npm ci/);
  assert.match(yml, /permissions:/);
  assert.doesNotMatch(yml, /permissions:\s*write-all/);
  assert.match(yml, /DATA_GOV_API_KEY:\s*\$\{\{\s*secrets\.DATA_GOV_API_KEY\s*\}\}/);
  assert.doesNotMatch(yml, /echo\s+.*DATA_GOV_API_KEY/);
});
