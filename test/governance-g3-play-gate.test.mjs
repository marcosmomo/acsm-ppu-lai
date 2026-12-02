import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { getPlugState, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';
import { evaluateActiveLifecyclePlayGate } from '../lib/governance/playGateService.mjs';
import {
  approveGovernanceProfile,
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  getActiveGovernanceProfile,
  rejectGovernanceProfile,
} from '../services/governance/governanceStore.js';

const cpsIds = ['cpslai1', 'cpslai2', 'cpslai3'];
const asset = (cpsId, phase = 'registered') => ({
  cps: { id: cpsId, cpsId, lifecyclePhase: phase },
  aas: { id: `urn:test:${cpsId}` },
  interfaces: { baseTopic: cpsId },
});
const identity = (profile) => ({
  profileId: profile.profileId, plugCycleId: profile.plugCycleId, plugEventId: profile.plugEventId,
});
const gate = async (cpsId, profile) => {
  const body = evaluateActiveLifecyclePlayGate({
    cpsId, expected: identity(profile), getActiveGovernanceProfile, getPlugState,
  });
  return { status: body.status, body };
};

async function isolated(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-governance-g3-'));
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

test('active approved profiles authorize Play for all three CPS, including after F5 hydration', async () => isolated(async () => {
  const profiles = [];
  for (const cpsId of cpsIds) {
    const pending = (await createGovernanceProfileForPlug(cpsId, { id: cpsId }, { plugEventId: `${cpsId}-g3` })).profile;
    profiles.push((await approveGovernanceProfile(cpsId, 'operator', identity(pending))).profile);
  }
  updatePlugSnapshot({ assets: cpsIds.map((cpsId) => asset(cpsId, 'registered')) });
  for (const profile of profiles) {
    const result = await gate(profile.cpsId, profile);
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.profileId, profile.profileId);
    assert.equal(result.body.plugCycleId, profile.plugCycleId);
    assert.equal(result.body.plugEventId, profile.plugEventId);
  }
}));

test('pending, denied and historical approved profiles stay blocked', async () => isolated(async () => {
  const pending = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'pending' })).profile;
  updatePlugSnapshot({ assets: [asset('cpslai1')] });
  assert.equal((await gate('cpslai1', pending)).body.reason, 'GOVERNANCE_APPROVAL_REQUIRED');

  closeGovernancePlugCycle('cpslai1', 'test-unplug');
  const deniedPending = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'denied' })).profile;
  const denied = (await rejectGovernanceProfile('cpslai1', 'operator', identity(deniedPending))).profile;
  assert.equal((await gate('cpslai1', denied)).body.reason, 'GOVERNANCE_APPROVAL_REQUIRED');

  closeGovernancePlugCycle('cpslai1', 'test-unplug');
  const approvedPending = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'approved-old' })).profile;
  const approvedOld = (await approveGovernanceProfile('cpslai1', 'operator', identity(approvedPending))).profile;
  closeGovernancePlugCycle('cpslai1', 'test-unplug');
  await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'new-cycle' });
  assert.equal((await gate('cpslai1', approvedOld)).body.reason, 'GOVERNANCE_CYCLE_MISMATCH');
}));

test('Unplug and Replug require a fresh approval and UI approval only refreshes the gate', async () => isolated(async () => {
  const firstPending = (await createGovernanceProfileForPlug('cpslai2', { id: 'cpslai2' }, { plugEventId: 'first' })).profile;
  await approveGovernanceProfile('cpslai2', 'operator', identity(firstPending));
  closeGovernancePlugCycle('cpslai2', 'test-unplug');
  const second = (await createGovernanceProfileForPlug('cpslai2', { id: 'cpslai2' }, { plugEventId: 'second' })).profile;
  updatePlugSnapshot({ assets: [asset('cpslai2')] });
  assert.equal((await gate('cpslai2', second)).body.ok, false);
  const approved = (await approveGovernanceProfile('cpslai2', 'operator', identity(second))).profile;
  assert.equal((await gate('cpslai2', approved)).body.ok, true);

  const plugSource = fs.readFileSync(new URL('../components/PlugFase.js', import.meta.url), 'utf8');
  const approveHandler = plugSource.slice(
    plugSource.indexOf('const handleApproveGovernance ='),
    plugSource.indexOf('const handleRejectGovernance =')
  );
  assert.match(approveHandler, /requestLifecyclePlayGate/);
  assert.doesNotMatch(approveHandler, /handlePlay|addCPS\?\.|startCPSById|publishLifecycleCommand/);
}));
