import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createLab } from '../server.mjs';

const app = createLab();
let origin;
before(async () => {
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  origin = 'http://127.0.0.1:' + app.address().port;
});
after(() => app.close());

test('only public assets are served, including a runnable model', async () => {
  for (const path of ['/.env', '/server.mjs', '/lib/benchmark.mjs', '/%2e%2e/package.blood']) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
  const response = await fetch(origin + '/model.wasm');
  const { instance } = await WebAssembly.instantiateStreaming(response);
  assert.equal(instance.exports.throughput(150, 2, 50), 125);
});

test('a live run requires a same-origin JSON request with valid controls and a key', async () => {
  const request = (config, headers = {}) =>
    fetch(origin + '/api/run', {
      method: 'POST',
      body: JSON.stringify(config),
      headers: { origin, 'content-type': 'application/json', ...headers },
    });
  const config = { rps: 150, workers: 2, hit: 50 };
  assert.equal((await request(config, { origin: 'https://example.org' })).status, 403);
  assert.equal((await request(config, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await request({ ...config, url: 'http://example.org' })).status, 400);
  assert.equal((await request('x'.repeat(2000))).status, 413);
  assert.equal((await request(config)).status, 503);
});

test('untrusted Host headers cannot turn the local server into a public runner', async () => {
  const { get } = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    get(origin, { headers: { host: 'example.org' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 403);
});
