import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('copying data/fuel and data/stats into an empty store yields identical API responses', async () => {
  const backupRoot = mkdtempSync(join(tmpdir(), 'restore-store-'));
  const backupFuel = join(backupRoot, 'fuel');
  const backupStats = join(backupRoot, 'stats');
  cpSync(join(rootDir, 'data', 'fuel'), backupFuel, { recursive: true });
  cpSync(join(rootDir, 'data', 'stats'), backupStats, { recursive: true });

  const { app: origApp } = createApp({ rateLimit: false, quiet: true });
  const { app: restoredApp } = createApp({
    dataDir: backupFuel,
    statsDataDir: backupStats,
    rateLimit: false,
    quiet: true,
  });

  const a = await listen(origApp);
  const b = await listen(restoredApp);
  try {
    const routes = [
      '/health',
      '/v1/meta',
      '/v1/prices/latest',
      '/v1/stats/latest',
      '/v1/consumption',
      '/v1/production',
      '/v1/trade',
      '/v1/products',
    ];
    for (const route of routes) {
      const [resA, resB] = await Promise.all([
        fetch(`${a.url}${route}`).then((r) => r.json()),
        fetch(`${b.url}${route}`).then((r) => r.json()),
      ]);
      assert.deepEqual(resB, resA, `mismatch on ${route}`);
    }
  } finally {
    await new Promise((r) => a.server.close(r));
    await new Promise((r) => b.server.close(r));
  }
});
