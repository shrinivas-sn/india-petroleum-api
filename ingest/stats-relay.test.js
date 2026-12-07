// The Mumbai relay (api/data-gov.js) and the client's use of it: who may call it, what it will fetch,
// and that neither secret reaches a URL, a log or an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRelay } from '../api/data-gov.js';
import { PPAC_RESOURCES, fetchAllResourceRecords, fetchResourcePage } from './stats-client.js';
import { runStats } from './run-stats.js';

const KEY = 'SENTINEL_DATA_GOV_KEY';
const SECRET = 'not-a-real-relay-password';
const RELAY = 'https://relay.example/api/data-gov';
const json = (status, body) => ({ status, ok: status < 400, json: async () => body });

async function call(req = {}, { secret = SECRET, upstream = async () => json(200, { records: [{ a: 1 }], total: 1 }) } = {}) {
  const calls = [];
  const logs = [];
  const handler = createRelay({
    getSecret: () => secret,
    fetchFn: async (url, opts) => { calls.push({ url: String(url), opts }); return upstream(url, opts); },
    log: (line) => logs.push(line),
  });
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({
    method: 'GET',
    headers: { authorization: `Bearer ${SECRET}`, 'x-data-gov-api-key': KEY },
    query: { resource: PPAC_RESOURCES.trade, offset: '0', limit: '500' },
    ...req,
  }, res);
  return { res, calls, logs };
}

test('the relay refuses everyone without the secret and never calls data.gov.in for them', async () => {
  for (const secret of ['', '   ', undefined]) {
    const { res, calls } = await call({ headers: { authorization: 'Bearer ' } }, { secret: secret ?? '' });
    assert.equal(res.code, 503);
    assert.equal(calls.length, 0);
  }
  for (const authorization of [undefined, '', SECRET, 'Bearer ', 'Bearer wrong', `Bearer ${SECRET}x`, ['Bearer', SECRET]]) {
    const { res, calls } = await call({ headers: { authorization, 'x-data-gov-api-key': KEY } });
    assert.equal(res.code, 401, String(authorization));
    assert.equal(calls.length, 0);
  }
  assert.equal((await call({ method: 'POST' })).res.code, 405);
});

test('the relay fetches only the three PPAC resources with a bounded page', async () => {
  const resource = PPAC_RESOURCES.trade;
  const bad = [
    { resource: '9ef84268-d588-465a-a308-a864a43d0070', offset: '0', limit: '10' },
    { resource: '../../evil', offset: '0', limit: '10' },
    { resource: [resource, resource], offset: '0', limit: '10' },
    { offset: '0', limit: '10' },
    { resource, offset: '-1', limit: '10' },
    { resource, offset: '0', limit: '0' },
    { resource, offset: '0', limit: '10001' },
    { resource, offset: '0', limit: '1&x=1' },
    { resource, offset: '99999999999', limit: '10' },
  ];
  for (const query of bad) {
    const { res, calls } = await call({ query });
    assert.equal(res.code, 400, JSON.stringify(query));
    assert.equal(calls.length, 0);
  }
  const noKey = await call({ headers: { authorization: `Bearer ${SECRET}` } });
  assert.equal(noKey.res.code, 400);
  assert.equal(noKey.calls.length, 0);
});

test('a good request reaches data.gov.in over https, without redirects, and is never cached', async () => {
  const { res, calls } = await call();
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { records: [{ a: 1 }], total: 1 });
  assert.equal(res.headers['Cache-Control'], 'no-store');
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, `https://api.data.gov.in/resource/${PPAC_RESOURCES.trade}`);
  assert.equal(url.searchParams.get('limit'), '500');
  assert.equal(calls[0].opts.redirect, 'error');
  assert.ok(calls[0].opts.signal instanceof AbortSignal);
});

