// Validates the five stored statistics files (data/stats/*.json) before the API serves or swaps them.
// Prevents malformed, partial, future-dated, or regressed statistics datasets from replacing valid memory state.

export class StatsDatasetError extends Error {}

const PERIOD_RE = /^\d{4}-\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const MAX_RECORDS = 100000;

const show = (value) => {
  const text = String(value ?? '').replace(/[^ -~]/g, '?');
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
};

const fail = (message) => {
  const safe = String(message).replace(/[^ -~]/g, '?');
  throw new StatsDatasetError(safe.length > 260 ? `${safe.slice(0, 257)}...` : safe);
};

function isValidPeriod(value) {
  if (typeof value !== 'string' || !PERIOD_RE.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function checkText(obj, key, max, label) {
  const val = obj?.[key];
  if (typeof val !== 'string' || val.trim().length === 0 || val.length > max) {
    fail(`${label}: ${key} must be text of 1 to ${max} characters`);
  }
  return val;
}

function checkCommonRecord(rec, seriesName, idx) {
  if (!rec || typeof rec !== 'object') fail(`${seriesName}[${idx}] is not an object`);
  if (!isValidPeriod(rec.period)) fail(`${seriesName}[${idx}]: invalid period "${show(rec.period)}"`);
  if (!Number.isInteger(rec.year) || rec.year < 1990 || rec.year > 2100) {
    fail(`${seriesName}[${idx}]: invalid year`);
  }
  if (!Number.isInteger(rec.month) || rec.month < 1 || rec.month > 12) {
    fail(`${seriesName}[${idx}]: invalid month`);
  }
  const expectedPeriod = `${rec.year}-${String(rec.month).padStart(2, '0')}`;
  if (rec.period !== expectedPeriod) {
    fail(`${seriesName}[${idx}]: period ${show(rec.period)} disagrees with year/month`);
  }
  checkText(rec, 'product_slug', 80, `${seriesName}[${idx}]`);
  checkText(rec, 'product', 160, `${seriesName}[${idx}]`);
  checkText(rec, 'source_product', 200, `${seriesName}[${idx}]`);
  if (typeof rec.provisional !== 'boolean') {
    fail(`${seriesName}[${idx}]: provisional must be boolean`);
  }
  if (typeof rec.updated_date !== 'string') {
    fail(`${seriesName}[${idx}]: updated_date must be string`);
  }
}

function cleanMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) fail('meta.json is not an object');
  const source = checkText(meta, 'source', 100, 'meta.json');
  const attribution = checkText(meta, 'attribution', 500, 'meta.json');
  if (!/Petroleum Planning & Analysis Cell \(PPAC\)/i.test(attribution)) {
    fail('meta.json: attribution must credit Petroleum Planning & Analysis Cell (PPAC)');
  }
  const sourceUrl = checkText(meta, 'source_url', 500, 'meta.json');
  let parsed = null;
  try {
    parsed = new URL(sourceUrl);
  } catch {
    // fails below
  }
  if (!parsed || parsed.protocol !== 'https:' || !parsed.hostname) {
    fail('meta.json: source_url must be an https URL');
  }
  const fetchedAt = checkText(meta, 'fetched_at', 40, 'meta.json');
  if (!ISO_INSTANT_RE.test(fetchedAt) || Number.isNaN(Date.parse(fetchedAt))) {
    fail('meta.json: fetched_at must be a UTC ISO timestamp');
  }
  const vintage = typeof meta.vintage === 'string' && meta.vintage.length > 0 ? meta.vintage : '';
  if (vintage && !isRealDate(vintage)) {
    fail(`meta.json: vintage must be YYYY-MM-DD (got "${show(vintage)}")`);
  }
  const firstPeriod = meta.first_period;
  const lastPeriod = meta.last_period;
  if (!isValidPeriod(firstPeriod) || !isValidPeriod(lastPeriod) || firstPeriod > lastPeriod) {
    fail(`meta.json: invalid period bounds "${show(firstPeriod)}".."${show(lastPeriod)}"`);
  }
  if (!meta.counts || typeof meta.counts !== 'object') {
    fail('meta.json: counts object is required');
  }
  for (const key of ['consumption', 'production', 'trade', 'products']) {
    if (!Number.isInteger(meta.counts[key]) || meta.counts[key] < 0) {
      fail(`meta.json: counts.${key} must be a non-negative integer`);
    }
  }
  if (!meta.resources || typeof meta.resources !== 'object') {
    fail('meta.json: resources object is required');
  }
  const resources = {};
  for (const key of ['consumption', 'production', 'trade']) {
    resources[key] = checkText(meta.resources, key, 120, 'meta.json resources');
  }

  return {
    source,
    attribution,
    source_url: sourceUrl,
    fetched_at: fetchedAt,
    vintage,
    first_period: firstPeriod,
    last_period: lastPeriod,
    counts: {
      consumption: meta.counts.consumption,
      production: meta.counts.production,
      trade: meta.counts.trade,
      products: meta.counts.products,
    },
    resources,
  };
}

