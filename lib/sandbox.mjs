import { readFile } from 'node:fs/promises';
import { validate } from './benchmark.mjs';

const spec = { slug: 'ec2/2x4', image: 'node:24-trixie', ttl_seconds: 300 };

export function assertFreeEstimate(estimate) {
  const route = estimate?.data?.[0];
  if (
    estimate?.data?.length !== 1 ||
    estimate.unpriced_providers?.length ||
    route?.slug !== spec.slug ||
    route.provider !== 'ec2' ||
    route.payer?.length !== 1 ||
    route.payer[0] !== 'vcpu_hours'
  ) {
    throw new Error('Sandcovery could not confirm a free EC2 route.');
  }
}

export function assertFreeSandbox({ cost }) {
  if (cost?.payer !== 'vcpu_hours' || cost.you_pay_micro_usd !== 0) {
    throw new Error('Sandcovery did not apply free vCPU hours.');
  }
}

export async function runSandbox(config, key) {
  if (!validate(config)) throw new RangeError('Invalid experiment settings.');
  if (!key?.trim()) throw new Error('SANDCOVERY_API_KEY is missing.');

  async function request(stage, path, body, headers = {}) {
    let response;
    try {
      response = await fetch('https://www.sandcovery.com/api/v1/' + path, {
        method: body ? 'POST' : 'DELETE',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      const reason = error.name === 'TimeoutError' ? 'timed out' : 'could not connect';
      throw new Error(`Sandcovery ${stage} ${reason}.`);
    }
    if (!response.ok) throw new Error(`Sandcovery ${stage} failed (HTTP ${response.status}).`);
    return response.json().catch(() => {
      throw new Error(`Sandcovery ${stage} returned invalid JSON.`);
    });
  }

  // Only the fixed experiment and three bounded numbers enter the remote shell.
  const { rps, workers, hit } = config;
  const settings = JSON.stringify({ rps, workers, hit });
  const source = await readFile(new URL('./benchmark.mjs', import.meta.url), 'base64');
  const command = `cd /tmp && printf %s '${source}' | base64 -d > benchmark.mjs && node benchmark.mjs '${settings}'`;

  assertFreeEstimate(await request('estimate', 'estimates', spec));
  const box = await request('create', 'sandboxes', spec, { 'Idempotency-Key': crypto.randomUUID() });
  const path = 'sandboxes/' + encodeURIComponent(box.id);
  try {
    assertFreeSandbox(box);
    const result = await request('experiment', path + '/exec', { command, timeout_seconds: 30 });
    if (result.timed_out) throw new Error('The experiment timed out.');
    if (result.exit_code !== 0) throw new Error('The benchmark failed inside the sandbox.');
    try {
      return JSON.parse(result.stdout);
    } catch {
      throw new Error('The benchmark returned invalid JSON.');
    }
  } finally {
    assertFreeSandbox(await request('cleanup', path));
  }
}
