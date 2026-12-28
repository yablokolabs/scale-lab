import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { benchmark, validate } from '../lib/benchmark.mjs';

const execute = promisify(execFile);
const script = fileURLToPath(new URL('../lib/benchmark.mjs', import.meta.url));
const config = { rps: 150, workers: 2, hit: 75 };

test('only the three bounded workload settings are accepted', async () => {
  assert.ok(validate({ rps: 10, workers: 1, hit: 0 }));
  assert.ok(validate({ rps: 300, workers: 4, hit: 90 }));
  assert.ok(validate(config));
  const invalid = [
    null,
    [],
    {},
    { rps: 10, workers: 1 },
    { ...config, url: 'https://example.org' },
    ...[0, 11, 310, '150', Infinity].map((rps) => ({ ...config, rps })),
    ...[0, 1.5, 5, '2'].map((workers) => ({ ...config, workers })),
    ...[-5, 32, 95, '75'].map((hit) => ({ ...config, hit })),
  ];
  for (const input of invalid) {
    assert.equal(validate(input), false, JSON.stringify(input));
    await assert.rejects(benchmark(input), RangeError);
  }
});

test('a quiet service completes every request, reading the database only for misses', async () => {
  const { baseline, tuned } = await benchmark({ rps: 10, workers: 1, hit: 75 });
  for (const run of [baseline, tuned]) {
    assert.equal(run.total, 40);
    assert.equal(run.rejected, 0);
    assert.ok(run.throughput > 8 && run.throughput <= 10);
    assert.ok(run.p95 >= 45, 'the slowest requests include both service stages');
  }
  assert.equal(baseline.dbReads, 40);
  assert.equal(tuned.dbReads, 10);
});

test('the sandbox command reports overload, then higher throughput with fewer reads', async () => {
  const { stdout, stderr } = await execute(process.execPath, [script, JSON.stringify(config)], {
    timeout: 25_000,
  });
  assert.equal(stderr, '');
  const report = JSON.parse(stdout);
  assert.deepEqual(report.config, config);
  const { baseline, tuned } = report;
  assert.equal(baseline.total, 600);
  assert.equal(tuned.total, baseline.total);
  assert.ok(baseline.rejected > 300);
  assert.equal(baseline.dbReads, baseline.total - baseline.rejected);
  assert.ok(baseline.throughput > 0 && baseline.throughput < 60);
  assert.ok(tuned.throughput > 2 * baseline.throughput);
  assert.ok(tuned.rejected < baseline.rejected);
  assert.ok(tuned.dbReads > 0 && tuned.dbReads < baseline.dbReads);
  assert.ok(tuned.p95 >= 45, 'fast overload rejections do not count as service');
});
