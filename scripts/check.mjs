import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

for (const dir of ['.', 'lib', 'public', 'tests', 'browser', 'scripts']) {
  const files = readdirSync(dir, { withFileTypes: true }).filter(
    (entry) => entry.isFile() && /\.[cm]?js$/.test(entry.name),
  );
  if (!files.length) {
    console.error('No JavaScript files found in ' + dir);
    process.exit(1);
  }
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', '--', join(dir, file.name)], {
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
