import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductsCatalog,
  isNonDataRow,
  normalizeConsumption,
  normalizeProductSlug,
  normalizeProduction,
  normalizeTrade,
  stripFootnoteSymbols,
} from './stats-normalize.js';

test('stripFootnoteSymbols removes trailing PPAC symbols and preserves notes', () => {
  assert.deepEqual(stripFootnoteSymbols('HSD*!#'), { clean: 'HSD', notes: '*!#' });
  assert.deepEqual(stripFootnoteSymbols('LPG$&'), { clean: 'LPG', notes: '$&' });
  assert.deepEqual(stripFootnoteSymbols('Naphtha'), { clean: 'Naphtha', notes: '' });
});

test('isNonDataRow filters section headers, TOTAL rows, and footnote rows', () => {
  assert.equal(isNonDataRow({ products: 'TOTAL' }), true);
  assert.equal(isNonDataRow({ products: 'CRUDE OIL IMPORTS' }), true);
  assert.equal(isNonDataRow({ products: '* Provisional figures' }), true);
  assert.equal(isNonDataRow({ products: 'Note: Figures rounded off' }), true);
  assert.equal(isNonDataRow({ products: 'HSD', quantity_000_mt_: '7500.5' }), false);
});

test('normalizeProductSlug maps known aliases to canonical slugs across series', () => {
  assert.equal(normalizeProductSlug('HSD'), 'hsd');
  assert.equal(normalizeProductSlug('High Speed Diesel'), 'hsd');
  assert.equal(normalizeProductSlug('MS'), 'ms');
  assert.equal(normalizeProductSlug('Motor Spirit'), 'ms');
  assert.equal(normalizeProductSlug('Furnace Oil'), 'fuel-oil');
  assert.equal(normalizeProductSlug('SKO'), 'sko');
  assert.equal(normalizeProductSlug('LPG'), 'lpg');
});

test('normalizeConsumption and normalizeProduction emit canonical schema with provisional flag and source label', () => {
  const rawCons = [
    { month: 'January', year: '2025', products: 'HSD!', quantity_000_metric_tonnes_: '7500.25', provisional: 'Y' },
    { month: 'January', year: '2025', products: 'TOTAL', quantity_000_metric_tonnes_: '19000' },
  ];
  const cons = normalizeConsumption(rawCons, '2025-03-01');
  assert.equal(cons.length, 1);
  assert.deepEqual(cons[0], {
    period: '2025-01',
    year: 2025,
    month: 1,
    product_slug: 'hsd',
    product: 'High Speed Diesel',
    source_product: 'HSD!',
    unit: "'000 MT",
    quantity_kt: 7500.25,
    provisional: true,
    updated_date: '2025-03-01',
  });

  const rawProd = [
    { month: 'February', year: '2025', products: 'Motor Spirit', quantity_000_metric_tonnes_: '3900.1' },
  ];
  const prod = normalizeProduction(rawProd, '2025-03-01');
  assert.equal(prod.length, 1);
  assert.equal(prod[0].product_slug, 'ms');
  assert.equal(prod[0].period, '2025-02');
  assert.equal(prod[0].unit, "'000 MT");
  assert.equal(typeof prod[0].provisional, 'boolean');
});

test('normalizeTrade merges repeated month blocks (quantity, Rs crore, USD million) and separates totals', () => {
  const rawTrade = [
    { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: "'000 MT", value: '20100.5' },
    { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: 'Rs Crore', value: '95000.2' },
    { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL#', unit: 'US$ Million', value: '11200.4' },
    { month: 'January', year: '2025', import_export: 'Import', products: 'TOTAL IMPORT', unit: "'000 MT", value: '24500' },
    { month: 'January', year: '2025', import_export: 'Import', products: '# Provisional', unit: "'000 MT", value: '' },
  ];
  const { records, totals } = normalizeTrade(rawTrade, '2025-03-01');
  assert.equal(records.length, 1);
  assert.equal(records[0].trade, 'import');
  assert.equal(records[0].product_slug, 'crude-oil');
  assert.equal(records[0].source_product, 'CRUDE OIL#');
  assert.equal(records[0].quantity_kt, 20100.5);
  assert.equal(records[0].value_inr_crore, 95000.2);
  assert.equal(records[0].value_usd_million, 11200.4);
  assert.match(records[0].notes, /#/);
  assert.ok(totals.length >= 1);

  const catalog = buildProductsCatalog({
    consumption: [{ product_slug: 'hsd', product: 'High Speed Diesel', source_product: 'HSD!' }],
    production: [{ product_slug: 'ms', product: 'Motor Spirit', source_product: 'Motor Spirit' }],
    trade: records,
  });
  assert.ok(catalog.some((p) => p.slug === 'hsd' && p.series.includes('consumption')));
  assert.ok(catalog.some((p) => p.slug === 'crude-oil' && p.series.includes('trade')));
});
