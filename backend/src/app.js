import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { ApiError, CITIES, FuelService } from './fuel-service.js';
import { DataStore, StatsStore } from './data-store.js';
import { StatsService, unavailableStatsError } from './stats-service.js';

const NAME = 'India Petroleum API (PPAC fuel prices)';
export const ATTRIBUTION_FALLBACK =
  'Source: Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India';
const ENDPOINTS = [
  'GET /health',
  'GET /v1/prices/latest',
  'GET /v1/prices?from=YYYY-MM-DD&to=YYYY-MM-DD[&city=][&fuel=]',
  'GET /v1/prices/changes[?from=&to=&city=&fuel=]',
  'GET /v1/cities',
  'GET /v1/meta',
  'GET /v1/consumption',
  'GET /v1/production',
  'GET /v1/trade',
  'GET /v1/products',
  'GET /v1/stats/latest',
];
// Error codes documented in apiReference.js and raised by FuelService / StatsService.
const DOCUMENTED_STATS_ERRORS = [
  'UNKNOWN_PRODUCT',
  'UNKNOWN_TRADE',
  'UNKNOWN_SERIES',
  'INVALID_YEAR',
  'INVALID_MONTH',
  'INVALID_PERIOD',
];
const distDir = fileURLToPath(new URL('../../frontend/dist', import.meta.url));
const PAGES = ['/', '/statistics', '/docs', '/playground', '/status', '/guides', '/about'];

