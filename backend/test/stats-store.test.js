import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { StatsStore } from '../src/data-store.js';
import { StatsService } from '../src/stats-service.js';

const fuelDataDir = fileURLToPath(new URL('./fixtures/fuel', import.meta.url));
const BASE = 'https://raw.example/data/stats';

function makeStatsDataset(lastPeriod = '2025-02') {
  const [yearStr, monthStr] = lastPeriod.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const consumption = {
    records: [
      {
        period: '2025-01',
        year: 2025,
        month: 1,
        product_slug: 'hsd',
        product: 'High Speed Diesel',
        source_product: 'HSD',
        unit: "'000 MT",
        quantity_kt: 7400,
        provisional: false,
        updated_date: '2025-03-01',
      },
      {
        period: lastPeriod,
        year,
        month,
        product_slug: 'hsd',
        product: 'High Speed Diesel',
        source_product: 'HSD',
        unit: "'000 MT",
        quantity_kt: 7600,
        provisional: true,
        updated_date: '2025-04-01',
      },
    ],
  };
  const production = {
    records: [
      {
        period: lastPeriod,
        year,
        month,
        product_slug: 'hsd',
        product: 'High Speed Diesel',
        source_product: 'HSD',
        unit: "'000 MT",
        quantity_kt: 9900,
        provisional: true,
        updated_date: '2025-04-01',
      },
    ],
  };
  const trade = {
    records: [
      {
        period: lastPeriod,
        year,
        month,
        trade: 'import',
        product_slug: 'crude-oil',
        product: 'Crude Oil',
        source_product: 'CRUDE OIL',
        quantity_kt: 20200,
        value_inr_crore: 96000,
        value_usd_million: 11300,
        provisional: true,
        updated_date: '2025-04-01',
        notes: '',
      },
    ],
    totals: [],
  };
  const products = {
    products: [
      { slug: 'hsd', name: 'High Speed Diesel', series: ['consumption', 'production'], aliases: ['HSD'] },
      { slug: 'crude-oil', name: 'Crude Oil', series: ['trade'], aliases: ['CRUDE OIL'] },
    ],
  };
  const meta = {
    source: 'PPAC',
    attribution: 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India',
    source_url: 'https://api.data.gov.in/',
    fetched_at: '2025-04-05T06:00:00.000Z',
    vintage: '2025-04-01',
    first_period: '2025-01',
    last_period: lastPeriod,
    counts: {
      consumption: consumption.records.length,
      production: production.records.length,
      trade: trade.records.length,
      products: products.products.length,
    },
    resources: { consumption: 'r1', production: 'r2', trade: 'r3' },
  };
  return { consumption, production, trade, products, meta };
}

function writeStatsDir(dataset) {
  const dir = mkdtempSync(join(tmpdir(), 'stats-store-'));
  mkdirSync(dir, { recursive: true });
  for (const name of ['consumption', 'production', 'trade', 'products', 'meta']) {
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(dataset[name]));
  }
  return dir;
}

function fakeRemote(initial) {
  const state = {
    data: initial,
    calls: [],
    fail: null,
    etagOf: { 'meta.json': 1, 'consumption.json': 1, 'production.json': 1, 'trade.json': 1, 'products.json': 1 },
  };
  state.fetchFn = async (url, options = {}) => {
    const name = url.split('/').pop();
    state.calls.push({ name, options, ifNoneMatch: options.headers?.['If-None-Match'] ?? null });
    if (state.fail) return state.fail(name, options);
    const key = name.replace('.json', '');
    const etag = `"${name}-${state.etagOf[name]}"`;
    if (options.headers?.['If-None-Match'] === etag) {
      return { status: 304, ok: false, headers: { get: () => null }, text: async () => '' };
    }
    const text = JSON.stringify(state.data[key]);
    return {
      status: 200,
      ok: true,
      headers: { get: (h) => ({ etag, 'content-length': String(text.length) })[h.toLowerCase()] ?? null },
      text: async () => text,
    };
  };
  state.bump = (data) => {
    state.data = data;
    for (const k of Object.keys(state.etagOf)) state.etagOf[k] += 1;
  };
  return state;
}

function storeWith(remoteState, over = {}) {
  const statsDir = writeStatsDir(makeStatsDataset('2025-02'));
  const service = new StatsService({ dataDir: statsDir });
  let t = 1_000_000;
  const clock = { advance: (ms) => { t += ms; }, now: () => t };
  const store = new StatsStore({
    service,
    remote: { baseUrl: BASE, fetchFn: remoteState.fetchFn, now: clock.now, ttlMs: 600_000, timeoutMs: 1000, deadlineMs: 1000, ...over },
  });
  return { service, store, clock, statsDir };
}

test('without remote StatsStore serves bundled data and never fetches', async () => {
  const remote = fakeRemote(makeStatsDataset('2025-03'));
  const statsDir = writeStatsDir(makeStatsDataset('2025-02'));
  const service = new StatsService({ dataDir: statsDir });
  const store = new StatsStore({ service, remote: null });
  await store.ensureFresh();
  assert.equal(remote.calls.length, 0);
  assert.equal(service.meta.last_period, '2025-02');
  assert.deepEqual(store.status(), { data_source: 'bundled', checked_at: null, refresh_error: null });
});

