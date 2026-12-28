import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('syntax checks diagnose missing sources and handle spaces without executing scripts', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'scale-check-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const checker = fileURLToPath(new URL('../scripts/check.mjs', import.meta.url));
  const run = () => spawnSync(process.execPath, [checker], { cwd, encoding: 'utf8' });
  for (const file of [
    'server.mjs',
    'playwright.config.cjs',
    'lib/module.mjs',
    'public/app.js',
    'tests/unit.mjs',
    'scripts/check.mjs',
  ]) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), '');
  }
  mkdirSync(join(cwd, 'browser'));
  const empty = run();
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /no .*files.*browser/i);
  const script = join(cwd, 'browser', 'two words.cjs');
  writeFileSync(script, 'const = 2');
  const invalid = run();
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /two words\.cjs/);
  writeFileSync(script, 'throw Error("do not run")');
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
});