test('upstream failures get their own status, and no secret is in the answer or the log', async () => {
  const timeout = Object.assign(new Error(`timed out api-key=${KEY}`), { name: 'TimeoutError' });
  const cases = [
    [async () => json(403, {}), 403],
    [async () => json(401, {}), 403],
    [async () => json(429, {}), 429],
    [async () => json(500, {}), 502],
    [async () => { throw new Error(`fetch failed https://x/?api-key=${KEY}`); }, 502],
    [async () => { throw timeout; }, 504],
    [async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError(KEY); } }), 502],
  ];
  for (const [upstream, code] of cases) {
    const { res, logs } = await call({}, { upstream });
    assert.equal(res.code, code);
    assert.doesNotMatch(JSON.stringify([res.body, logs]), new RegExp(`${KEY}|${SECRET}`));
  }
});

test('the client sends both secrets as headers, never in the URL, and reads every page through the relay', async () => {
  const seen = [];
  const all = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const out = await fetchAllResourceRecords({
    resourceId: PPAC_RESOURCES.consumption, apiKey: KEY, relayUrl: RELAY, relaySecret: SECRET, limit: 2,
    fetchFn: async (url, opts) => {
      seen.push({ url, opts });
      const offset = Number(new URL(url).searchParams.get('offset'));
      return json(200, { records: all.slice(offset, offset + 2), total: 3 });
    },
  });
  assert.equal(out.records.length, 3);
  assert.equal(seen.length, 2);
  for (const { url, opts } of seen) {
    assert.ok(url.startsWith(`${RELAY}?`));
    assert.doesNotMatch(url, new RegExp(`${KEY}|${SECRET}`));
    assert.equal(opts.headers.Authorization, `Bearer ${SECRET}`);
    assert.equal(opts.headers['x-data-gov-api-key'], KEY);
    assert.equal(opts.redirect, 'error');
  }
});

test('the client names the secret that was refused and does not retry', async () => {
  for (const [status, name] of [[401, /INGEST_RELAY_SECRET/], [403, /DATA_GOV_API_KEY/]]) {
    let calls = 0;
    await assert.rejects(fetchAllResourceRecords({
      resourceId: PPAC_RESOURCES.trade, apiKey: KEY, relayUrl: RELAY, relaySecret: SECRET,
      fetchFn: async () => { calls += 1; return json(status, {}); }, sleepFn: async () => {},
    }), name);
    assert.equal(calls, 1);
  }
});

test('a relay address without its secret, or not https, stops before any request', async () => {
  let calls = 0;
  const fetchFn = async () => { calls += 1; };
  const half = await runStats({ apiKey: KEY, relayUrl: RELAY, relaySecret: ' ', fetchFn, sleepFn: async () => {} });
  assert.equal(half.code, 2);
  assert.match(half.error, /INGEST_RELAY_SECRET/);
  await assert.rejects(fetchResourcePage({ resourceId: PPAC_RESOURCES.trade, apiKey: KEY, relayUrl: 'http://relay.example/', relaySecret: SECRET, fetchFn }), /https/);
  assert.equal(calls, 0);
});

test('a failed run says why the connection failed and leaks neither secret', async () => {
  const failed = await runStats({
    apiKey: KEY, relayUrl: RELAY, relaySecret: SECRET, maxAttempts: 1,
    fetchFn: async () => { throw Object.assign(new TypeError(`fetch failed ${SECRET} ${KEY}`), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); },
  });
  assert.equal(failed.code, 1);
  assert.match(failed.error, /UND_ERR_CONNECT_TIMEOUT/);
  assert.doesNotMatch(JSON.stringify(failed), new RegExp(`${KEY}|${SECRET}`));
});

test('stats-ingest uses the relay, and the relay runs in Mumbai', () => {
  const yml = readFileSync(new URL('../.github/workflows/stats-ingest.yml', import.meta.url), 'utf8');
  assert.match(yml, /DATA_GOV_RELAY_URL: https:\/\/india-petroleum-api\.vercel\.app\/api\/data-gov\n/);
  assert.match(yml, /INGEST_RELAY_SECRET: \$\{\{ secrets\.INGEST_RELAY_SECRET \}\}/);
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(vercel.regions, ['bom1']);
  assert.ok(vercel.functions['api/data-gov.js'].maxDuration >= 15);
});
