import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createPlugPostHandler } from '../lib/acsm/plugPostHandler.mjs';
import { buildPlugRequestedPpuEvent } from '../lib/acsm/ppuEventBuilder.mjs';
import { getPlugState, transitionPlugAssetLifecycle, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';
import { executeAcsmUnplug } from '../lib/acsm/unplugLifecycle.mjs';
import { sanitizeOutboxError } from '../lib/acsm/ppuOutbox.mjs';
import {
  approveGovernanceProfile,
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  enqueuePpuOutboxEvent,
  getActiveGovernanceProfile,
  getGovernanceProfile,
  rejectGovernanceProfile,
} from '../services/governance/governanceStore.js';

const asset = (cpsId, phase = 'registered') => ({
  cps: { id: cpsId, cpsId, lifecyclePhase: phase },
  aas: { id: `urn:test:${cpsId}` },
  interfaces: { baseTopic: cpsId },
});
const expected = (profile) => ({
  profileId: profile.profileId, plugCycleId: profile.plugCycleId, plugEventId: profile.plugEventId,
});

async function isolated(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-g2-recovery-'));
  const previous = { governance: process.env.GOVERNANCE_STORE_PATH, hcm: process.env.HCM_STORE_PATH };
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  process.env.HCM_STORE_PATH = path.join(root, 'hcm.json');
  try { await run(); }
  finally {
    if (previous.governance === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previous.governance;
    if (previous.hcm === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = previous.hcm;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function handler() {
  return createPlugPostHandler({
    jsonResponse: (body, options = {}) => ({ body, status: options.status || 200 }),
    getPlugState,
    updatePlugSnapshot,
    transitionPlugAssetLifecycle,
    executeAcsmUnplug,
    closeGovernancePlugCycle,
    createGovernanceProfileForPlug,
    getActiveGovernanceProfile,
    enqueuePpuOutboxEvent,
    buildPlugRequestedPpuEvent,
    sanitizeOutboxError,
    isEvolutionRequested: () => false,
    logger: { error() {} },
  });
}
const request = (cpsId, plugEventId) => ({ json: async () => ({
  lifecycleTransition: { cpsId, phase: 'plug', plugEventId }, asset: asset(cpsId),
}) });

test('no active cycle stays Ready and an accepted Plug projects its pending identity', async () => isolated(async () => {
  updatePlugSnapshot({ assets: [asset('cpslai1')] });
  assert.equal(getPlugState().assets[0].cps.lifecyclePhase, 'registered');
  assert.equal(getPlugState().assets[0].governance.consistency, 'NO_ACTIVE_CYCLE');
  const result = await handler()(request('cpslai1', 'first-event'));
  assert.equal(result.status, 200);
  assert.equal(result.body.activeProfile.status, 'PENDING_APPROVAL');
  const recovered = getPlugState().assets[0];
  assert.equal(recovered.cps.lifecyclePhase, 'plug');
  assert.equal(recovered.governance.activeProfile.profileId, result.body.profileId);
}));

test('F5-style registered snapshots recover pending, approved and denied active cycles without creating profiles', async () => isolated(async () => {
  for (const [index, status] of ['PENDING_APPROVAL', 'APPROVED', 'DENIED'].entries()) {
    const cpsId = `cpslai${index + 1}`;
    const profile = (await createGovernanceProfileForPlug(cpsId, { id: cpsId }, { plugEventId: `${cpsId}-active` })).profile;
    if (status === 'APPROVED') await approveGovernanceProfile(cpsId, 'operator', expected(profile));
    if (status === 'DENIED') await rejectGovernanceProfile(cpsId, 'operator', expected(profile));
  }
  const before = ['cpslai1', 'cpslai2', 'cpslai3'].map((id) => getGovernanceProfile(id).profiles.length);
  updatePlugSnapshot({ assets: ['cpslai1', 'cpslai2', 'cpslai3'].map((id) => asset(id, 'registered')) });
  const recovered = getPlugState().assets;
  assert.deepEqual(recovered.map((item) => item.cps.lifecyclePhase), ['plug', 'plug', 'plug']);
  assert.deepEqual(recovered.map((item) => item.governance.status), ['PENDING_APPROVAL', 'APPROVED', 'DENIED']);
  assert.ok(recovered.every((item) => item.governance.consistency === 'CONSISTENT'));
  assert.deepEqual(['cpslai1', 'cpslai2', 'cpslai3'].map((id) => getGovernanceProfile(id).profiles.length), before);
}));

test('a different event still conflicts, while Replug after explicit Unplug creates a new cycle', async () => isolated(async () => {
  updatePlugSnapshot({ assets: [asset('cpslai1')] });
  const first = await handler()(request('cpslai1', 'cycle-one'));
  const conflict = await handler()(request('cpslai1', 'cycle-two'));
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.reason, 'ACTIVE_PLUG_CYCLE_CONFLICT');
  const unplugged = executeAcsmUnplug('cpslai1', expected(first.body.activeProfile), '2026-10-28T22:00:00.000Z', 'unplug-cycle-one');
  assert.equal(unplugged.ok, true);
  const second = await handler()(request('cpslai1', 'cycle-two'));
  assert.equal(second.status, 200);
  assert.notEqual(second.body.profileId, first.body.profileId);
  assert.equal(getGovernanceProfile('cpslai1').profiles.length, 2);
}));

test('Plug lifecycle without an active correlated profile is exposed as an inconsistency', async () => isolated(async () => {
  updatePlugSnapshot({ assets: [asset('cpslai2', 'plug')] });
  const projected = getPlugState().assets[0];
  assert.equal(projected.governance.consistency, 'INCONSISTENT');
  assert.equal(projected.governance.reason, 'PLUG_LIFECYCLE_WITHOUT_ACTIVE_GOVERNANCE_PROFILE');
  assert.equal(projected.governance.activeProfile, null);
}));
