import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

test('GET /health responds within 1s with 200 and reports fuel and petroleum statistics coverage', async () => {
  const { app } = createApp({ rateLimit: false, quiet: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const start = performance.now();
    const res = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    const elapsedMs = performance.now() - start;
    assert.equal(res.status, 200);
    assert.ok(elapsedMs < 1000, `GET /health took ${elapsedMs.toFixed(1)}ms`);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'operational');
    assert.ok(body.data.coverage && body.data.coverage.first_date && body.data.coverage.last_date);
    assert.ok(body.data.statistics && body.data.statistics.first_period && body.data.statistics.last_period);
    assert.ok(body.data.statistics.counts && 'data_source' in body.data.statistics);
    for (const ep of [
      'GET /v1/prices/latest',
      'GET /v1/consumption',
      'GET /v1/production',
      'GET /v1/trade',
      'GET /v1/products',
      'GET /v1/stats/latest',
    ]) {
      assert.ok(body.data.endpoints.includes(ep), `/health endpoints missing ${ep}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
