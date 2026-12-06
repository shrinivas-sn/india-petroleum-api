import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

const listen = (app) =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });

async function get(url, path) {
  const res = await fetch(`${url}${path}`);
  return { status: res.status, headers: res.headers, body: await res.json() };
}

let server;
let baseUrl;
let mainApp;

test.before(async () => {
  const created = createApp({ rateLimit: false, quiet: true });
  mainApp = created.app;
  ({ server, url: baseUrl } = await listen(mainApp));
});

test.after(() => new Promise((resolve) => server.close(resolve)));

function assertStatsMeta(body) {
  assert.equal(body.success, true);
  assert.match(body.meta.attribution, /Petroleum Planning & Analysis Cell \(PPAC\)/);
  assert.ok(body.meta.vintage || body.meta.fetched_at, 'dataset vintage or fetched_at must be present');
}

test('trust proxy is set to 1 on Express app', () => {
  assert.equal(mainApp.get('trust proxy'), 1);
});

test('keyless GET /v1/consumption, /v1/production, /v1/trade, /v1/products, /v1/stats/latest return valid normalized JSON', async () => {
  const products = await get(baseUrl, '/v1/products');
  assert.equal(products.status, 200);
  assertStatsMeta(products.body);
  assert.ok(Array.isArray(products.body.data) && products.body.data.length > 0);
  const sampleProduct = products.body.data[0];
  assert.ok(sampleProduct.slug && sampleProduct.name && Array.isArray(sampleProduct.series));

  const consumption = await get(baseUrl, '/v1/consumption');
  assert.equal(consumption.status, 200);
  assertStatsMeta(consumption.body);
  assert.ok(consumption.body.data.length > 0);
  assert.equal(consumption.body.meta.count, consumption.body.data.length);
  assert.equal(consumption.body.data[0].unit, "'000 MT");
  assert.equal(typeof consumption.body.data[0].provisional, 'boolean');
  assert.equal(typeof consumption.body.data[0].quantity_kt, 'number');

  const production = await get(baseUrl, '/v1/production');
  assert.equal(production.status, 200);
  assertStatsMeta(production.body);
  assert.ok(production.body.data.length > 0);
  assert.equal(production.body.data[0].unit, "'000 MT");
  assert.equal(typeof production.body.data[0].provisional, 'boolean');

  const trade = await get(baseUrl, '/v1/trade');
  assert.equal(trade.status, 200);
  assertStatsMeta(trade.body);
  assert.ok(trade.body.data.length > 0);
  assert.ok(['import', 'export'].includes(trade.body.data[0].trade));
  assert.equal(typeof trade.body.data[0].provisional, 'boolean');
  assert.ok('value_inr_crore' in trade.body.data[0] && 'value_usd_million' in trade.body.data[0]);

  const latest = await get(baseUrl, '/v1/stats/latest');
  assert.equal(latest.status, 200);
  assertStatsMeta(latest.body);
  assert.ok(latest.body.data.consumption && latest.body.data.production && latest.body.data.trade);
});

test('filters by product, year, month, from/to, trade, and series work and empty valid filters return 200 count 0', async () => {
  const prodList = await get(baseUrl, '/v1/products?series=consumption');
  assert.equal(prodList.status, 200);
  assert.ok(prodList.body.data.every((p) => p.series.includes('consumption')));
  const slug = prodList.body.data[0].slug;

  const filtered = await get(baseUrl, `/v1/consumption?product=${encodeURIComponent(slug)}&year=2024&month=1`);
  assert.equal(filtered.status, 200);
  assert.ok(filtered.body.data.every((r) => r.product_slug === slug && r.year === 2024 && r.month === 1));

  const range = await get(baseUrl, '/v1/production?from=2024-01&to=2024-03');
  assert.equal(range.status, 200);
  assert.ok(range.body.data.every((r) => r.period >= '2024-01' && r.period <= '2024-03'));

  const imp = await get(baseUrl, '/v1/trade?trade=import');
  assert.equal(imp.status, 200);
  assert.ok(imp.body.data.length > 0 && imp.body.data.every((r) => r.trade === 'import'));

  const empty = await get(baseUrl, '/v1/consumption?from=2010-01&to=2010-06');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.data, []);
  assert.equal(empty.body.meta.count, 0);
});

