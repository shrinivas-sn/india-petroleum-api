import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PPAC_RESOURCES, fetchResourcePage } from '../ingest/stats-client.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const statsDir = join(rootDir, 'data', 'stats');

function resolveApiKey() {
  if (process.env.DATA_GOV_API_KEY) return process.env.DATA_GOV_API_KEY;
  const envFile = join(rootDir, '.env');
  if (existsSync(envFile)) {
    const match = /^DATA_GOV_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?/m.exec(readFileSync(envFile, 'utf8'));
    if (match) return match[1].trim();
  }
  return '';
}

function snapshotStatsDir() {
  if (!existsSync(statsDir)) return null;
  return readdirSync(statsDir)
    .sort()
    .map((f) => [f, readFileSync(join(statsDir, f), 'utf8')]);
}

test('test-mode limit=1 live query against each PPAC resource returns valid records without modifying data/stats/', async () => {
  const apiKey = resolveApiKey();
  assert.ok(apiKey, 'DATA_GOV_API_KEY env var (or local .env) is required for J6-L1 test-mode live smoke check');

  const before = snapshotStatsDir();
  try {
    for (const [series, resourceId] of Object.entries(PPAC_RESOURCES)) {
      const page = await fetchResourcePage({
        resourceId,
        apiKey,
        offset: 0,
        limit: 1,
      });
      assert.ok(Array.isArray(page.records) && page.records.length >= 1, `${series} returned empty records`);
      assert.equal(typeof page.records[0], 'object', `${series} record must be an object`);
      assert.ok(Object.keys(page.records[0]).length > 0, `${series} record has no fields`);
    }
  } catch (err) {
    const msg = String(err?.message || err);
    assert.equal(msg.includes(apiKey), false, 'error leaked DATA_GOV_API_KEY');
    throw err;
  } finally {
    const after = snapshotStatsDir();
    assert.deepEqual(after, before, 'smoke test must never mutate data/stats/');
  }
});