test('newer valid remote across all 5 files swaps atomically and uses redirect error + AbortController signal', async () => {
  const remote = fakeRemote(makeStatsDataset('2025-03'));
  const { service, store, clock } = storeWith(remote);
  await store.ensureFresh();
  assert.equal(service.meta.last_period, '2025-03');
  assert.equal(store.status().data_source, 'remote');
  assert.equal(store.status().refresh_error, null);
  assert.ok(remote.calls.every((c) => c.options.redirect === 'error'));
  assert.ok(remote.calls.every((c) => c.options.signal));

  // Within TTL no fetch; after TTL ETag 304 skips data files
  const before = remote.calls.length;
  clock.advance(60_000);
  await store.ensureFresh();
  assert.equal(remote.calls.length, before);
  clock.advance(600_000);
  await store.ensureFresh();
  assert.equal(remote.calls.filter((c) => c.name === 'meta.json').length, 2);
  assert.equal(remote.calls.filter((c) => c.name === 'consumption.json').length, 1);
});

test('refuses redirect, timeout, 8MB cap, and partial 5-file mismatch without mutating in-memory data', async () => {
  // Redirect rejected
  const redirRemote = fakeRemote(makeStatsDataset('2025-03'));
  redirRemote.fail = () => { throw new TypeError('redirect mode is set to error'); };
  const a = storeWith(redirRemote);
  await a.store.ensureFresh();
  assert.equal(a.service.meta.last_period, '2025-02');
  assert.ok(a.store.status().refresh_error);

  // Timeout via AbortController
  const hangRemote = fakeRemote(makeStatsDataset('2025-03'));
  hangRemote.fetchFn = (_url, opts) => new Promise((_resolve, reject) => {
    opts.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
  });
  const b = storeWith(hangRemote, { timeoutMs: 40, deadlineMs: 80 });
  await b.store.ensureFresh();
  assert.equal(b.service.meta.last_period, '2025-02');
  assert.ok(b.store.status().refresh_error);

  // 8 MB MAX_BYTES stream cap
  const hugeRemote = fakeRemote(makeStatsDataset('2025-03'));
  let pulled = 0;
  hugeRemote.fail = (name) => {
    if (name !== 'consumption.json') return null;
    const huge = new ReadableStream({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(64 * 1024));
        if (pulled > 200) controller.close();
      },
    });
    return { status: 200, ok: true, headers: { get: () => null }, body: huge };
  };
  const origHuge = hugeRemote.fetchFn;
  hugeRemote.fetchFn = async (url, opts) => {
    const name = url.split('/').pop();
    if (name === 'consumption.json') return hugeRemote.fail(name);
    hugeRemote.fail = null;
    return origHuge(url, opts);
  };
  const c = storeWith(hugeRemote);
  await c.store.ensureFresh();
  assert.equal(c.service.meta.last_period, '2025-02');
  assert.match(c.store.status().refresh_error, /large|size|cap|bytes/i);
  assert.ok(pulled <= 140, `stream continued pulling ${pulled} chunks`);

  // Partial 5-file mismatch (meta claims 2025-03 count, consumption has wrong count)
  const mismatch = makeStatsDataset('2025-03');
  mismatch.meta.counts.consumption = 999;
  const mismatchRemote = fakeRemote(mismatch);
  const d = storeWith(mismatchRemote);
  await d.store.ensureFresh();
  assert.equal(d.service.meta.last_period, '2025-02');
  assert.ok(d.store.status().refresh_error);
});

test('refresh_error in /v1/meta is sanitized: <= 300 chars, no paths, URLs, stack traces, or raw bodies', async () => {
  const remote = fakeRemote(makeStatsDataset('2025-03'));
  remote.fail = () => {
    const err = new Error(
      `Failed at E:\\secret\\repo\\file.js and /Users/dev/app.js fetching https://user:pass@evil.example/raw?api-key=SECRET123\n    at StatsStore.load (file:///app/store.js:42:5)\nRAW_BODY=${'Z'.repeat(600)}`,
    );
    throw err;
  };
  const statsDir = writeStatsDir(makeStatsDataset('2025-02'));
  const { app } = createApp({
    dataDir: fuelDataDir,
    statsDataDir: statsDir,
    rateLimit: false,
    quiet: true,
    statsRemote: { baseUrl: BASE, fetchFn: remote.fetchFn, ttlMs: 600_000, timeoutMs: 1000, deadlineMs: 1000 },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const meta = await (await fetch(`http://127.0.0.1:${server.address().port}/v1/meta`)).json();
    const errText = meta.data.statistics.refresh_error;
    assert.ok(errText && typeof errText === 'string');
    assert.ok(errText.length <= 300, `refresh_error length ${errText.length}`);
    assert.doesNotMatch(errText, /E:\\|\/Users\/|https:\/\/|api-key|SECRET123|at StatsStore|Z{50}/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
