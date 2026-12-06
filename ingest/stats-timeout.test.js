import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllResourceRecords, PPAC_RESOURCES } from './stats-client.js';

test('hanging upstream request aborts via AbortController within timeoutMs and retries like temporary failure', async () => {
  let attempts = 0;
  const aborted = [];
  const waits = [];
  await assert.rejects(
    fetchAllResourceRecords({
      resourceId: PPAC_RESOURCES.production,
      apiKey: 'TEST_KEY',
      timeoutMs: 30,
      maxAttempts: 2,
      baseDelayMs: 5,
      fetchFn: (_url, opts) => {
        attempts += 1;
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            aborted.push(true);
            reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
          });
        });
      },
      sleepFn: async (ms) => { waits.push(ms); },
    }),
    /abort|timeout/i,
  );
  assert.equal(attempts, 2);
  assert.equal(aborted.length, 2);
  assert.equal(waits.length, 1);
});
