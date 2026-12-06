import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import { statsPath } from './stats.js';
import { jsonLdScript } from '../../scripts/geo.mjs';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('statsPath builds query strings with URLSearchParams and omits empty filters', () => {
  assert.equal(statsPath('/v1/consumption', {}), '/v1/consumption');
  assert.equal(
    statsPath('/v1/consumption', { product: 'hsd&extra=<script>', year: '2024', month: '' }),
    '/v1/consumption?product=hsd%26extra%3D%3Cscript%3E&year=2024',
  );
  assert.equal(
    statsPath('/v1/trade', { trade: 'import', from: '2024-01', to: '2024-06' }),
    '/v1/trade?trade=import&from=2024-01&to=2024-06',
  );
});

test('jsonLdScript escapes < as \\u003c on external source_product or notes strings', () => {
  const tag = jsonLdScript({ source_product: 'HSD </script><script>alert(1)</script>', notes: '<img src=x>' });
  assert.equal((tag.match(/<\/script>/g) || []).length, 1);
  assert.ok(tag.includes('\\u003c/script>'));
  assert.ok(tag.includes('\\u003cimg'));
});

test('snapshot.json includes lean petroleum statistics summary alongside fuel prices', async () => {
  const snap = JSON.parse(await fs.readFile(path.join(frontendDir, 'src', 'generated', 'snapshot.json'), 'utf8'));
  assert.ok(snap.statistics, 'snapshot.json missing statistics block');
  assert.ok(snap.statistics.meta && snap.statistics.meta.last_period);
  assert.ok(snap.statistics.latest && snap.statistics.latest.consumption);
  assert.ok(JSON.stringify(snap).length < 250_000, 'snapshot grew too large');
});

test('SSR renders /statistics, /, /playground, /docs, and /status with petroleum statistics content', async () => {
  const vite = await createServer({ root: frontendDir, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { AppContent } = await vite.ssrLoadModule('/src/App.jsx');
    const { OriginProvider } = await vite.ssrLoadModule('/src/lib/site.jsx');
    const renderRoute = (route) =>
      renderToString(
        React.createElement(
          OriginProvider,
          { value: 'https://india-petroleum-api.vercel.app' },
          React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(AppContent)),
        ),
      );

    const statsHtml = renderRoute('/statistics');
    assert.match(statsHtml, /<h1[ >]/);
    assert.match(statsHtml, /Petroleum Planning &amp; Analysis Cell \(PPAC\)/);
    assert.match(statsHtml, /000 MT/);
    assert.match(statsHtml, /Consumption|Production|Trade/i);

    const homeHtml = renderRoute('/');
    assert.ok(homeHtml.includes('href="/statistics"'));

    const playHtml = renderRoute('/playground');
    assert.match(playHtml, /\/v1\/consumption|consumption/i);

    const docsHtml = renderRoute('/docs');
    assert.match(docsHtml, /\/v1\/consumption/);
    assert.match(docsHtml, /\/v1\/stats\/latest/);

    const statusHtml = renderRoute('/status');
    assert.match(statusHtml, /statistics|monthly/i);
  } finally {
    await vite.close();
  }
});
