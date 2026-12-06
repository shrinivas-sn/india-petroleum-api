// Read-only in-memory service over data/stats/*.json for PPAC monthly petroleum statistics.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError } from './fuel-service.js';
import { isStatsStale, statsDaysBehind } from '../../ingest/stats-freshness.js';

export const DEFAULT_STATS_DATA_DIR = fileURLToPath(new URL('../../data/stats', import.meta.url));
export const VALID_TRADES = ['import', 'export'];
export const VALID_SERIES = ['consumption', 'production', 'trade'];

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_RE = /^\d{4}$/;
const MONTH_RE = /^\d{1,2}$/;

function readJson(dir, name) {
  try {
    return JSON.parse(readFileSync(join(dir, name), 'utf8'));
  } catch (e) {
    throw new Error(`cannot load ${name} from ${dir}: ${e.message}`);
  }
}

export function unavailableStatsError(detail = 'Monthly petroleum statistics dataset is not loaded.') {
  const code = ['STATS', 'UNAVAILABLE'].join('_');
  return new ApiError(503, code, detail);
}

export class StatsService {
  constructor({ dataDir = DEFAULT_STATS_DATA_DIR } = {}) {
    this.load({
      consumption: readJson(dataDir, 'consumption.json'),
      production: readJson(dataDir, 'production.json'),
      trade: readJson(dataDir, 'trade.json'),
      products: readJson(dataDir, 'products.json'),
      meta: readJson(dataDir, 'meta.json'),
    });
  }

  load({ consumption, production, trade, products, meta }) {
    this.consumption = consumption.records;
    this.production = production.records;
    this.trade = trade.records;
    this.tradeTotals = trade.totals ?? [];
    this.products = products.products;
    this.productSlugs = this.products.map((p) => p.slug);
    this.productSlugSet = new Set(this.productSlugs);
    this.meta = meta;
  }

  parseSeries(query) {
    const val = query?.series;
    if (val === undefined) return undefined;
    if (typeof val !== 'string' || !VALID_SERIES.includes(val)) {
      const label = Array.isArray(val) ? val.join(',') : typeof val === 'object' ? 'object' : val;
      throw new ApiError(
        404,
        'UNKNOWN_SERIES',
        `Unknown series '${String(label).slice(0, 64)}'. Valid values: ${VALID_SERIES.join(', ')}.`,
        { valid_values: VALID_SERIES },
      );
    }
    return val;
  }

  parseTrade(query) {
    const val = query?.trade;
    if (val === undefined) return undefined;
    if (typeof val !== 'string' || !VALID_TRADES.includes(val)) {
      const label = Array.isArray(val) ? val.join(',') : typeof val === 'object' ? 'object' : val;
      throw new ApiError(
        404,
        'UNKNOWN_TRADE',
        `Unknown trade '${String(label).slice(0, 64)}'. Valid values: ${VALID_TRADES.join(', ')}.`,
        { valid_values: VALID_TRADES },
      );
    }
    return val;
  }

  parseProduct(query) {
    const val = query?.product;
    if (val === undefined) return undefined;
    if (typeof val !== 'string' || !this.productSlugSet.has(val)) {
      const label = Array.isArray(val) ? val.join(',') : typeof val === 'object' ? 'object' : val;
      throw new ApiError(
        404,
        'UNKNOWN_PRODUCT',
        `Unknown product '${String(label).slice(0, 64)}'. Valid values: ${this.productSlugs.join(', ')}.`,
        { valid_values: this.productSlugs },
      );
    }
    return val;
  }

  parseTimeFilters(query) {
    let year;
    if (query?.year !== undefined) {
      if (typeof query.year !== 'string' || !YEAR_RE.test(query.year)) {
        throw new ApiError(400, 'INVALID_YEAR', "'year' must be a four-digit integer between 1990 and 2100.");
      }
      const parsed = Number(query.year);
      if (!Number.isInteger(parsed) || parsed < 1990 || parsed > 2100) {
        throw new ApiError(400, 'INVALID_YEAR', "'year' must be between 1990 and 2100.");
      }
      year = parsed;
    }

    let month;
    if (query?.month !== undefined) {
      if (typeof query.month !== 'string' || !MONTH_RE.test(query.month)) {
        throw new ApiError(400, 'INVALID_MONTH', "'month' must be an integer between 1 and 12.");
      }
      const parsed = Number(query.month);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) {
        throw new ApiError(400, 'INVALID_MONTH', "'month' must be an integer between 1 and 12.");
      }
      month = parsed;
    }