/**
 * Validates all five stats files together and strips unknown meta properties.
 * When `current` meta is supplied, refuses any regression (fewer rows, narrower period window)
 * or datasets from a future month beyond today in India.
 */
export function validateStatsDataset(dataset, { current = null, now = new Date() } = {}) {
  if (!dataset || typeof dataset !== 'object') fail('stats dataset is not an object');
  const { consumption, production, trade, products, meta } = dataset;
  const cleanedMeta = cleanMeta(meta);

  if (!Array.isArray(consumption?.records) || consumption.records.length === 0) {
    fail('consumption.json has no records');
  }
  if (!Array.isArray(production?.records) || production.records.length === 0) {
    fail('production.json has no records');
  }
  if (!Array.isArray(trade?.records) || trade.records.length === 0) {
    fail('trade.json has no records');
  }
  if (!Array.isArray(trade?.totals)) {
    fail('trade.json totals must be an array');
  }
  if (!Array.isArray(products?.products) || products.products.length === 0) {
    fail('products.json has no products');
  }

  for (const [name, len] of [
    ['consumption', consumption.records.length],
    ['production', production.records.length],
    ['trade', trade.records.length],
  ]) {
    if (len > MAX_RECORDS) fail(`${name}.json exceeds ${MAX_RECORDS} records`);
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
      if (rec.unit !== "'000 MT") {
        fail(`${seriesName}[${i}]: invalid unit "${show(rec.unit)}"`);
      }
      if (typeof rec.quantity_kt !== 'number' || !Number.isFinite(rec.quantity_kt) || rec.quantity_kt < 0) {
        fail(`${seriesName}[${i}]: invalid quantity_kt`);
      }
      const key = `${rec.period}|${rec.product_slug}`;
      if (seen.has(key)) fail(`${seriesName}[${i}]: duplicate key ${show(key)}`);
      seen.add(key);
      if (rec.period < minPeriod) minPeriod = rec.period;
      if (rec.period > maxPeriod) maxPeriod = rec.period;
    }
  }

  const seenTrade = new Set();
  for (const [i, rec] of trade.records.entries()) {
    checkCommonRecord(rec, 'trade', i);
    if (rec.trade !== 'import' && rec.trade !== 'export') {
      fail(`trade[${i}]: invalid trade "${show(rec.trade)}"`);
    }
    let hasMetric = false;
    for (const metricKey of ['quantity_kt', 'value_inr_crore', 'value_usd_million']) {
      const val = rec[metricKey];
      if (val !== null) {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
          fail(`trade[${i}]: invalid ${metricKey}`);
        }
        hasMetric = true;
      }
    }
    if (!hasMetric) fail(`trade[${i}]: all trade metrics are null`);
    const key = `${rec.period}|${rec.trade}|${rec.product_slug}`;
    if (seenTrade.has(key)) fail(`trade[${i}]: duplicate key ${show(key)}`);
    seenTrade.add(key);
    if (rec.period < minPeriod) minPeriod = rec.period;
    if (rec.period > maxPeriod) maxPeriod = rec.period;
  }

  for (const [i, prod] of products.products.entries()) {
    checkText(prod, 'slug', 80, `products[${i}]`);
    checkText(prod, 'name', 160, `products[${i}]`);
    if (!Array.isArray(prod.series) || prod.series.length === 0) {
      fail(`products[${i}]: series must be non-empty array`);
    }
  }

  if (
    cleanedMeta.counts.consumption !== consumption.records.length ||
    cleanedMeta.counts.production !== production.records.length ||
    cleanedMeta.counts.trade !== trade.records.length ||
    cleanedMeta.counts.products !== products.products.length
  ) {
    fail('meta.json counts disagree with dataset file lengths');
  }

  if (cleanedMeta.first_period !== minPeriod || cleanedMeta.last_period !== maxPeriod) {
    fail(`meta.json period bounds (${show(cleanedMeta.first_period)}..${show(cleanedMeta.last_period)}) disagree with records (${minPeriod}..${maxPeriod})`);
  }

  const todayIstPeriod = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 7);
  if (maxPeriod > todayIstPeriod) {
    fail(`stats dataset ends at ${maxPeriod}, which is in the future compared to ${todayIstPeriod}`);
  }

  if (current) {
    if (current.last_period && cleanedMeta.last_period < current.last_period) {
      fail(`stats dataset ends at ${cleanedMeta.last_period}, older than ${current.last_period} already loaded`);
    }
    if (current.first_period && cleanedMeta.first_period > current.first_period) {
      fail(`stats dataset starts later (${cleanedMeta.first_period}) than ${current.first_period} already loaded`);
    }
    for (const k of ['consumption', 'production', 'trade', 'products']) {
      if (current.counts?.[k] && cleanedMeta.counts[k] < current.counts[k]) {
        fail(`stats dataset has fewer ${k} records (${cleanedMeta.counts[k]}) than ${current.counts[k]} already loaded`);
      }
    }
  }

  return {
    consumption,
    production,
    trade,
    products,
    meta: cleanedMeta,
  };
}
