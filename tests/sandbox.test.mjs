import assert from 'node:assert/strict';
import test from 'node:test';
import { assertFreeEstimate, assertFreeSandbox, runSandbox } from '../lib/sandbox.mjs';

const settings = { rps: 150, workers: 2, hit: 75 };

test('a missing server key prevents a live run', async () => {
  await assert.rejects(runSandbox(settings, ''), /SANDCOVERY_API_KEY/);
});

test('invalid settings fail before contacting the provider', async () => {
  await assert.rejects(runSandbox({ ...settings, workers: 0 }, ''), /invalid/i);
});

test('only a single free EC2 route can start a sandbox', () => {
  const route = { slug: 'ec2/2x4', provider: 'ec2', payer: ['vcpu_hours'] };
  assertFreeEstimate({ data: [route], unpriced_providers: [] });
  for (const payer of [undefined, [], ['credits'], ['own'], ['vcpu_hours', 'credits']]) {
    assert.throws(() => assertFreeEstimate({ data: [{ ...route, payer }] }), /free/i);
  }
  assert.throws(() => assertFreeEstimate({ data: [] }), /free/i);
  assert.throws(() => assertFreeEstimate({ data: [{ ...route, provider: 'other' }] }), /free/i);
  assert.throws(() => assertFreeEstimate({ data: [{ ...route, slug: 'ec2/8x16' }] }), /free/i);
  assert.throws(() => assertFreeEstimate({ data: [route, route] }), /free/i);
  assert.throws(() => assertFreeEstimate({ data: [route], unpriced_providers: ['ec2'] }), /free/i);
});

test('a change of payer or an unexpected charge blocks the experiment', () => {
  const check = (payer, charge) => assertFreeSandbox({ cost: { payer, you_pay_micro_usd: charge } });
  check('vcpu_hours', 0);
  for (const [payer, charge] of [['credits', 0], ['own', 0], ['vcpu_hours', 1], ['vcpu_hours'], []]) {
    assert.throws(() => check(payer, charge), /free/i);
  }
});
