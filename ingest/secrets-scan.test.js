import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

const TOKEN_PATTERNS = [
  new RegExp(['gh', 'p_[A-Za-z0-9]{20,}'].join('')),
  new RegExp(['github', '_pat_[A-Za-z0-9_]{20,}'].join('')),
  new RegExp(['AK', 'IA[0-9A-Z]{16}'].join('')),
  new RegExp(['-----BEGIN [A-Z ]*PRI', 'VATE KEY-----'].join('')),
  /DATA_GOV_API_KEY\s*[:=]\s*['"][A-Za-z0-9_-]{16,}['"]/,
  /api-key=[A-Za-z0-9_-]{16,}/i,
];

test('working tree and gitignore keep secrets out of source and read DATA_GOV_API_KEY from process.env', () => {
  const gitignore = readFileSync(join(rootDir, '.gitignore'), 'utf8');
  assert.match(gitignore, /^\.env$/m);

  const clientSrc = readFileSync(join(rootDir, 'ingest', 'stats-client.js'), 'utf8');
  const runSrc = readFileSync(join(rootDir, 'ingest', 'run-stats.js'), 'utf8');
  assert.match(runSrc + clientSrc, /process\.env\.DATA_GOV_API_KEY/);

  for (const sub of ['ingest', 'backend/src', 'frontend/src', '.github']) {
    for (const file of walk(join(rootDir, sub))) {
      if (/\.test\.(js|mjs)$/.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      for (const re of TOKEN_PATTERNS) {
        assert.doesNotMatch(text, re, `secret pattern matched in ${file}`);
      }
    }
  }
});

test('git history contains no leaked tokens or hardcoded DATA_GOV_API_KEY values', () => {
  const diff = execFileSync(
    'git',
    ['log', '-p', '--all', '--', 'ingest', 'backend/src', 'frontend/src', '.github', ':!*.test.js', ':!*.test.mjs'],
    { cwd: rootDir, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 },
  );
  for (const re of TOKEN_PATTERNS) {
    assert.doesNotMatch(diff, re, 'secret pattern found in git history');
  }
});
