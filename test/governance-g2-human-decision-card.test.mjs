import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  approveGovernanceProfile,
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  getGovernanceProfile,
  rejectGovernanceProfile,
  updateGovernanceProfile,
} from '../services/governance/governanceStore.js';

const source = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const identity = (profile) => ({
  profileId: profile.profileId,
  plugCycleId: profile.plugCycleId,
  plugEventId: profile.plugEventId,
});

async function isolated(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-governance-g2-'));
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

test('G2 card remains in a body portal and G3 delegates Play enablement to the backend gate', () => {
  const plug = source('components/PlugFase.js');
  const card = source('components/GovernanceConfiguration.js');
  const gate = source('app/api/governance/cps/[cpsId]/play-gate/route.js');
  assert.match(plug, /import \{ createPortal \} from 'react-dom'/);
  assert.match(plug, /<GovernanceConfiguration/);
  assert.match(plug, /await handleReviewGovernance\([\s\S]*?result\.activeProfile/);
  assert.match(plug, /createPortal\([\s\S]*?governance-modal-overlay[\s\S]*?document\.body/);
  assert.match(plug, />\s*Play\s*<\/button>/);
  assert.match(plug, /ppu-action-play"[\s\S]*?disabled=\{!governanceApproved\}/);
  for (const label of ['Apply Governance', 'Save Changes', 'Approve Governance', 'Reject Governance', 'Close']) {
    assert.ok(`${plug}\n${card}`.includes(label), label);
  }
  assert.match(gate, /evaluateActiveLifecyclePlayGate/);
  assert.match(gate, /getActiveGovernanceProfile/);
});

test('Save remains pending, approval and rejection preserve exact cycle identity', async () => isolated(async () => {
  const first = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'g2-save' })).profile;
  const saved = updateGovernanceProfile('cpslai1', {
    governableActions: [{ action: 'ADJUST_TRANSPORT_SPEED', autonomousLimit: 8, humanApprovalLimit: 18 }],
  }, 'operator', identity(first)).profile;
  assert.equal(saved.status, 'PENDING_APPROVAL');
  assert.deepEqual(identity(saved), identity(first));
  const approved = (await approveGovernanceProfile('cpslai1', 'operator', identity(saved))).profile;
  assert.equal(approved.status, 'APPROVED');

  closeGovernancePlugCycle('cpslai1', 'test-unplug');
  const second = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'g2-replug' })).profile;
  const denied = (await rejectGovernanceProfile('cpslai1', 'operator', identity(second))).profile;
  assert.equal(denied.status, 'DENIED');
  assert.notEqual(denied.profileId, approved.profileId);
  assert.equal(getGovernanceProfile('cpslai1').profiles.find((item) => item.profileId === approved.profileId).status, 'APPROVED');
}));

test('a conflicting full identity cannot save, approve or reject the active profile', async () => isolated(async () => {
  const profile = (await createGovernanceProfileForPlug('cpslai2', { id: 'cpslai2' }, { plugEventId: 'g2-conflict' })).profile;
  const wrong = { ...identity(profile), profileId: 'historical-profile' };
  assert.throws(() => updateGovernanceProfile('cpslai2', {
    governableActions: [{ action: 'ADJUST_JOINING_FORCE', autonomousLimit: 5, humanApprovalLimit: 15 }],
  }, 'operator', wrong), /does not match/);
  await assert.rejects(() => approveGovernanceProfile('cpslai2', 'operator', wrong), /does not match/);
  await assert.rejects(() => rejectGovernanceProfile('cpslai2', 'operator', wrong), /does not match/);
  assert.equal(getGovernanceProfile('cpslai2').profile.status, 'PENDING_APPROVAL');
}));
