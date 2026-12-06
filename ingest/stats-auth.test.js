import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runStats } from './run-stats.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

test('missing DATA_GOV_API_KEY exits with code 2 before any download and names DATA_GOV_API_KEY', async () => {
  let fetched = 0;
  const r = await runStats({
    apiKey: '',
    fetchFn: async () => { fetched += 1; },
  });
  assert.equal(r.code, 2);
  assert.equal(fetched, 0);
  assert.match(r.error || r.report || '', /DATA_GOV_API_KEY/);

  const env = { ...process.env };
  delete env.DATA_GOV_API_KEY;
  const cli = spawnSync(process.execPath, ['ingest/run-stats.js'], { cwd: rootDir, env, encoding: 'utf8', timeout: 5000 });
  assert.equal(cli.status, 2);
  assert.match(`${cli.stdout}\n${cli.stderr}`, /DATA_GOV_API_KEY/);
});

test('401 or 403 refusal exits with code 2, names DATA_GOV_API_KEY, and never prints its value', async () => {
  const sentinel = 'SECRET_CREDENTIAL_XYZ_987';
  for (const status of [401, 403]) {
    let calls = 0;
    const r = await runStats({
      apiKey: sentinel,
      fetchFn: async () => {
        calls += 1;
        return { status, ok: false, headers: { get: () => null }, text: async () => `denied ${sentinel}` };
      },
      sleepFn: async () => {},
    });
    assert.equal(r.code, 2, `status ${status}`);
    assert.equal(calls, 1);
    const out = `${r.error || ''} ${r.report || ''} ${r.summary || ''}`;
    assert.match(out, /DATA_GOV_API_KEY/);
    assert.equal(out.includes(sentinel), false, `secret leaked on ${status}`);
  }
});
