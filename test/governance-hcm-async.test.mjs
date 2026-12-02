import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openEpisode } from '../services/memory/cognitiveEpisodicMemoryService.js';
import {
  approveGovernanceProfile,
  checkGovernance,
  createGovernanceProfileForPlug,
  flushPendingGovernanceHcmEvents,
} from '../services/governance/governanceStore.js';

test('governance commits first; failed HCM event stays pending and retries idempotently', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'governance-hcm-async-'));
  const previous = {
    governance: process.env.GOVERNANCE_STORE_PATH,
    hcm: process.env.HCM_STORE_PATH,
    mode: process.env.ACSM_HCM_STORAGE,
  };
  const governancePath = path.join(directory, 'governance.json');
  const hcmPath = path.join(directory, 'hcm.json');
  process.env.GOVERNANCE_STORE_PATH = governancePath;
  process.env.HCM_STORE_PATH = hcmPath;
  process.env.ACSM_HCM_STORAGE = 'json';
  try {
    const episodeId = openEpisode({
      trigger: 'governance-hcm-test', targetCps: 'cpslai1', source: 'acsm1',
      contextSnapshot: { cpsId: 'cpslai1', testOnly: true },
    }).episode.episodeId;
    await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' });
    const unavailablePath = path.join(directory, 'temporarily-unavailable.json');
    fs.writeFileSync(unavailablePath, '{ invalid JSON', 'utf8');
    process.env.HCM_STORE_PATH = unavailablePath;
    const check = await checkGovernance({ cpsId: 'cpslai1', action: 'ADJUST_TRANSPORT_SPEED', variation: 1, episodeId });
    assert.equal(check.decision, 'DENY');
    assert.equal(check.hcmPersistence[0].status, 'pending');
    assert.equal(JSON.parse(fs.readFileSync(governancePath, 'utf8')).history[0].eventType, 'GOVERNANCE_CHECK');

    process.env.HCM_STORE_PATH = hcmPath;
    const retried = await flushPendingGovernanceHcmEvents();
    assert.equal(retried[0].status, 'delivered');
    const events = JSON.parse(fs.readFileSync(hcmPath, 'utf8')).events;
    assert.ok(events.some((event) => event.episodeId === episodeId && event.eventType === 'governance_check'));
    assert.equal(events.filter((event) => event.eventType === 'governance_check').length, 1);
    assert.deepEqual(await flushPendingGovernanceHcmEvents(), [], 'delivered entries are not resent after recovery/restart');
  } finally {
    if (previous.governance === undefined) delete process.env.GOVERNANCE_STORE_PATH; else process.env.GOVERNANCE_STORE_PATH = previous.governance;
    if (previous.hcm === undefined) delete process.env.HCM_STORE_PATH; else process.env.HCM_STORE_PATH = previous.hcm;
    if (previous.mode === undefined) delete process.env.ACSM_HCM_STORAGE; else process.env.ACSM_HCM_STORAGE = previous.mode;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('profile and approval HCM mirroring does not synthesize an episode', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'governance-hcm-no-episode-'));
  const previous = { governance: process.env.GOVERNANCE_STORE_PATH, hcm: process.env.HCM_STORE_PATH };
  const hcmPath = path.join(directory, 'hcm.json');
  process.env.GOVERNANCE_STORE_PATH = path.join(directory, 'governance.json');
  process.env.HCM_STORE_PATH = hcmPath;
  try {
    const created = await createGovernanceProfileForPlug('cpslai2', { id: 'cpslai2' });
    assert.equal(created.hcmPersistence.status, 'skipped');
    const approved = await approveGovernanceProfile('cpslai2', 'test-human');
    assert.equal(approved.hcmPersistence.status, 'skipped');
    const outbox = JSON.parse(fs.readFileSync(process.env.GOVERNANCE_STORE_PATH, 'utf8')).hcmOutbox;
    assert.ok(Object.values(outbox).length >= 2);
    assert.ok(Object.values(outbox).every((entry) => entry.status === 'skipped' && entry.reason === 'HCM_EPISODE_NOT_PROVIDED'));
    assert.deepEqual(await flushPendingGovernanceHcmEvents(), []);
    assert.equal(fs.existsSync(hcmPath), false);
  } finally {
    if (previous.governance === undefined) delete process.env.GOVERNANCE_STORE_PATH; else process.env.GOVERNANCE_STORE_PATH = previous.governance;
    if (previous.hcm === undefined) delete process.env.HCM_STORE_PATH; else process.env.HCM_STORE_PATH = previous.hcm;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
