import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

let server;
let baseUrl;

test.before(async () => {
  const { app } = createApp({ rateLimit: false, quiet: true });
  ({ server, url: baseUrl } = await listen(app));
});

test.after(() => new Promise((resolve) => server.close(resolve)));

test('Express 5 repeated array and object query params return 400 or 404 JSON envelopes, never 500', async () => {
  const hostileQueries = [
    '/v1/consumption?product=hsd&product=ms',
    '/v1/consumption?year=2024&year=2025',
    '/v1/consumption?month=1&month=2',
    '/v1/consumption?from=2024-01&from=2024-02',
    '/v1/production?product[slug]=hsd',
    '/v1/production?year[$ne]=2024',
    '/v1/trade?trade=import&trade=export',
    '/v1/trade?trade[0]=import',
    '/v1/products?series=consumption&series=trade',
    '/v1/products?series[a]=consumption',
  ];

  for (const path of hostileQueries) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.ok(res.status === 400 || res.status === 404, `${path} returned ${res.status}`);
    assert.match(res.headers.get('content-type') || '', /application\/json/, path);
    const body = await res.json();
    assert.equal(body.success, false, path);
    assert.ok(body.error && body.error.code && body.error.message, path);
  }
});

test('unknown product, trade, series and invalid year, month, period ranges return clean 400/404 envelopes', async () => {
  const cases = [
    ['/v1/consumption?product=bad-fuel', 404, 'UNKNOWN_PRODUCT'],
    ['/v1/production?product=bad-fuel', 404, 'UNKNOWN_PRODUCT'],
    ['/v1/trade?trade=swap', 404, 'UNKNOWN_TRADE'],
    ['/v1/products?series=unknown', 404, 'UNKNOWN_SERIES'],
    ['/v1/consumption?year=20', 400, 'INVALID_YEAR'],
    ['/v1/production?year=1800', 400, 'INVALID_YEAR'],
    ['/v1/trade?month=0', 400, 'INVALID_MONTH'],
    ['/v1/consumption?month=13', 400, 'INVALID_MONTH'],
    ['/v1/production?from=2024-13', 400, 'INVALID_PERIOD'],
    ['/v1/trade?from=2025-05&to=2024-05', 400, 'INVALID_PERIOD'],
  ];
  for (const [path, status, code] of cases) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, status, path);
    const body = await res.json();
    assert.equal(body.success, false, path);
    assert.equal(body.error.code, code, path);
  }
});

test('oversized query string returns 4xx JSON error and dataset remains unmodified', async () => {
  const before = await (await fetch(`${baseUrl}/v1/consumption`)).json();
  const huge = 'a'.repeat(4096);
  const res = await fetch(`${baseUrl}/v1/consumption?product=${huge}`);
  assert.ok(res.status >= 400 && res.status < 500, `oversized query returned ${res.status}`);
  const after = await (await fetch(`${baseUrl}/v1/consumption`)).json();
  assert.equal(after.meta.count, before.meta.count);
});
