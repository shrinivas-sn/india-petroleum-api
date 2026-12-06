import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { ENDPOINTS, ERRORS } from '../../frontend/src/content/apiReference.js';
import { buildOpenApiSpec } from '../../frontend/scripts/geo.mjs';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));
const manifest = JSON.parse(readFileSync(`${rootDir}/api.json`, 'utf8'));
const appSource = readFileSync(`${rootDir}/backend/src/app.js`, 'utf8');

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('api.json, apiReference ENDPOINTS, OpenAPI spec, and running Express routes agree on all Module A + B endpoints', async () => {
  const registeredV1 = [...appSource.matchAll(/v1\.get\('([^']+)'/g)].map((m) => `/v1${m[1]}`);
  const expectedV1 = [
    '/v1/prices/latest',
    '/v1/prices',
    '/v1/prices/changes',
    '/v1/cities',
    '/v1/meta',
    '/v1/consumption',
    '/v1/production',
    '/v1/trade',
    '/v1/products',
    '/v1/stats/latest',
  ];
  for (const path of expectedV1) {
    assert.ok(registeredV1.includes(path), `backend missing ${path}`);
  }

  const manifestPaths = manifest.routes.filter((r) => r.kind === 'api').map((r) => r.path.split('?')[0]);
  for (const path of expectedV1) {
    assert.ok(manifestPaths.includes(path), `api.json missing ${path}`);
  }

  const openApi = buildOpenApiSpec({ manifest });
  for (const path of ['/health', ...expectedV1]) {
    assert.ok(openApi.paths[path], `OpenAPI spec missing ${path}`);
  }

  const { app } = createApp({ rateLimit: false, quiet: true });
  const { server, url } = await listen(app);
  try {
    for (const ep of ENDPOINTS) {
      const sample = ep.example || ep.path;
      const res = await fetch(`${url}${sample}`);
      assert.equal(res.status, 200, `${sample} returned ${res.status}`);
      const body = await res.json();
      assert.equal(body.success, true, `${sample} success=false`);
      assert.ok(body.meta && body.meta.attribution, `${sample} missing attribution`);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('every documented error code in apiReference ERRORS is reproducible with matching HTTP status', async () => {
  const probes = {
    MISSING_PARAM: '/v1/prices',
    INVALID_DATE: '/v1/prices?from=2024-02-30&to=2024-03-01',
    INVALID_RANGE: '/v1/prices?from=2024-05-01&to=2024-04-01',
    RANGE_TOO_LARGE: '/v1/prices?from=2010-01-01&to=2026-01-01',
    UNKNOWN_CITY: '/v1/prices?city=pune&from=2024-01-01&to=2024-01-02',
    UNKNOWN_FUEL: '/v1/prices?fuel=jetfuel&from=2024-01-01&to=2024-01-02',
    UNKNOWN_PRODUCT: '/v1/consumption?product=invalid-slug',
    UNKNOWN_TRADE: '/v1/trade?trade=barter',
    UNKNOWN_SERIES: '/v1/products?series=retail',
    INVALID_YEAR: '/v1/consumption?year=abc',
    INVALID_MONTH: '/v1/production?month=13',
    INVALID_PERIOD: '/v1/trade?from=2024-06&to=2024-01',
    NOT_FOUND: '/v1/nonexistent-route',
  };

  for (const [, code] of ERRORS) {
    if (code === 'RATE_LIMITED' || code === 'INTERNAL_ERROR' || code === 'STATS_UNAVAILABLE') continue;
    assert.ok(probes[code], `contract test needs a probe for documented error ${code}`);
  }

  const { app } = createApp({ rateLimit: false, quiet: true });
  const { server, url } = await listen(app);
  try {
    for (const [expectedStatus, code] of ERRORS) {
      if (code === 'RATE_LIMITED' || code === 'INTERNAL_ERROR' || code === 'STATS_UNAVAILABLE') continue;
      const res = await fetch(`${url}${probes[code]}`);
      assert.equal(res.status, Number(expectedStatus), `${code} status mismatch`);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, code);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }

  assert.ok(ERRORS.some(([status, code]) => status === '503' && code === 'STATS_UNAVAILABLE'));
  const missingParent = mkdtempSync(join(tmpdir(), 'missing-stats-'));
  const missingStatsDir = join(missingParent, 'nonexistent');
  const { app: unavailableApp } = createApp({ rateLimit: false, quiet: true, statsDataDir: missingStatsDir });
  const { server: unavailableServer, url: unavailableUrl } = await listen(unavailableApp);
  try {
    for (const path of ['/v1/consumption', '/v1/stats/latest']) {
      const res = await fetch(`${unavailableUrl}${path}`);
      assert.equal(res.status, 503, `${path} should return 503 when statsDataDir is missing`);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'STATS_UNAVAILABLE');
    }
  } finally {
    await new Promise((r) => unavailableServer.close(r));
    rmSync(missingParent, { recursive: true, force: true });
  }
});
