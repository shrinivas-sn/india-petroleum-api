import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStatsOutput } from './stats-validate.js';

function validBundle() {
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
          quantity_kt: 7500,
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
          quantity_kt: 9800,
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
          quantity_kt: 20100,
          value_inr_crore: 95000,
          value_usd_million: 11200,
          provisional: false,
          updated_date: '2025-03-01',
          notes: '',
        },
      ],
      totals: [],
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
      resources: { consumption: 'r1', production: 'r2', trade: 'r3' },
    },
  };
}

test('valid normalized output passes completeness and schema validation', () => {
  assert.doesNotThrow(() => validateStatsOutput(validBundle()));
});

test('upstream renamed columns, missing fields, or non-numeric quantities fail closed with clear diagnostic', () => {
  const emptyCons = validBundle();
  emptyCons.consumption.records = [];
  assert.throws(() => validateStatsOutput(emptyCons), /consumption|empty/i);

  const nonNum = validBundle();
  nonNum.consumption.records[0].quantity_kt = Number.NaN;
  assert.throws(() => validateStatsOutput(nonNum), /quantity/i);

  const missingField = validBundle();
  delete missingField.production.records[0].product_slug;
  assert.throws(() => validateStatsOutput(missingField), /product_slug/i);

  const dup = validBundle();
  dup.consumption.records.push(structuredClone(dup.consumption.records[0]));
  dup.meta.counts.consumption = 2;
  assert.throws(() => validateStatsOutput(dup), /duplicate/i);

  const countMismatch = validBundle();
  countMismatch.meta.counts.trade = 99;
  assert.throws(() => validateStatsOutput(countMismatch), /count/i);
});
