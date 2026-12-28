import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';

let model;

before(async () => {
  const binary = await readFile(new URL('../public/model.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(binary);
  model = instance.exports;
  model.__wasm_call_ctors?.();
});

test('the browser can call every public function in the Blood manifest', () => {
  for (const name of ['apiCapacity', 'dbDemand', 'throughput']) {
    assert.equal(typeof model[name], 'function', 'Missing Blood export: ' + name);
  }
});

test('each API worker adds 100 requests per second of capacity', () => {
  assert.equal(model.apiCapacity(1), 100);
  assert.equal(model.apiCapacity(4), 400);
});

test('only requests admitted by the API can reach the database', () => {
  assert.equal(model.dbDemand(300, 1, 0), 100);
  assert.equal(model.dbDemand(300, 1, 90), 10);
  assert.equal(model.throughput(300, 1, 90), 100);
});

test('two 40 ms database slots can serve 50 uncached requests per second', () => {
  assert.equal(model.throughput(10, 4, 0), 10);
  assert.equal(model.throughput(50, 1, 0), 50);
  assert.equal(model.throughput(300, 4, 0), 50);
});

test('cache hits bypass a saturated database without rounding fractional rates', () => {
  assert.equal(model.dbDemand(150, 2, 45), 82.5);
  assert.equal(model.throughput(150, 2, 45), 117.5);
});

test('a high hit rate leaves enough database capacity to serve all traffic', () => {
  assert.equal(model.dbDemand(150, 2, 75), 37.5);
  assert.equal(model.throughput(150, 2, 75), 150);
});
