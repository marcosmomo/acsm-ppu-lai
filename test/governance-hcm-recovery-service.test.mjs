import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadConfig, validateConfig } from '../services/acsm-governance-hcm-recovery/config.mjs';
import { startService } from '../services/acsm-governance-hcm-recovery/service.mjs';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const configFor = (governanceStorePath, overrides = {}) => ({
  enabled: true, governanceStorePath, intervalMs: 250, lockTimeoutMs: 2000, ...overrides,
});

test('recovery is opt-in and configuration validates an absolute shared governance path', async () => {
  assert.equal(loadConfig({}, os.tmpdir()).enabled, false);
  assert.throws(() => validateConfig({ enabled: false }), /disabled/);
  assert.equal(loadConfig({ ACSM_GOVERNANCE_HCM_RECOVERY_ENABLED: 'true' }, os.tmpdir()).enabled, true);
});

test('startup drains once and periodic attempts resume pending delivery with explicit diagnostics', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-hcm-recovery-periodic-'));
  const storePath = path.join(directory, 'governance.json');
  const attempts = [];
  const warnings = [];
  const runtime = await startService(configFor(storePath), {
    getStorePath: () => storePath,
    flush: async () => {
      attempts.push(Date.now());
      return attempts.length === 1
        ? [{ status: 'pending', eventId: 'stable-event', error: { code: 'HCM_TEMPORARY', message: 'offline' } }]
        : [{ status: 'delivered', eventId: 'stable-event' }];
    },
    logger: { warn: (...args) => warnings.push(args), error: (...args) => { throw new Error(args.join(' ')); } },
  });
  try {
    assert.equal(attempts.length, 1, 'startup performs recovery before returning');
    assert.equal(warnings.length, 1, 'pending failures are logged, not silently retried');
    await pause(320);
    assert.ok(attempts.length >= 2, 'timer retries the same pending drain');
  } finally {
    await runtime.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('two recovery workers sharing the governance file are mutually exclusive', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-hcm-recovery-lock-'));
  const storePath = path.join(directory, 'governance.json');
  let active = 0;
  let maximumActive = 0;
  let calls = 0;
  const flush = async () => {
    calls += 1;
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await pause(80);
    active -= 1;
    return [];
  };
  let first;
  let second;
  try {
    [first, second] = await Promise.all([
      startService(configFor(storePath, { intervalMs: 5000 }), { flush, getStorePath: () => storePath, logger: {} }),
      startService(configFor(storePath, { intervalMs: 5000 }), { flush, getStorePath: () => storePath, logger: {} }),
    ]);
    assert.equal(calls, 2);
    assert.equal(maximumActive, 1);
    assert.equal(fs.existsSync(`${storePath}.lock`), false, 'lock is released after completed recovery');
  } finally {
    await Promise.all([first?.close(), second?.close()]);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
