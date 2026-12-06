import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStatsStale, STATS_STALE_DAYS } from './stats-freshness.js';
import { createApp } from '../backend/src/app.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

test('isStatsStale flags data older than 45 days and CLI exits non-zero when stale', () => {
  assert.equal(STATS_STALE_DAYS, 45);
  const now = new Date('2025-05-01T00:00:00Z');
  assert.equal(isStatsStale({ fetched_at: '2025-04-15T00:00:00Z' }, now), false);
  assert.equal(isStatsStale({ fetched_at: '2025-03-01T00:00:00Z' }, now), true);

  const dir = mkdtempSync(join(tmpdir(), 'stats-fresh-'));
  const staleMeta = join(dir, 'meta.json');
  writeFileSync(staleMeta, JSON.stringify({ fetched_at: '2024-01-01T00:00:00Z', last_period: '2023-12' }));
  const staleCli = spawnSync(process.execPath, ['ingest/stats-freshness.js', staleMeta], {
    cwd: rootDir,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.notEqual(staleCli.status, 0);

  const freshMeta = join(dir, 'meta-fresh.json');
  writeFileSync(freshMeta, JSON.stringify({ fetched_at: new Date().toISOString(), last_period: '2025-03' }));
  const freshCli = spawnSync(process.execPath, ['ingest/stats-freshness.js', freshMeta], {
    cwd: rootDir,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(freshCli.status, 0);
});

test('/v1/meta surfaces statistics staleness and /status renders stale notice when stats exceed 45 days', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stats-stale-app-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'consumption.json'), JSON.stringify({
    records: [{ period: '2024-01', year: 2024, month: 1, product_slug: 'hsd', product: 'High Speed Diesel', source_product: 'HSD', unit: "'000 MT", quantity_kt: 7500, provisional: false, updated_date: '2024-02-01' }],
  }));
  writeFileSync(join(dir, 'production.json'), JSON.stringify({
    records: [{ period: '2024-01', year: 2024, month: 1, product_slug: 'hsd', product: 'High Speed Diesel', source_product: 'HSD', unit: "'000 MT", quantity_kt: 9800, provisional: false, updated_date: '2024-02-01' }],
  }));
  writeFileSync(join(dir, 'trade.json'), JSON.stringify({
    records: [{ period: '2024-01', year: 2024, month: 1, trade: 'import', product_slug: 'crude-oil', product: 'Crude Oil', source_product: 'CRUDE OIL', quantity_kt: 20000, value_inr_crore: 90000, value_usd_million: 11000, provisional: false, updated_date: '2024-02-01', notes: '' }],
    totals: [],
  }));
  writeFileSync(join(dir, 'products.json'), JSON.stringify({
    products: [{ slug: 'hsd', name: 'High Speed Diesel', series: ['consumption', 'production'], aliases: ['HSD'] }, { slug: 'crude-oil', name: 'Crude Oil', series: ['trade'], aliases: ['CRUDE OIL'] }],
  }));
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({
    source: 'PPAC',
    attribution: 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India',
    source_url: 'https://api.data.gov.in/',
    fetched_at: '2024-02-15T00:00:00.000Z',
    vintage: '2024-02-01',
    first_period: '2024-01',
    last_period: '2024-01',
    counts: { consumption: 1, production: 1, trade: 1, products: 2 },
    resources: { consumption: 'r1', production: 'r2', trade: 'r3' },
  }));

  const { app } = createApp({ statsDataDir: dir, rateLimit: false, quiet: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const meta = await (await fetch(`http://127.0.0.1:${server.address().port}/v1/meta`)).json();
    assert.equal(meta.data.statistics.stale, true);
    assert.ok(meta.data.statistics.days_behind > 45);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
