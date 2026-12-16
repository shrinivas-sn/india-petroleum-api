import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES, fetchAllResourceRecords, fetchResourcePage } from './stats-client.js';

test('fetchResourcePage requires https, sets redirect error, and passes AbortSignal', async () => {
  const seen = [];
  const fetchFn = async (url, opts) => {
    seen.push({ url, opts });
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records: [{ a: 1 }], total: 1 }),
      text: async () => JSON.stringify({ records: [{ a: 1 }], total: 1 }),
    };
  };

  const res = await fetchResourcePage({
    resourceId: PPAC_RESOURCES.consumption,
    apiKey: 'KEY_ABC',
    offset: 0,
    limit: 1,
    fetchFn,
  });
  assert.equal(res.records.length, 1);
  assert.equal(seen[0].opts.redirect, 'error');
  assert.ok(seen[0].opts.signal instanceof AbortSignal);
  assert.ok(seen[0].url.startsWith('https://api.data.gov.in/'));

  await assert.rejects(
    fetchResourcePage({
      resourceId: PPAC_RESOURCES.consumption,
      apiKey: 'KEY_ABC',
      baseUrl: 'http://api.data.gov.in/resource',
      fetchFn,
    }),
    /https/i,
  );
});

test('fetchAllResourceRecords paginates offsets until total records are collected', async () => {
  const calls = [];
  const all = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
  const fetchFn = async (url) => {
    const u = new URL(url);
    const offset = Number(u.searchParams.get('offset'));
    const limit = Number(u.searchParams.get('limit'));
    calls.push({ offset, limit });
    const slice = all.slice(offset, offset + limit);
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records: slice, total: all.length }),
      text: async () => JSON.stringify({ records: slice, total: all.length }),
    };
  };

  const out = await fetchAllResourceRecords({
    resourceId: PPAC_RESOURCES.production,
    apiKey: 'KEY_ABC',
    limit: 2,
    fetchFn,
    sleepFn: async () => {},
  });
  assert.equal(out.records.length, 5);
  assert.deepEqual(calls.map((c) => c.offset), [0, 2, 4]);
});

test('a table whose pages repeat or miss rows is refused, not stored with gaps', async () => {
  const run = (pages, total) => fetchAllResourceRecords({
    resourceId: PPAC_RESOURCES.consumption,
    apiKey: 'KEY_ABC',
    limit: 2,
    fetchFn: async (url) => ({
      status: 200,
      ok: true,
      json: async () => ({ records: pages[Number(new URL(url).searchParams.get('offset')) / 2] ?? [], total }),
    }),
    sleepFn: async () => {},
  });
  // Row 2 comes twice, so row 3 was never sent, although four rows arrived.
  await assert.rejects(run([[{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 4 }]], 4), /incomplete.*3 of 4/i);
  await assert.rejects(run([[{ id: 1 }, { id: 2 }], []], 4), /incomplete.*2 of 4/i);
  assert.equal((await run([[{ id: 1 }, { id: 2 }], [{ id: 3 }, { id: 4 }]], 4)).records.length, 4);
});

test('a run asks for each whole table in one request', async () => {
  const seen = [];
  await runStats({
    apiKey: 'KEY_ABC',
    dryRun: true,
    maxAttempts: 1,
    fetchFn: async (url) => {
      seen.push(Number(new URL(url).searchParams.get('limit')));
      return { status: 200, ok: true, json: async () => ({ records: [], total: 0 }) };
    },
  });
  assert.ok(seen.length > 0 && seen.every((limit) => limit === 10000), String(seen));
});

test('fetchResourcePage refuses missing key or 401/403 without retrying or leaking key', async () => {
  let called = 0;
  const secret = 'SUPER_SECRET_KEY_401';
  await assert.rejects(
    fetchResourcePage({ resourceId: PPAC_RESOURCES.trade, apiKey: '', fetchFn: async () => { called += 1; } }),
    /DATA_GOV_API_KEY/,
  );
  assert.equal(called, 0);

  await assert.rejects(
    fetchAllResourceRecords({
      resourceId: PPAC_RESOURCES.trade,
      apiKey: secret,
      fetchFn: async () => {
        called += 1;
        return { status: 403, ok: false, headers: { get: () => null }, text: async () => 'Forbidden' };
      },
      sleepFn: async () => {},
    }),
    (err) => {
      assert.match(err.message, /DATA_GOV_API_KEY/);
      assert.equal(err.message.includes(secret), false);
      return true;
    },
  );
  assert.equal(called, 1);
});

test('fetchResourcePage falls back to records.length when payload.total is null or empty string', async () => {
  for (const emptyTotal of [null, '', '   ']) {
    const fetchFn = async () => ({
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records: [{ a: 1 }, { a: 2 }], total: emptyTotal }),
      text: async () => JSON.stringify({ records: [{ a: 1 }, { a: 2 }], total: emptyTotal }),
    });
    const res = await fetchResourcePage({
      resourceId: PPAC_RESOURCES.consumption,
      apiKey: 'KEY_ABC',
      offset: 0,
      limit: 10,
      fetchFn,
    });
    assert.equal(res.total, 2, `expected records.length for total=${JSON.stringify(emptyTotal)}`);
  }
});
