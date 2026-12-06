// Structural and completeness validation for normalized PPAC monthly petroleum statistics
// before writing data/stats/*.json.

export class StatsValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StatsValidationError';
  }
}

const PERIOD_RE = /^\d{4}-\d{2}$/;
const fail = (msg) => {
  throw new StatsValidationError(msg);
};

function checkCommonRecord(rec, seriesName, idx) {
  if (!rec || typeof rec !== 'object') fail(`${seriesName}[${idx}] is not an object`);
  if (typeof rec.period !== 'string' || !PERIOD_RE.test(rec.period)) {
    fail(`${seriesName}[${idx}]: invalid period`);
  }
  if (!Number.isInteger(rec.year) || rec.year < 1990 || rec.year > 2100) {
    fail(`${seriesName}[${idx}]: invalid year`);
  }
  if (!Number.isInteger(rec.month) || rec.month < 1 || rec.month > 12) {
    fail(`${seriesName}[${idx}]: invalid month`);
  }
  if (typeof rec.product_slug !== 'string' || !rec.product_slug) {
    fail(`${seriesName}[${idx}]: missing product_slug`);
  }
  if (typeof rec.product !== 'string' || !rec.product) {
    fail(`${seriesName}[${idx}]: missing product`);
  }
  if (typeof rec.source_product !== 'string' || !rec.source_product) {
    fail(`${seriesName}[${idx}]: missing source_product`);
  }
  if (typeof rec.provisional !== 'boolean') {
    fail(`${seriesName}[${idx}]: provisional must be boolean`);
  }
  if (typeof rec.updated_date !== 'string') {
    fail(`${seriesName}[${idx}]: updated_date must be string`);
  }
}

export function validateStatsOutput(bundle) {
  if (!bundle || typeof bundle !== 'object') fail('Bundle must be an object');
  const { consumption, production, trade, products, meta } = bundle;

  if (!Array.isArray(consumption?.records) || consumption.records.length === 0) {
    fail('consumption.records cannot be empty');
  }
  if (!Array.isArray(production?.records) || production.records.length === 0) {
    fail('production.records cannot be empty');
  }
  if (!Array.isArray(trade?.records) || trade.records.length === 0) {
    fail('trade.records cannot be empty');
  }
  if (!Array.isArray(trade?.totals)) {
    fail('trade.totals must be an array');
  }
  if (!Array.isArray(products?.products) || products.products.length === 0) {
    fail('products.products cannot be empty');
  }
  if (!meta || typeof meta !== 'object') {
    fail('meta must be an object');
  }

  let minPeriod = '9999-99';
  let maxPeriod = '0000-00';

  for (const [seriesName, list] of [
    ['consumption', consumption.records],
    ['production', production.records],
  ]) {
    const seen = new Set();
    for (const [i, rec] of list.entries()) {
      checkCommonRecord(rec, seriesName, i);
      if (rec.unit !== "'000 MT") fail(`${seriesName}[${i}]: invalid unit`);
      if (typeof rec.quantity_kt !== 'number' || !Number.isFinite(rec.quantity_kt) || rec.quantity_kt < 0) {
        fail(`${seriesName}[${i}]: quantity_kt must be a finite non-negative number`);
      }
      const key = `${rec.period}|${rec.product_slug}`;
      if (seen.has(key)) fail(`${seriesName}[${i}]: duplicate record for ${key}`);
      seen.add(key);
      if (rec.period < minPeriod) minPeriod = rec.period;
      if (rec.period > maxPeriod) maxPeriod = rec.period;
    }
  }

  const seenTrade = new Set();
  for (const [i, rec] of trade.records.entries()) {
    checkCommonRecord(rec, 'trade', i);
    if (rec.trade !== 'import' && rec.trade !== 'export') {
      fail(`trade[${i}]: trade must be 'import' or 'export'`);
    }
    let hasValue = false;
    for (const metricKey of ['quantity_kt', 'value_inr_crore', 'value_usd_million']) {
      const val = rec[metricKey];
      if (val !== null) {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
          fail(`trade[${i}]: ${metricKey} must be a finite non-negative number or null`);
        }
        hasValue = true;
      }
    }
    if (!hasValue) fail(`trade[${i}]: at least one trade quantity or value is required`);
    const key = `${rec.period}|${rec.trade}|${rec.product_slug}`;
    if (seenTrade.has(key)) fail(`trade[${i}]: duplicate record for ${key}`);
    seenTrade.add(key);
    if (rec.period < minPeriod) minPeriod = rec.period;
    if (rec.period > maxPeriod) maxPeriod = rec.period;
  }

  const counts = meta.counts || {};
  if (
    counts.consumption !== consumption.records.length ||
    counts.production !== production.records.length ||
    counts.trade !== trade.records.length ||
    counts.products !== products.products.length
  ) {
    fail('meta.counts disagrees with record counts');
  }
  if (meta.first_period !== minPeriod || meta.last_period !== maxPeriod) {
    fail(`meta period bounds (${meta.first_period}..${meta.last_period}) disagree with data (${minPeriod}..${maxPeriod})`);
  }

  return bundle;
}