test('invalid parameters and unknown values return 400 or 404 JSON error envelopes', async () => {
  const badProduct = await get(baseUrl, '/v1/consumption?product=unicorn-fuel');
  assert.equal(badProduct.status, 404);
  assert.equal(badProduct.body.success, false);
  assert.equal(badProduct.body.error.code, 'UNKNOWN_PRODUCT');
  assert.ok(Array.isArray(badProduct.body.error.valid_values));

  const badTrade = await get(baseUrl, '/v1/trade?trade=barter');
  assert.equal(badTrade.status, 404);
  assert.equal(badTrade.body.error.code, 'UNKNOWN_TRADE');
  assert.deepEqual(badTrade.body.error.valid_values, ['import', 'export']);

  const badSeries = await get(baseUrl, '/v1/products?series=retail');
  assert.equal(badSeries.status, 404);
  assert.equal(badSeries.body.error.code, 'UNKNOWN_SERIES');

  const badYear = await get(baseUrl, '/v1/consumption?year=notayear');
  assert.equal(badYear.status, 400);
  assert.equal(badYear.body.error.code, 'INVALID_YEAR');

  const badMonth = await get(baseUrl, '/v1/production?month=13');
  assert.equal(badMonth.status, 400);
  assert.equal(badMonth.body.error.code, 'INVALID_MONTH');

  const badPeriod = await get(baseUrl, '/v1/trade?from=2024-06&to=2024-01');
  assert.equal(badPeriod.status, 400);
  assert.equal(badPeriod.body.error.code, 'INVALID_PERIOD');
});

test('/v1/meta and /health keep Module A fields and add statistics metadata; Module A price endpoints stay intact', async () => {
  const meta = await get(baseUrl, '/v1/meta');
  assert.equal(meta.status, 200);
  assert.equal(meta.body.data.source, 'PPAC');
  assert.ok(typeof meta.body.data.day_count === 'number');
  assert.ok(meta.body.data.statistics, 'meta.data.statistics block missing');
  assert.ok(meta.body.data.statistics.first_period && meta.body.data.statistics.last_period);
  assert.ok(meta.body.data.statistics.counts);
  assert.ok('data_source' in meta.body.data.statistics && 'refresh_error' in meta.body.data.statistics);

  const health = await get(baseUrl, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.data.status, 'operational');
  assert.ok(health.body.data.coverage && health.body.data.statistics);

  const pricesLatest = await get(baseUrl, '/v1/prices/latest');
  assert.equal(pricesLatest.status, 200);
  assert.ok(pricesLatest.body.data.petrol && pricesLatest.body.data.diesel);

  const cities = await get(baseUrl, '/v1/cities');
  assert.equal(cities.status, 200);
  assert.equal(cities.body.data.length, 4);
});

test('all five new /v1 statistics endpoints enforce express-rate-limit 429 RATE_LIMITED', async () => {
  const endpoints = ['/v1/consumption', '/v1/production', '/v1/trade', '/v1/products', '/v1/stats/latest'];
  for (const path of endpoints) {
    const { app } = createApp({ rateLimitMax: 1, quiet: true });
    const { server: rlServer, url: rlUrl } = await listen(app);
    try {
      const first = await get(rlUrl, path);
      assert.equal(first.status, 200, `${path} first request`);
      const second = await get(rlUrl, path);
      assert.equal(second.status, 429, `${path} rate-limited request`);
      assert.equal(second.body.success, false);
      assert.equal(second.body.error.code, 'RATE_LIMITED');
    } finally {
      await new Promise((resolve) => rlServer.close(resolve));
    }
  }
});
