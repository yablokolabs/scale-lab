import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { validate } from './lib/benchmark.mjs';
import { runSandbox } from './lib/sandbox.mjs';

const assets = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['style.css', 'text/css'],
  ['app.js', 'text/javascript'],
  ['model.wasm', 'application/wasm'],
  ['recording.json', 'application/json'],
  ['mark.svg', 'image/svg+xml'],
  ...['clients', 'workers', 'cache', 'database'].map((name) => [name + '.svg', 'image/svg+xml']),
]);

export function createLab(key = '') {
  let running = false;
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    const host = req.headers.host;
    const port = req.socket.localPort;
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host)) return send(403);
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST' && req.url === '/api/run') {
      if (req.headers.origin !== 'http://' + host) return send(403);
      if (req.headers['content-type'] !== 'application/json') return send(415);
      let config;
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) return send(413);
        }
        config = JSON.parse(body);
      } catch {
        return send(400);
      }
      if (!validate(config)) return send(400);
      if (!key) return send(503, { error: 'Live experiments need a server key.' });
      if (running) return send(409, { error: 'An experiment is already running.' });
      running = true;
      try {
        send(200, await runSandbox(config, key));
      } catch (err) {
        console.error('Experiment failed.', err.message);
        send(502, { error: 'The Sandcovery run failed. Check the local server log for details.' });
      } finally {
        running = false;
      }
      return;
    }
    const path = req.url.split('?')[0];
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (req.method !== 'GET' || !assets.has(file)) return send(404);
    try {
      let content = await readFile(new URL('public/' + file, import.meta.url));
      if (file === 'index.html' && key)
        content = content.toString().replace('data-mode="recorded"', 'data-mode="live"');
      res.writeHead(200, { 'Content-Type': assets.get(file) }).end(content);
    } catch {
      send(404);
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const app = createLab(process.env.SANDCOVERY_API_KEY?.trim());
  app.listen(Number(process.env.PORT || 4380), '127.0.0.1', () => {
    console.log('Scale Lab available at http://127.0.0.1:' + app.address().port);
  });
}
