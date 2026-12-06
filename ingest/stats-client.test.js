import { test } from 'node:test';
import assert from 'node:assert/strict';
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
