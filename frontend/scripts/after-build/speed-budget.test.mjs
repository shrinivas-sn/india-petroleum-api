import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');

test('built portal including /statistics meets JS, CSS, and HTML payload budgets and avoids layout shift', () => {
  const statsHtmlPath = path.join(distDir, 'statistics', 'index.html');
  assert.ok(fs.existsSync(statsHtmlPath), 'dist/statistics/index.html missing');
  const statsHtml = fs.readFileSync(statsHtmlPath, 'utf8');
  assert.ok(Buffer.byteLength(statsHtml, 'utf8') <= 250_000, 'statistics/index.html exceeds 250 KB');
  assert.match(statsHtml, /<main\b[^>]*id="main"[^>]*>[\s\S]{100,}<\/main>/, 'statistics page must prerender main content to avoid CLS');

  const assetsDir = path.join(distDir, 'assets');
  const assets = fs.readdirSync(assetsDir);
  const jsFiles = assets.filter((f) => f.endsWith('.js'));
  const cssFiles = assets.filter((f) => f.endsWith('.css'));
  assert.ok(jsFiles.length > 0 && cssFiles.length > 0);

  let totalJsRaw = 0;
  let totalJsGzip = 0;
  for (const f of jsFiles) {
    const buf = fs.readFileSync(path.join(assetsDir, f));
    totalJsRaw += buf.length;
    totalJsGzip += zlib.gzipSync(buf).length;
  }
  assert.ok(totalJsRaw <= 350_000, `total JS raw ${totalJsRaw} > 350 KB`);
  assert.ok(totalJsGzip <= 110_000, `total JS gzip ${totalJsGzip} > 110 KB`);

  let totalCssRaw = 0;
  let totalCssGzip = 0;
  for (const f of cssFiles) {
    const buf = fs.readFileSync(path.join(assetsDir, f));
    totalCssRaw += buf.length;
    totalCssGzip += zlib.gzipSync(buf).length;
  }
  assert.ok(totalCssRaw <= 50_000, `total CSS raw ${totalCssRaw} > 50 KB`);
  assert.ok(totalCssGzip <= 15_000, `total CSS gzip ${totalCssGzip} > 15 KB`);
});
