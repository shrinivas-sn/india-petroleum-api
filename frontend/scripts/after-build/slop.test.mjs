import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const srcDir = path.join(frontendDir, 'src');
const distDir = path.join(frontendDir, 'dist');

function walk(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.some((ext) => full.endsWith(ext))) out.push(full);
  }
  return out;
}

const ALLOWED_PX = new Set(['0', '0px', '1px', '2px', '4px', '8px', '12px', '16px', '24px', '32px', '48px', '64px']);

test('StatisticsPage and built /statistics exist and follow circular palette and AI-slop rules', () => {
  const statsPagePath = path.join(srcDir, 'pages', 'StatisticsPage.jsx');
  assert.ok(fs.existsSync(statsPagePath), 'frontend/src/pages/StatisticsPage.jsx missing');
  const statsDistPath = path.join(distDir, 'statistics', 'index.html');
  assert.ok(fs.existsSync(statsDistPath), 'frontend/dist/statistics/index.html missing');

  const css = fs.readFileSync(path.join(srcDir, 'index.css'), 'utf8');
  assert.doesNotMatch(css, /\b(?:Inter|Space Grotesk|Plus Jakarta Sans|Poppins)\b/i);
  assert.doesNotMatch(css, /linear-gradient|radial-gradient|#6366f1|#8b5cf6|backdrop-filter:\s*blur|animate-pulse|@keyframes\s+pulse/i);

  // Every spacing px literal on padding/margin/gap in CSS must be in the PICKS.md circular scale (or hairline 1-2px)
  for (const match of css.matchAll(/(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block))?:\s*([^;}{]+);/gi)) {
    const val = match[1];
    for (const px of val.matchAll(/\b(\d+px)\b/g)) {
      assert.ok(ALLOWED_PX.has(px[1]), `off-scale spacing ${px[1]} in "${match[0]}"`);
    }
  }

  for (const file of walk(srcDir, ['.js', '.jsx'])) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /backdrop-blur|animate-pulse|#6366f1|#8b5cf6/i, `AI-slop signature in ${file}`);
  }
});
