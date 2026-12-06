import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StatsDatasetError, validateStatsDataset } from '../src/stats-dataset.js';

const readJson = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'));

function loadBundledStats() {
  return {
    consumption: readJson('../../data/stats/consumption.json'),
    production: readJson('../../data/stats/production.json'),
    trade: readJson('../../data/stats/trade.json'),
    products: readJson('../../data/stats/products.json'),
    meta: readJson('../../data/stats/meta.json'),
  };
}

function sampleDataset() {
  return {
    consumption: {
      records: [
        {
          period: '2025-01',
          year: 2025,
          month: 1,
          product_slug: 'hsd',
          product: 'High Speed Diesel',
          source_product: 'HSD',
          unit: "'000 MT",
          quantity_kt: 7500.5,
          provisional: false,
          updated_date: '2025-03-01',
        },
      ],
    },
    production: {
      records: [
        {
          period: '2025-01',
          year: 2025,
          month: 1,
          product_slug: 'hsd',
          product: 'High Speed Diesel',
          source_product: 'HSD',
          unit: "'000 MT",
          quantity_kt: 9800.2,
          provisional: false,
          updated_date: '2025-03-01',
        },
      ],
    },
    trade: {
      records: [
        {
          period: '2025-01',
          year: 2025,
          month: 1,
          trade: 'import',
          product_slug: 'crude-oil',
          product: 'Crude Oil',
          source_product: 'CRUDE OIL',
          quantity_kt: 20100.0,
          value_inr_crore: 95000.5,
          value_usd_million: 11200.4,
          provisional: false,
          updated_date: '2025-03-01',
          notes: '',
        },
      ],
      totals: [
        {
          period: '2025-01',
          year: 2025,
          month: 1,
          metric: 'total_import_kt',
          value: 24500.0,
        },
      ],
    },
    products: {
      products: [
        { slug: 'hsd', name: 'High Speed Diesel', series: ['consumption', 'production'], aliases: ['HSD'] },
        { slug: 'crude-oil', name: 'Crude Oil', series: ['trade'], aliases: ['CRUDE OIL'] },
      ],
    },
    meta: {
      source: 'PPAC',
      attribution: 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India',
      source_url: 'https://api.data.gov.in/',
      fetched_at: '2025-03-05T06:00:00.000Z',
      vintage: '2025-03-01',
      first_period: '2025-01',
      last_period: '2025-01',
      counts: { consumption: 1, production: 1, trade: 1, products: 2 },
      resources: {
        consumption: 'resource-consumption',
        production: 'resource-production',
        trade: 'resource-trade',
      },
    },
  };
}

const NOW = new Date('2025-03-10T05:00:00Z');
const rejects = (dataset, pattern, options = {}) =>
  assert.throws(
    () => validateStatsDataset(dataset, { now: NOW, ...options }),
    (err) => err instanceof StatsDatasetError && pattern.test(err.message),
    String(pattern),
  );

test('bundled data/stats/*.json and valid sample dataset pass validation', () => {
  assert.doesNotThrow(() => validateStatsDataset(sampleDataset(), { now: NOW }));
  assert.doesNotThrow(() => validateStatsDataset(loadBundledStats()));
});

test('rejects invalid meta fields, unsafe source_url, and mismatched counts', () => {
  for (const url of ['javascript:alert(1)', 'http://api.data.gov.in/', 'data:text/plain,x', 42]) {
    const d = sampleDataset();
    d.meta.source_url = url;
    rejects(d, /source_url/i);
  }
  const badAttr = sampleDataset();
  badAttr.meta.attribution = 'Unknown Source';
  rejects(badAttr, /attribution/i);

  const badCount = sampleDataset();
  badCount.meta.counts.consumption = 99;
  rejects(badCount, /count/i);

  const badWindow = sampleDataset();
  badWindow.meta.first_period = '2026-01';
  rejects(badWindow, /first_period|period/i);
});

test('rejects bad period, month, non-numeric quantity, wrong unit, and invalid trade direction', () => {
  const badPeriod = sampleDataset();
  badPeriod.consumption.records[0].period = '2025-13';
  rejects(badPeriod, /period/i);

  const badMonth = sampleDataset();
  badMonth.production.records[0].month = 0;
  rejects(badMonth, /month/i);

  const badQty = sampleDataset();
  badQty.consumption.records[0].quantity_kt = 'abc';
  rejects(badQty, /quantity/i);

  const negQty = sampleDataset();
  negQty.consumption.records[0].quantity_kt = -5;
  rejects(negQty, /quantity/i);

  const badUnit = sampleDataset();
  badUnit.consumption.records[0].unit = 'litres';
  rejects(badUnit, /unit/i);

  const badTrade = sampleDataset();
  badTrade.trade.records[0].trade = 'barter';
  rejects(badTrade, /trade/i);
});

test('rejects future periods and regressions against current loaded meta', () => {
  const future = sampleDataset();
  future.consumption.records[0].period = '2027-01';
  future.consumption.records[0].year = 2027;
  future.meta.last_period = '2027-01';
  rejects(future, /future/i);

  const current = {
    ...sampleDataset().meta,
    first_period: '2022-01',
    counts: { consumption: 500, production: 500, trade: 500, products: 10 },
  };
  rejects(sampleDataset(), /fewer|regression|starts/i, { current });
});

test('sanitizes error messages and strips unknown meta fields', () => {
  const d = sampleDataset();
  d.meta.first_period = 'x'.repeat(5000);
  try {
    validateStatsDataset(d, { now: NOW });
    assert.fail('expected validation error');
  } catch (err) {
    assert.ok(err instanceof StatsDatasetError);
    assert.ok(err.message.length < 300, `error length ${err.message.length}`);
    assert.doesNotMatch(err.message, /x{60}/);
  }

  const withEvil = sampleDataset();
  withEvil.meta.evil = '<script>alert(1)</script>';
  const clean = validateStatsDataset(withEvil, { now: NOW });
  assert.equal(clean.meta.evil, undefined);
});
