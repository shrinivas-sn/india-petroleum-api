import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));
const frontendDir = fileURLToPath(new URL('../../frontend', import.meta.url));

function runAudit(cwd) {
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmBin, ['audit', '--json', '--omit=dev'], {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  assert.ok(res.stdout && res.stdout.trim().startsWith('{'), `npm audit failed in ${cwd}: ${res.stderr}`);
  return JSON.parse(res.stdout);
}

test('lockfiles exist and root + frontend dependencies have no unmitigated high or critical vulnerabilities', () => {
  assert.ok(existsSync(`${rootDir}/package-lock.json`), 'root package-lock.json missing');
  assert.ok(existsSync(`${frontendDir}/package-lock.json`), 'frontend package-lock.json missing');
  // Lower-case `docs/` is the path in git; a Linux runner does not accept `DOCS/`.
  const decisions = readFileSync(`${rootDir}/docs/DECISIONS.md`, 'utf8');

  for (const [label, dir] of [['root', rootDir], ['frontend', frontendDir]]) {
    const audit = runAudit(dir);
    const vulns = audit.vulnerabilities ?? {};
    for (const [pkg, info] of Object.entries(vulns)) {
      if (info.severity === 'high' || info.severity === 'critical') {
        assert.ok(
          decisions.includes(pkg),
          `${label} dependency "${pkg}" has ${info.severity} vulnerability with no recorded mitigation in docs/DECISIONS.md`,
        );
      }
    }
  }
});
