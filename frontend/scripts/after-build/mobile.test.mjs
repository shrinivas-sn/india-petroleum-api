import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../../backend/src/app.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const distDir = path.join(rootDir, 'frontend', 'dist');
const cssPath = path.join(rootDir, 'frontend', 'src', 'index.css');
const ROUTES = ['/', '/petrol-price-history', '/statistics', '/docs', '/playground', '/guides', '/status', '/about'];
const fileFor = (route) => (route === '/' ? 'index.html' : `${route.slice(1)}/index.html`);

test('all routes including /statistics exist in dist with viewport meta and table-scroll wrappers', () => {
  for (const route of ROUTES) {
    const html = fs.readFileSync(path.join(distDir, fileFor(route)), 'utf8');
    assert.match(html, /<meta name="viewport" content="width=device-width,\s*initial-scale=1/, `${route} missing viewport meta`);
    const tableCount = (html.match(/<table\b/g) || []).length;
    const scrollWrapperCount = (html.match(/class="[^"]*\btable-scroll\b/g) || []).length;
    assert.ok(scrollWrapperCount >= tableCount, `${route} has ${tableCount} tables but only ${scrollWrapperCount} .table-scroll wrappers`);
  }
});

test('CSS enforces .table-scroll overflow containment, mobile breakpoints, and >= 44px tap targets', () => {
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.match(css, /\.table-scroll\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /@media\s*\([^)]*(max-width|min-width)/);
  assert.match(css, /min-height:\s*44px/);
});

test('when Playwright is available, real mobile (390px) and desktop (1280px) viewports have zero page overflow and valid tap targets', async () => {
  const pw = await import('playwright').catch(() => null);
  if (!pw) return;

  const { app } = createApp({ rateLimit: false, quiet: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw.chromium.launch({ headless: true });
  try {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      const page = await browser.newPage({ viewport });
      for (const route of ['/', '/statistics', '/playground', '/docs', '/status']) {
        await page.goto(`${base}${route}`, { waitUntil: 'networkidle' });
        const metrics = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth - window.innerWidth;
          const badTargets = [...document.querySelectorAll('a, button, select, input')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && r.height < 44 && !el.closest('p, li, td, .footer-links');
            })
            .map((el) => `${el.tagName}:${el.textContent?.trim().slice(0, 20)}:${Math.round(el.getBoundingClientRect().height)}`);
          return { overflow, badTargets };
        });
        assert.ok(metrics.overflow <= 0, `${route} at ${viewport.width}px has horizontal overflow ${metrics.overflow}px`);
        assert.deepEqual(metrics.badTargets, [], `${route} at ${viewport.width}px has small tap targets`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