export function createApp(options = {}) {
  const app = express();
  const fuel = options.fuelService ?? new FuelService({ dataDir: options.dataDir });
  const store = new DataStore({ service: fuel, remote: options.remote ?? null });

  let stats = options.statsService ?? null;
  let statsLoadError = null;
  if (!stats) {
    try {
      stats = new StatsService({ dataDir: options.statsDataDir });
    } catch (err) {
      statsLoadError = err?.message || 'Statistics dataset unavailable';
    }
  }
  const statsStore = stats ? new StatsStore({ service: stats, remote: options.statsRemote ?? null }) : null;

  // Before any data answer: refresh from the repository if the TTL has passed. It never rejects or blocks long.
  const refresh = (req, res, next) =>
    Promise.all([store.ensureFresh(), statsStore ? statsStore.ensureFresh() : Promise.resolve()]).then(() => next(), next);

  app.set('trust proxy', options.trustProxy ?? 1);
  app.disable('x-powered-by');

  app.use(cors({ origin: '*', methods: ['GET', 'HEAD', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Accept'] }));

  if (options.rateLimit !== false) {
    app.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: options.rateLimitMax ?? 100,
        // Responses are cached on the CDN, so per-caller RateLimit headers would go stale.
        standardHeaders: false,
        legacyHeaders: false,
        handler: (req, res) =>
          res.status(429).json({
            success: false,
            error: { code: 'RATE_LIMITED', message: 'Too many requests. The limit is 100 requests per 15 minutes per IP address on each server instance.' },
          }),
      }),
    );
  }

  const ok = (res, data, meta = {}) => {
    const { source_posted_date: posted, fetched_at: fetched, attribution } = fuel.meta;
    res.status(200).json({
      success: true,
      data,
      meta: {
        ...meta,
        attribution: attribution ?? ATTRIBUTION_FALLBACK,
        source_posted_date: posted,
        latest_fetched_at: fetched,
      },
    });
  };

  const okStats = (res, data, meta = {}) => {
    const sm = stats.meta;
    res.status(200).json({
      success: true,
      data,
      meta: {
        ...meta,
        attribution: sm.attribution ?? ATTRIBUTION_FALLBACK,
        vintage: sm.vintage,
        fetched_at: sm.fetched_at,
        latest_fetched_at: sm.fetched_at,
        source_url: sm.source_url,
      },
    });
  };

  const statsSummary = () => {
    if (!stats || !statsStore) {
      return {
        available: false,
        data_source: 'unavailable',
        refresh_error: statsLoadError,
      };
    }
    const status = statsStore.status();
    return {
      first_period: stats.meta.first_period,
      last_period: stats.meta.last_period,
      counts: stats.meta.counts,
      vintage: stats.meta.vintage,
      fetched_at: stats.meta.fetched_at,
      ...status,
    };
  };

  const info = (req, res) =>
    ok(res, {
      name: NAME,
      description:
        'Free, keyless REST API for official daily retail petrol and diesel prices in Delhi, Mumbai, Chennai and Kolkata since 16 June 2017 and monthly PPAC petroleum statistics, from PPAC.',
      coverage: fuel.coverage(),
      statistics: statsSummary(),
      data_source: store.status().data_source,
      endpoints: ENDPOINTS,
      rate_limit: '100 requests per 15 minutes per IP address, counted on each server instance',
      status: 'operational',
      documented_stats_errors: DOCUMENTED_STATS_ERRORS.length,
    });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false }));
    const sendPage = (file) => (req, res, next) => (req.accepts(['json', 'html']) === 'html' ? res.sendFile(path.join(distDir, file)) : next());
    for (const page of PAGES) app.get(page, sendPage(page === '/' ? 'index.html' : `${page.slice(1)}/index.html`));
    app.get('/guides/:id', (req, res, next) =>
      req.accepts(['json', 'html']) === 'html' && /^[a-z0-9-]+$/.test(req.params.id) && fs.existsSync(path.join(distDir, 'guides', req.params.id, 'index.html'))
        ? res.sendFile(path.join(distDir, 'guides', req.params.id, 'index.html'))
        : next());
  }
  app.get('/', refresh, info);
  app.get('/health', refresh, info);

  const v1 = express.Router();
  v1.use(refresh);
  v1.get('/prices/latest', (req, res) => {
    const day = fuel.latest();
    ok(res, day, { count: 1, last_change: fuel.lastChanges() });
  });

  v1.get('/prices', (req, res) => {
    const window = fuel.window(req.query, { required: true });
    const filters = fuel.filters(req.query);
    const data = fuel.prices({ ...window, ...filters });
    ok(res, data, {
      count: data.length,
      from: window.from,
      to: window.to,
      city: filters.city ?? 'all',
      fuel: filters.fuel ?? 'all',
      coverage: fuel.coverage(),
    });
  });

  v1.get('/prices/changes', (req, res) => {
    const window = fuel.window(req.query, { required: false });
    const filters = fuel.filters(req.query);
    const data = fuel.changes({ ...window, ...filters });
    ok(res, data, {
      count: data.length,
      from: window.from,
      to: window.to,
      window_defaulted: window.defaulted,
      city: filters.city ?? 'all',
      fuel: filters.fuel ?? 'all',
      coverage: fuel.coverage(),
    });
  });

  v1.get('/cities', (req, res) => ok(res, CITIES, { count: CITIES.length }));
  v1.get('/meta', (req, res) =>
    ok(
      res,
      {
        ...fuel.provenance(),
        ...store.status(),
        statistics: stats && statsStore ? { ...stats.provenance(), ...statsStore.status() } : statsSummary(),
      },
      {},
    ),
  );

  const requireStats = (req, res, next) => (stats ? next() : next(unavailableStatsError(statsLoadError)));

  v1.get('/consumption', requireStats, (req, res) => {
    const { records, filters } = stats.getConsumption(req.query);
    okStats(res, records, { count: records.length, ...filters });
  });

  v1.get('/production', requireStats, (req, res) => {
    const { records, filters } = stats.getProduction(req.query);
    okStats(res, records, { count: records.length, ...filters });
  });

  v1.get('/trade', requireStats, (req, res) => {
    const { records, filters } = stats.getTrade(req.query);
    okStats(res, records, { count: records.length, ...filters });
  });

  v1.get('/products', requireStats, (req, res) => {
    const { products, filters } = stats.getProducts(req.query);
    okStats(res, products, { count: products.length, ...filters });
  });

  v1.get('/stats/latest', requireStats, (req, res) => {
    const latest = stats.latest();
    okStats(res, latest, { period: latest.period, periods: latest.periods });
  });

  app.use('/v1', v1);

  app.use((req, res) => {
    if (req.accepts(['json', 'html']) === 'html' && !req.path.startsWith('/v1/') && fs.existsSync(path.join(distDir, '404.html'))) {
      return res.status(404).sendFile(path.join(distDir, '404.html'));
    }
    return res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: `Route '${req.method} ${req.path}' not found. See GET /health for the endpoint list.` },
    });
  });

  // Express 5 runs a 4-argument handler for errors from routes and middleware alike.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof ApiError) {
      return res.status(err.status).json({ success: false, error: { code: err.code, message: err.message, ...err.extra } });
    }
    if (!options.quiet) console.error(err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'An unexpected internal server error occurred.' } });
  });

  return { app, fuel, store, stats, statsStore };
}
