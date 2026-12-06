import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(frontendDir, 'src');

const AI_CLICHES = [
  /\bdelve\b/i,
  /\btapestry\b/i,
  /\bunlock the power\b/i,
  /\bseamless(?:ly)?\b/i,
  /\bcutting-edge\b/i,
  /\bempower(?:ing)?\b/i,
  /\brevolutionize\b/i,
  /\bsupercharge\b/i,
  /\bgame-changer\b/i,
  /\bdive deep\b/i,
  /\bcomprehensive suite\b/i,
  /\blorem ipsum\b/i,
  /\bTODO\b/,
  /\bTBD\b/,
];

test('user-facing copy across /statistics, /docs, /playground, /status, and / is plain, accurate, and cliché-free', () => {
  const requiredFiles = [
    path.join(srcDir, 'pages', 'StatisticsPage.jsx'),
    path.join(srcDir, 'pages', 'HomePage.jsx'),
    path.join(srcDir, 'pages', 'DocsPage.jsx'),
    path.join(srcDir, 'pages', 'PlaygroundPage.jsx'),
    path.join(srcDir, 'pages', 'StatusPage.jsx'),
    path.join(srcDir, 'content', 'site.js'),
    path.join(srcDir, 'content', 'apiReference.js'),
  ];

  const allText = requiredFiles.map((f) => {
    assert.ok(fs.existsSync(f), `missing required copy file: ${f}`);
    const content = fs.readFileSync(f, 'utf8');
    for (const re of AI_CLICHES) {
      assert.doesNotMatch(content, re, `AI cliche ${re} found in ${f}`);
    }
    return content;
  }).join('\n');

  assert.match(allText, /Petroleum Planning & Analysis Cell \(PPAC\)/);
  assert.match(allText, /'000 MT/);
  assert.match(allText, /Rs crore/i);
  assert.match(allText, /US\$ million/i);
  assert.match(allText, /100 requests per 15 minutes/);
  assert.match(allText, /each server instance/);
});
