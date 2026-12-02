import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPlugPostHandler } from '../lib/acsm/plugPostHandler.mjs';
import { evaluateLifecyclePlayGate } from '../lib/governance/lifecycleGate.mjs';
import { executeAcsmUnplug } from '../lib/acsm/unplugLifecycle.mjs';
import { getPlugState, transitionPlugAssetLifecycle, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';
import {
  approveGovernanceProfile,
  closeGovernancePlugCycle,
  closeGovernancePlugCycleCorrelated,
  createGovernanceProfileForPlug,
  getActiveGovernanceProfile,
  getGovernanceProfile,
  rejectGovernanceProfile,
} from '../services/governance/governanceStore.js';

const CPS_ID = 'cpslai1';
const AAS_ID = 'urn:test:cpslai1:aas';

test('Plug -> approval -> Play -> Unplug -> Plug keeps the new profile pending after a stale snapshot', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-replug-governance-'));
  const previousStore = process.env.GOVERNANCE_STORE_PATH;
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  const state = {
    assets: [{ cps: { cpsId: CPS_ID, lifecyclePhase: 'registered' }, aas: { id: AAS_ID } }],
  };
  const projectGovernance = () => {
    const activeProfile = getActiveGovernanceProfile(CPS_ID);
    return {
      ...structuredClone(state),
      assets: state.assets.map((asset) => ({
        ...structuredClone(asset),
        cps: activeProfile
          ? {
              ...structuredClone(asset.cps),
              lifecyclePhase: 'plug',
              lifecycle: {
                ...(asset.cps?.lifecycle || {}),
                currentPhase: 'plug',
                phase: 'plug',
              },
            }
          : structuredClone(asset.cps),
        governance: activeProfile
          ? {
              activeProfile,
              profileId: activeProfile.profileId,
              plugCycleId: activeProfile.plugCycleId,
              plugEventId: activeProfile.plugEventId,
              status: activeProfile.status,
              plugCycleStatus: activeProfile.plugCycleStatus,
              consistency: 'CONSISTENT',
            }
          : {
              activeProfile: null,
              consistency: 'NO_ACTIVE_CYCLE',
            },
      })),
    };
  };
  const response = (body, options = {}) => ({ body, status: options.status || 200 });
  const handler = createPlugPostHandler({
    jsonResponse: response,
    getPlugState: projectGovernance,
    updatePlugSnapshot: (snapshot) => {
      state.assets = structuredClone(snapshot.assets || state.assets);
      return projectGovernance();
    },
    transitionPlugAssetLifecycle: (_cpsId, phase) => {
      state.assets[0].cps.lifecyclePhase = phase;
      return { ok: true, state: projectGovernance() };
    },
    executeAcsmUnplug: (_cpsId, identity, _timestamp, unplugEventId) => {
      state.assets[0].cps.lifecyclePhase = 'unplug';
      const governance = closeGovernancePlugCycleCorrelated({
        cpsId: CPS_ID, ...identity, unplugEventId,
        unplugEvidence: { accepted: true, transitionId: `acsm-unplug:${unplugEventId}` },
        closedBy: 'lifecycle-unplug',
      });
      return { ok: true, governanceStatus: governance.governanceStatus };
    },
    closeGovernancePlugCycle,
    createGovernanceProfileForPlug,
    enqueuePpuOutboxEvent: () => ({ stored: true }),
    buildPlugRequestedPpuEvent: ({ plugEventId }) => ({ eventId: plugEventId }),
    sanitizeOutboxError: (error) => ({ code: error.code || 'ERROR' }),
    getActiveGovernanceProfile,
  });
  const lifecycleRequest = (phase, plugEventId, profile = null) => ({
    json: async () => ({ lifecycleTransition: { cpsId: CPS_ID, phase, plugEventId,
      ...(profile ? { profileId: profile.profileId, plugCycleId: profile.plugCycleId,
        plugEventId: profile.plugEventId, unplugEventId: `${CPS_ID}-unplug-test` } : {}) }, asset: state.assets[0] }),
  });

  try {
    const first = await handler(lifecycleRequest('plug', 'plug-cycle-1'));
    assert.equal(first.body.activeProfile.status, 'PENDING_APPROVAL');
    assert.equal(first.body.cpsId, CPS_ID);
    assert.equal(first.body.profileId, first.body.activeProfile.profileId);
    assert.equal(first.body.plugCycleId, first.body.activeProfile.plugCycleId);
    assert.equal(first.body.plugEventId, 'plug-cycle-1');
    const approved = (await approveGovernanceProfile(CPS_ID, 'test-human')).profile;
    assert.equal(evaluateLifecyclePlayGate({ cpsId: CPS_ID, profile: approved, plugState: projectGovernance() }).ok, true);
    state.assets[0].cps.lifecyclePhase = 'play';

    await handler(lifecycleRequest('unplug', null, approved));
    assert.equal(getActiveGovernanceProfile(CPS_ID), null);

    const second = await handler(lifecycleRequest('plug', 'plug-cycle-2'));
    assert.equal(second.body.activeProfile.status, 'PENDING_APPROVAL');
    assert.notEqual(second.body.activeProfile.profileId, approved.profileId);
    assert.equal(
      second.body.activeProfile.policies.governableActions[0].action,
      'ADJUST_TRANSPORT_SPEED'
    );

    const staleSnapshot = structuredClone(state.assets);
    staleSnapshot[0].cps.lifecyclePhase = 'unplug';
    await handler({ json: async () => ({ assets: staleSnapshot, operationallyLinked: 0 }) });

    const recovered = getGovernanceProfile(CPS_ID);
    assert.equal(recovered.activeProfile.profileId, second.body.activeProfile.profileId);
    assert.equal(recovered.governanceStatus, 'PENDING_APPROVAL');
    const gate = evaluateLifecyclePlayGate({
      cpsId: CPS_ID,
      profile: recovered.activeProfile,
      plugState: projectGovernance(),
    });
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'GOVERNANCE_APPROVAL_REQUIRED');
  } finally {
    if (previousStore === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previousStore;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('DENIED Plug -> Unplug -> fresh Plug requires a new human approval before Play', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-denied-unplug-'));
  const previousStore = process.env.GOVERNANCE_STORE_PATH;
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  updatePlugSnapshot({
    assets: [{ cps: { cpsId: 'cpslai3', id: 'cpslai3', lifecyclePhase: 'registered' }, aas: { id: 'urn:test:cpslai3:aas' } }],
  });
  const response = (body, options = {}) => ({ body, status: options.status || 200 });
  const handler = createPlugPostHandler({
    jsonResponse: response,
    getPlugState,
    transitionPlugAssetLifecycle,
    updatePlugSnapshot,
    executeAcsmUnplug,
    closeGovernancePlugCycle,
    createGovernanceProfileForPlug,
    enqueuePpuOutboxEvent: () => ({ stored: true }),
    buildPlugRequestedPpuEvent: ({ plugEventId }) => ({ eventId: plugEventId }),
    sanitizeOutboxError: (error) => ({ code: error.code || 'ERROR' }),
    getActiveGovernanceProfile,
    getEvolutionObserver: () => null,
    isEvolutionRequested: () => false,
    logger: { error() {}, warn() {} },
  });
  const request = (phase, plugEventId, profile = null) => ({
    json: async () => ({ lifecycleTransition: { cpsId: 'cpslai3', phase, plugEventId,
      ...(profile ? { profileId: profile.profileId, plugCycleId: profile.plugCycleId,
        plugEventId: profile.plugEventId, unplugEventId: 'cpslai3-unplug-cycle-1' } : {}) } }),
  });

  try {
    const firstPlug = await handler(request('plug', 'cpslai3-denied-cycle-1'));
    assert.equal(firstPlug.body.activeProfile.status, 'PENDING_APPROVAL');
    const firstDenied = (await rejectGovernanceProfile('cpslai3', 'human-reviewer')).profile;
    const blockedBeforeUnplug = evaluateLifecyclePlayGate({
      cpsId: 'cpslai3', profile: firstDenied, plugState: getPlugState(),
    });
    assert.equal(blockedBeforeUnplug.ok, false);
    assert.equal(blockedBeforeUnplug.governanceStatus, 'DENIED');

    const unplugged = await handler(request('unplug', null, firstDenied));
    assert.equal(unplugged.body.ok, true);
    assert.equal(unplugged.body.lifecyclePhase, 'unplug');
    assert.equal(unplugged.body.plugCycleStatus, 'CLOSED');
    assert.equal(getActiveGovernanceProfile('cpslai3'), null);
    assert.equal(getGovernanceProfile('cpslai3').profiles[0].status, 'DENIED');

    const secondPlug = await handler(request('plug', 'cpslai3-denied-cycle-2'));
    const pending = secondPlug.body.activeProfile;
    assert.equal(pending.status, 'PENDING_APPROVAL');
    assert.notEqual(pending.profileId, firstDenied.profileId);
    assert.notEqual(pending.plugCycleId, firstDenied.plugCycleId);
    assert.equal(
      evaluateLifecyclePlayGate({ cpsId: 'cpslai3', profile: pending, plugState: getPlugState() }).ok,
      false
    );
    assert.equal(getGovernanceProfile('cpslai3').profiles.find((item) => item.profileId === firstDenied.profileId).status, 'DENIED');

    const approved = (await approveGovernanceProfile('cpslai3', 'human-reviewer')).profile;
    assert.equal(approved.profileId, pending.profileId);
    assert.equal(
      evaluateLifecyclePlayGate({ cpsId: 'cpslai3', profile: approved, plugState: getPlugState() }).ok,
      true
    );
    assert.equal(getGovernanceProfile('cpslai3').profiles.length, 2);
    assert.equal(getGovernanceProfile('cpslai3').profiles[0].status, 'DENIED');
  } finally {
    if (previousStore === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previousStore;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
