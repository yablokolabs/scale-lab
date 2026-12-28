import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const fields = Object.keys(config);
  if (fields.length !== 3 || !['rps', 'workers', 'hit'].every((key) => fields.includes(key)))
    return false;
  const { rps, workers, hit } = config;
  return (
    Number.isInteger(rps) &&
    rps >= 10 &&
    rps <= 300 &&
    rps % 10 === 0 &&
    Number.isInteger(workers) &&
    workers >= 1 &&
    workers <= 4 &&
    Number.isInteger(hit) &&
    hit >= 0 &&
    hit <= 90 &&
    hit % 5 === 0
  );
}

// Pass a released slot directly to the oldest waiter. Excess arrivals get a 503.
function pool(slots, serviceMs) {
  const queue = [];
  return async () => {
    if (slots > 0) slots--;
    else if (queue.length >= 4) return false;
    else await new Promise((resolve) => queue.push(resolve));
    await delay(serviceMs);
    if (queue.length) queue.shift()();
    else slots++;
    return true;
  };
}

async function run({ rps, workers, hit }) {
  const api = pool(workers, 10);
  const db = pool(2, 40);
  let dbReads = 0;
  let hitCredit = 0;
  const server = createServer(async (_, res) => {
    let ok = await api();
    if (ok) {
      // Spread hits evenly over admitted requests without random sampling noise.
      hitCredit += hit;
      if (hitCredit >= 100) hitCredit -= 100;
      else {
        ok = await db();
        if (ok) dbReads++;
      }
    }
    res.writeHead(ok ? 204 : 503).end();
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = 'http://127.0.0.1:' + server.address().port;
    const total = 4 * rps;
    const start = performance.now();
    // Arrivals are independent of previous responses, including slow ones.
    const requests = Array.from({ length: total }, async (_, index) => {
      await delay((index * 1000) / rps);
      const sent = performance.now();
      const response = await fetch(url);
      await response.arrayBuffer();
      return response.ok ? performance.now() - sent : null;
    });
    const [responses] = await Promise.all([Promise.allSettled(requests), delay(4000)]);
    const failure = responses.find((response) => response.status === 'rejected');
    if (failure) throw failure.reason;
    const elapsed = Math.max(4, (performance.now() - start) / 1000);
    const completed = responses
      .map((response) => response.value)
      .filter((ms) => ms !== null)
      .sort((a, b) => a - b);
    return {
      throughput: Number((completed.length / elapsed).toFixed(1)),
      p95: Math.round(completed[Math.ceil(completed.length * 0.95) - 1]),
      rejected: total - completed.length,
      total,
      dbReads,
    };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

export async function benchmark(config) {
  if (!validate(config)) throw new RangeError('Invalid workload settings');
  const baseline = await run({ rps: config.rps, workers: 1, hit: 0 });
  const tuned = await run(config);
  return { config, baseline, tuned };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(JSON.stringify(await benchmark(JSON.parse(process.argv[2]))));
}
