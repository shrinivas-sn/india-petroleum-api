import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStats } from './run-stats.js';
import { PPAC_RESOURCES, fetchResourcePage } from './stats-client.js';

test('requests enforce https and redirect error so credentials never leak across redirects', async () => {
  const seen = [];
  await fetchResourcePage({
    resourceId: PPAC_RESOURCES.consumption,
    apiKey: 'SECRET_REDIRECT_CHECK',
    fetchFn: async (url, opts) => {
      seen.push({ url, opts });
      return {
        status: 200,
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ records: [{ x: 1 }], total: 1 }),
        text: async () => JSON.stringify({ records: [{ x: 1 }], total: 1 }),
      };
    },
  });
  assert.equal(seen[0].opts.redirect, 'error');
  assert.ok(seen[0].url.startsWith('https://'));

  await assert.rejects(
    fetchResourcePage({
      resourceId: PPAC_RESOURCES.consumption,
      apiKey: 'SECRET_REDIRECT_CHECK',
      baseUrl: 'http://api.data.gov.in/resource',
      fetchFn: async () => {},
    }),
    /https/i,
  );
});

test('success and failure runs never leak DATA_GOV_API_KEY or api-key query param in logs, errors, or JSON files', async () => {
  const secret = 'SENTINEL_NO_LEAK_KEY_424242';
  const outDir = mkdtempSync(join(tmpdir(), 'stats-noleak-'));

  const okFetch = async (url) => {
    const u = new URL(url);
    const id = Object.values(PPAC_RESOURCES).find((rid) => u.pathname.includes(rid));
    const records =
      id === PPAC_RESOURCES.trade
        ? [
            { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: "'000 MT", value: '20100' },
            { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'Rs Crore', value: '95000' },
            { month: 'January', year: '2025', import_export: 'Import', products: 'CRUDE OIL', unit: 'US$ Million', value: '11200' },
          ]
        : [{ month: 'January', year: '2025', products: 'HSD', quantity_000_metric_tonnes_: '7500' }];
    return {
      status: 200,
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ records, total: records.length, updated_date: '2025-03-01' }),
      text: async () => JSON.stringify({ records, total: records.length, updated_date: '2025-03-01' }),
    };
  };

  const okRes = await runStats({
    apiKey: secret,
    outDir,
    fetchFn: okFetch,
    sleepFn: async () => {},
    now: new Date('2025-03-10T06:00:00Z'),
  });
  assert.equal(okRes.code, 0);
  const okText = JSON.stringify(okRes);
  assert.equal(okText.includes(secret), false);
  assert.doesNotMatch(okText, /api-key=/i);

  for (const file of readdirSync(outDir)) {
    const body = readFileSync(join(outDir, file), 'utf8');
    assert.equal(body.includes(secret), false, `${file} leaked key`);
    assert.doesNotMatch(body, /api-key=/i, `${file} leaked api-key query param`);
  }

  for (const status of [401, 500]) {
    const failRes = await runStats({
      apiKey: secret,
      outDir,
      maxAttempts: 2,
      fetchFn: async (url) => {
        if (status === 500) throw new Error(`HTTP 500 for ${url} with api-key=${secret}`);
        return { status, ok: false, headers: { get: () => null }, text: async () => `unauthorized ${url}` };
      },
      sleepFn: async () => {},
    });
    const failText = JSON.stringify(failRes);
    assert.equal(failText.includes(secret), false, `failure ${status} leaked secret`);
    assert.doesNotMatch(failText, /api-key=/i, `failure ${status} leaked api-key query param`);
  }
});
