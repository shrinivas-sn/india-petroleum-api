// The Docs page and the backend must describe the same routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS, ERRORS } from '../src/content/apiReference.js';

const appSource = fs.readFileSync(fileURLToPath(new URL('../../backend/src/app.js', import.meta.url)), 'utf8');
const fuelServiceSource = fs.readFileSync(fileURLToPath(new URL('../../backend/src/fuel-service.js', import.meta.url)), 'utf8');
const statsServiceSource = fs.readFileSync(fileURLToPath(new URL('../../backend/src/stats-service.js', import.meta.url)), 'utf8');

test('every route the backend registers under /v1 is documented, and nothing else is', () => {
  const registered = [...appSource.matchAll(/v1\.get\('([^']+)'/g)].map((m) => `/v1${m[1]}`);
  const documented = ENDPOINTS.map((e) => e.path).filter((p) => p.startsWith('/v1/'));
  assert.deepEqual([...registered].sort(), [...documented].sort());
});

test('/health is documented and registered', () => {
  assert.ok(appSource.includes("app.get('/health'"));
  assert.ok(ENDPOINTS.some((e) => e.path === '/health'));
});

test('every error code in the table is raised by the backend', () => {
  const backendSources = [appSource, fuelServiceSource, statsServiceSource];
  for (const [, code] of ERRORS) {
    assert.ok(backendSources.some((src) => src.includes(code)), `${code} is not in the backend`);
  }
  assert.ok(ERRORS.some(([status, code]) => status === '503' && code === 'STATS_UNAVAILABLE'));
});

test('every error code the backend raises is in the table', () => {
  const raised = new Set([
    ...fuelServiceSource.matchAll(/'([A-Z][A-Z_]+)'/g),
    ...statsServiceSource.matchAll(/'([A-Z][A-Z_]+)'/g),
    ...appSource.matchAll(/'([A-Z][A-Z_]+)'/g),
  ].map((m) => m[1]));
  const documented = new Set(ERRORS.map(([, code]) => code));
  for (const code of raised) {
    if (/^(GET|HEAD|OPTIONS)$/.test(code)) continue;
    if (['ATTRIBUTION_FALLBACK', 'NAME', 'ENDPOINTS', 'PAGES'].includes(code)) continue;
    assert.ok(documented.has(code), `${code} is raised by the backend but not documented`);
  }
});

test('the rate limit is described the same way in the backend, its 429 answer and the docs', () => {
  const site = fs.readFileSync(fileURLToPath(new URL('../src/content/site.js', import.meta.url)), 'utf8');
  for (const [name, text] of [['backend/src/app.js', appSource], ['frontend/src/content/site.js', site]]) {
    assert.match(text, /100 requests per 15 minutes/, name);
    assert.match(text, /each server instance/, `${name} must say the count is per instance`);
  }
});

test('the documented limits match the backend', () => {
  assert.match(fuelServiceSource, /MAX_RANGE_DAYS = 3660/);
  assert.match(appSource, /limit: options.rateLimitMax \?\? 100/);
  assert.match(appSource, /windowMs: 15 \* 60 \* 1000/);
  assert.match(fuelServiceSource, /DEFAULT_CHANGES_DAYS = 365/);
});