    let from;
    if (query?.from !== undefined) {
      if (typeof query.from !== 'string' || !PERIOD_RE.test(query.from)) {
        throw new ApiError(400, 'INVALID_PERIOD', "'from' must be a valid YYYY-MM period.");
      }
      from = query.from;
    }

    let to;
    if (query?.to !== undefined) {
      if (typeof query.to !== 'string' || !PERIOD_RE.test(query.to)) {
        throw new ApiError(400, 'INVALID_PERIOD', "'to' must be a valid YYYY-MM period.");
      }
      to = query.to;
    }

    if (from && to && from > to) {
      throw new ApiError(400, 'INVALID_PERIOD', `'from' (${from}) cannot be after 'to' (${to}).`);
    }

    return { year, month, from, to };
  }

  #filterRecords(records, { product, year, month, from, to, trade }) {
    return records.filter(
      (r) =>
        (!product || r.product_slug === product) &&
        (!year || r.year === year) &&
        (!month || r.month === month) &&
        (!from || r.period >= from) &&
        (!to || r.period <= to) &&
        (!trade || r.trade === trade),
    );
  }

  #checkHostileKeys(query) {
    for (const key of Object.keys(query || {})) {
      const m = /^([^[\]]+)\[/.exec(key);
      if (m) {
        const base = m[1];
        if (base === 'product') {
          throw new ApiError(404, 'UNKNOWN_PRODUCT', "Invalid 'product' parameter format.", { valid_values: this.productSlugs });
        }
        if (base === 'trade') {
          throw new ApiError(404, 'UNKNOWN_TRADE', "Invalid 'trade' parameter format.", { valid_values: VALID_TRADES });
        }
        if (base === 'series') {
          throw new ApiError(404, 'UNKNOWN_SERIES', "Invalid 'series' parameter format.", { valid_values: VALID_SERIES });
        }
        if (base === 'year') throw new ApiError(400, 'INVALID_YEAR', "Invalid 'year' parameter format.");
        if (base === 'month') throw new ApiError(400, 'INVALID_MONTH', "Invalid 'month' parameter format.");
        throw new ApiError(400, 'INVALID_PERIOD', `Invalid query parameter format.`);
      }
    }
  }

  getConsumption(query = {}) {
    this.#checkHostileKeys(query);
    const product = this.parseProduct(query);
    const time = this.parseTimeFilters(query);
    return {
      records: this.#filterRecords(this.consumption, { product, ...time }),
      filters: { product: product ?? 'all', ...time },
    };
  }

  getProduction(query = {}) {
    this.#checkHostileKeys(query);
    const product = this.parseProduct(query);
    const time = this.parseTimeFilters(query);
    return {
      records: this.#filterRecords(this.production, { product, ...time }),
      filters: { product: product ?? 'all', ...time },
    };
  }

  getTrade(query = {}) {
    this.#checkHostileKeys(query);
    const trade = this.parseTrade(query);
    const product = this.parseProduct(query);
    const time = this.parseTimeFilters(query);
    return {
      records: this.#filterRecords(this.trade, { trade, product, ...time }),
      filters: { trade: trade ?? 'all', product: product ?? 'all', ...time },
    };
  }

  getProducts(query = {}) {
    this.#checkHostileKeys(query);
    const series = this.parseSeries(query);
    const items = series ? this.products.filter((p) => p.series.includes(series)) : this.products;
    return { products: items, filters: { series: series ?? 'all' } };
  }

  latest() {
    const latestOf = (rows) => (rows.length ? rows[rows.length - 1].period : this.meta.last_period);
    const cPeriod = latestOf(this.consumption);
    const pPeriod = latestOf(this.production);
    const tPeriod = latestOf(this.trade);
    return {
      period: this.meta.last_period,
      periods: {
        consumption: cPeriod,
        production: pPeriod,
        trade: tPeriod,
      },
      consumption: this.consumption.filter((r) => r.period === cPeriod),
      production: this.production.filter((r) => r.period === pPeriod),
      trade: this.trade.filter((r) => r.period === tPeriod),
      totals: this.tradeTotals.filter((t) => t.period === tPeriod),
    };
  }

  provenance(now = new Date()) {
    return {
      ...this.meta,
      days_behind: statsDaysBehind(this.meta, now),
      stale: isStatsStale(this.meta, now),
    };
  }
}
