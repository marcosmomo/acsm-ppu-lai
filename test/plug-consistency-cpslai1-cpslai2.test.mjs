import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  approveGovernanceProfile,
} from '../services/governance/governanceStore.js';
import {
  getPlugState,
  transitionPlugAssetLifecycle,
  updatePlugSnapshot,
} from '../lib/acsm/plugStore.mjs';
import { evaluatePlugConsistency } from '../lib/acsm/plugConsistency.mjs';

test('Plug/Replug consistency survives delayed snapshots and idempotent post-commit responses for all LAI CPS', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-plug-consistency-'));
  const previousStore = process.env.GOVERNANCE_STORE_PATH;
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  const cpsIds = ['cpslai1', 'cpslai2', 'cpslai3'];
  const registeredAssets = cpsIds.map((cpsId) => ({
    cps: { id: cpsId, cpsId, lifecyclePhase: 'registered' },
    aas: { id: `urn:test:${cpsId}` },
    interfaces: { baseTopic: cpsId },
  }));

  try {
    updatePlugSnapshot({ assets: structuredClone(registeredAssets), operationallyLinked: 0 });
    for (const cpsId of cpsIds) {
      const first = (await createGovernanceProfileForPlug(cpsId, { id: cpsId }, { plugEventId: `${cpsId}-first` })).activeProfile;
      transitionPlugAssetLifecycle(cpsId, 'plug');
      updatePlugSnapshot({ assets: structuredClone(registeredAssets), operationallyLinked: 0 });
      let projected = getPlugState().assets.find((asset) => asset.cps.cpsId === cpsId);
      assert.equal(projected.cps.lifecyclePhase, 'plug');
      assert.equal(projected.governance.activeProfile.profileId, first.profileId);
      assert.equal(projected.governance.activeProfile.plugCycleId, first.plugCycleId);
      assert.equal(projected.governance.status, 'PENDING_APPROVAL');
      const approved = (await approveGovernanceProfile(cpsId, 'test-human')).profile;
      const approvedState = getPlugState();
      assert.equal(evaluatePlugConsistency({
        cpsId,
        result: { ok: true, idempotent: true, cpsId, profileId: approved.profileId, plugCycleId: approved.plugCycleId, plugEventId: approved.plugEventId, governanceStatus: approved.status, activeProfile: approved },
        governanceData: { governanceStatus: approved.status, activeProfile: approved },
        plugState: approvedState,
      }).ok, true);

      closeGovernancePlugCycle(cpsId, 'test-unplug');
      transitionPlugAssetLifecycle(cpsId, 'unplug');
      const second = (await createGovernanceProfileForPlug(cpsId, { id: cpsId }, { plugEventId: `${cpsId}-second` })).activeProfile;
      transitionPlugAssetLifecycle(cpsId, 'plug');
      updatePlugSnapshot({ assets: structuredClone(registeredAssets), operationallyLinked: 0 });
      projected = getPlugState().assets.find((asset) => asset.cps.cpsId === cpsId);
      assert.notEqual(second.profileId, first.profileId);
      assert.equal(projected.governance.activeProfile.profileId, second.profileId);
      assert.equal(projected.governance.activeProfile.plugCycleId, second.plugCycleId);
      assert.equal(projected.governance.activeProfile.cpsId, cpsId);
      assert.equal(projected.governance.status, 'PENDING_APPROVAL');
      assert.equal(evaluatePlugConsistency({
        cpsId,
        result: { ok: true, cpsId, profileId: second.profileId, plugCycleId: second.plugCycleId, plugEventId: second.plugEventId, governanceStatus: second.status, activeProfile: second },
        governanceData: { governanceStatus: second.status, activeProfile: second },
        plugState: getPlugState(),
      }).ok, true);
    }
  } finally {
    if (previousStore === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previousStore;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
