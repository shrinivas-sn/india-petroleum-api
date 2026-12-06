import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../../backend/src/app.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const distDir = path.join(rootDir, 'frontend', 'dist');
const readDist = (rel) => fs.readFileSync(path.join(distDir, rel), 'utf8');

test('dist/statistics/index.html is prerendered with snapshot statistics, PPAC attribution, units, and escaped script tags', () => {
  const html = readDist('statistics/index.html');
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /Petroleum Planning &amp; Analysis Cell \(PPAC\)/);
  assert.match(html, /000 MT/);
  assert.match(html, /<div id="root">\s*<div class="page">/);

  // Every inline script tag must contain valid JSON or safe escaped script tags (no nested raw </script>)
  const ldScripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const m of ldScripts) {
    assert.doesNotThrow(() => JSON.parse(m[1]));
  }
});

test('home, docs, playground, status, llms.txt, and openapi.json include Module B statistics routes and dual-feed status', () => {
  const indexHtml = readDist('index.html');
  assert.ok(indexHtml.includes('href="/statistics"'));

  const docsHtml = readDist('docs/index.html');
  assert.ok(docsHtml.includes('/v1/consumption'));
  assert.ok(docsHtml.includes('/v1/production'));
  assert.ok(docsHtml.includes('/v1/trade'));
  assert.ok(docsHtml.includes('/v1/products'));
  assert.ok(docsHtml.includes('/v1/stats/latest'));

  const statusHtml = readDist('status/index.html');
  assert.match(statusHtml, /statistics|monthly/i);

  const playgroundSource = fs.readFileSync(path.join(rootDir, 'frontend', 'src', 'pages', 'PlaygroundPage.jsx'), 'utf8');
  assert.match(playgroundSource, /URLSearchParams/);
  assert.ok(playgroundSource.includes('/v1/consumption'));

  const llms = readDist('llms.txt');
  assert.ok(llms.includes('/statistics'));
  assert.ok(llms.includes('/v1/consumption'));

  const openapi = JSON.parse(readDist('openapi.json'));
  for (const p of ['/v1/consumption', '/v1/production', '/v1/trade', '/v1/products', '/v1/stats/latest']) {
    assert.ok(openapi.paths[p], `openapi.json missing ${p}`);
  }
});

test('vercel.json has explicit /statistics rewrite, no wildcard page rewrite, data/stats/** includeFiles, and Cache-Control headers', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
  const rewrites = vercel.rewrites || [];
  assert.ok(rewrites.some((r) => r.source === '/statistics'), 'missing explicit /statistics rewrite in vercel.json');
  assert.ok(!rewrites.some((r) => /\(\.\*\)|\/\*\*/.test(r.source) && r.destination === '/index.html'), 'wildcard SPA rewrite forbidden');
  const includeFiles = JSON.stringify(vercel.functions || {});
  assert.ok(includeFiles.includes('data/stats'), 'vercel.json must include data/stats/**');
  const headersJson = JSON.stringify(vercel.headers || []);
  for (const route of ['/v1/consumption', '/v1/production', '/v1/trade', '/v1/products', '/v1/stats/latest']) {
    assert.ok(headersJson.includes(route), `vercel.json headers missing ${route}`);
  }
});

test('backend serves prerendered /statistics HTML, existing routes, 404 for unknown routes, and JSON for /v1/stats/latest', async () => {
  const { app } = createApp({ rateLimit: false, quiet: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const route of ['/', '/statistics', '/docs', '/playground', '/guides', '/status', '/about']) {
      const res = await fetch(`${base}${route}`, { headers: { Accept: 'text/html' } });
      assert.equal(res.status, 200, route);
      assert.match(res.headers.get('content-type') || '', /text\/html/, route);
    }
    const missing = await fetch(`${base}/no-such-route`, { headers: { Accept: 'text/html' } });
    assert.equal(missing.status, 404);
    const api = await fetch(`${base}/v1/stats/latest`);
    assert.equal(api.status, 200);
    assert.match(api.headers.get('content-type') || '', /application\/json/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('StatisticsPage avoids tone="ok" (--petrol) for Final status and uses .chart-controls / .segmented', () => {
  const statsPageSource = fs.readFileSync(path.join(rootDir, 'frontend', 'src', 'pages', 'StatisticsPage.jsx'), 'utf8');
  assert.doesNotMatch(statsPageSource, /tone=["']ok["']/, 'StatisticsPage must not use tone="ok" (--petrol) for Final status');
  assert.doesNotMatch(statsPageSource, /<StatusBadge[^>]*>\s*Final\s*<\/StatusBadge>/i, 'Final status must not use StatusBadge');

  const classTokens = [...statsPageSource.matchAll(/className=["']([^"']+)["']/g)].flatMap((m) => m[1].split(/\s+/));
  assert.ok(classTokens.includes('chart-controls'), 'StatisticsPage must use .chart-controls');
  assert.ok(classTokens.includes('segmented'), 'StatisticsPage must use .segmented');
  assert.ok(!classTokens.includes('controls'), 'StatisticsPage must not use missing .controls class');
  assert.ok(!classTokens.includes('seg'), 'StatisticsPage must not use missing .seg class');

  const statsHtml = readDist('statistics/index.html');
  assert.doesNotMatch(statsHtml, /class="badge badge--ok"[^>]*>[\s\S]*?Final<\/span>/i, 'prerendered /statistics must not render badge--ok on Final rows');
});
