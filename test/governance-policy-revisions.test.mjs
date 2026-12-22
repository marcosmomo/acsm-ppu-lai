import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildGovernanceProfile } from '../lib/governance/policies.js';
import { evaluatePhysicalRecommendationGovernance } from '../lib/governance/physicalRecommendationGovernance.mjs';
import { assertPolicyRevisionPlugPhase } from '../lib/governance/policyRevisionLifecycleGuard.mjs';
import { getPlugState, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';
import { buildExecutionPpuEvent, buildPlugRequestedPpuEvent } from '../lib/acsm/ppuEventBuilder.mjs';
import {
  approveGovernanceProfile,
  createGovernanceProfileForPlug,
  createGovernanceProfileRevision,
  getActiveGovernanceProfile,
  getGovernanceProfile,
  enqueuePpuOutboxEvent,
  rejectGovernanceProfile,
  updateGovernanceProfile,
} from '../services/governance/governanceStore.js';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-policy-revision-'));
process.env.GOVERNANCE_STORE_PATH = path.join(tempRoot, 'governance-store.json');

const identity = (profile) => ({
  profileId: profile.profileId,
  plugCycleId: profile.plugCycleId,
  plugEventId: profile.plugEventId,
});

test('new profile versions merge conceptual defaults without replacing explicit policies or limits', () => {
  const base = buildGovernanceProfile('cpslai1', { id: 'cpslai1' }, {
    profileVersion: 4,
    policies: {
      recommendation: 'DENY',
      autonomousOperation: 'RESTRICTED',
      governableActions: [{ action: 'ADJUST_TRANSPORT_SPEED', autonomousLimit: 7, humanApprovalLimit: 12, marker: 'preserve' }],
    },
  }, { profileVersion: 5, status: 'PENDING_APPROVAL' });
  assert.equal(base.policies.recommendation, 'DENY');
  assert.equal(base.policies.autonomousOperation, 'RESTRICTED');
  assert.equal(base.policies.governableActions[0].autonomousLimit, 7);
  assert.equal(base.policies.governableActions[0].humanApprovalLimit, 12);
  assert.equal(base.policies.governableActions[0].marker, 'preserve');

  const legacy = buildGovernanceProfile('cpslai1', { id: 'cpslai1' }, {
    profileVersion: 4,
    policies: { governableActions: [{ action: 'ADJUST_TRANSPORT_SPEED', autonomousLimit: 7, humanApprovalLimit: 12 }] },
  }, { profileVersion: 5, status: 'PENDING_APPROVAL' });
  assert.equal(legacy.policies.recommendation, 'ALLOW');
  assert.equal(legacy.policies.telemetry, 'REQUIRED');
  assert.equal(legacy.policies.health, 'REQUIRED');
  assert.equal(legacy.policies.oee, 'REQUIRED');
  assert.equal(legacy.policies.maintenanceRequest, 'ALLOW');
  assert.ok(Array.isArray(legacy.policies.governableActions));
});

test('policy revision stays pending and non-effective until human approval; rejection preserves prior profile', async () => {
  const created = await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'fixture-plug-event' });
  const approved = await approveGovernanceProfile('cpslai1', 'fixture-reviewer', identity(created.profile));
  const previous = structuredClone(approved.profile);

  // Model an approved legacy profile that predates the conceptual policy.
  const stored = JSON.parse(fs.readFileSync(process.env.GOVERNANCE_STORE_PATH, 'utf8'));
  delete stored.profiles.cpslai1.policies.recommendation;
  stored.profileVersions.cpslai1 = stored.profileVersions.cpslai1.map((profile) => {
    if (profile.profileId === previous.profileId) {
      const revised = { ...profile, policies: { ...profile.policies } };
      delete revised.policies.recommendation;
      return revised;
    }
    return profile;
  });
  fs.writeFileSync(process.env.GOVERNANCE_STORE_PATH, JSON.stringify(stored));

  updatePlugSnapshot({ operationallyLinked: 0, assets: [{
    cps: { id: 'cpslai1', cpsId: 'cpslai1', lifecyclePhase: 'plug' },
    aas: { id: 'urn:test:cpslai1' },
    interfaces: { baseTopic: 'cpslai1' },
  }] });
  assert.doesNotThrow(() => assertPolicyRevisionPlugPhase('cpslai1', identity(previous)));
  enqueuePpuOutboxEvent(buildPlugRequestedPpuEvent({
    cpsId: 'cpslai1', plugEventId: previous.plugEventId,
    plugCycleId: previous.plugCycleId, occurredAt: '2026-12-22T00:00:00.000Z',
    previousState: 'registered', profile: previous, aasId: 'urn:test:cpslai1',
  }));
  enqueuePpuOutboxEvent(buildExecutionPpuEvent({
    cpsId: 'cpslai1', operation: 'PLAY', result: 'COMPLETED',
    transitionId: `play:cpslai1:${previous.plugCycleId}`,
    correlationId: previous.plugCycleId,
    previousState: 'plug', newState: 'play',
    occurredAt: '2026-12-22T00:00:01.000Z',
    evidence: {
      profileId: previous.profileId, plugCycleId: previous.plugCycleId,
      plugEventId: previous.plugEventId, transitionConfirmed: true,
    },
  }));
  updatePlugSnapshot({ operationallyLinked: 1, assets: [{
    cps: {
      id: 'cpslai1', cpsId: 'cpslai1', lifecyclePhase: 'play',
      playAuthorization: {
        ok: true, transitionConfirmed: true, cpsId: 'cpslai1',
        profileId: previous.profileId, plugCycleId: previous.plugCycleId, plugEventId: previous.plugEventId,
      },
    },
    aas: { id: 'urn:test:cpslai1' },
    interfaces: { baseTopic: 'cpslai1' },
  }] });
  assert.equal(getPlugState().assets[0].cps.lifecyclePhase, 'play');
  assert.throws(() => assertPolicyRevisionPlugPhase('cpslai1', identity(previous)), (error) =>
    error.status === 409 && error.details.code === 'GOVERNANCE_REVISION_REQUIRES_ACTIVE_PLUG_PHASE');
  updatePlugSnapshot({ assets: [{
    cps: { id: 'cpslai1', cpsId: 'cpslai1', lifecyclePhase: 'plug' },
    aas: { id: 'urn:test:cpslai1' },
    interfaces: { baseTopic: 'cpslai1' },
  }] });

  const revisionResult = createGovernanceProfileRevision('cpslai1', identity(previous));
  const revision = revisionResult.profile;
  const duplicateRequest = createGovernanceProfileRevision('cpslai1', identity(previous));
  assert.equal(duplicateRequest.profile.profileId, revision.profileId);
  assert.equal(duplicateRequest.idempotent, true);
  assert.equal(revision.status, 'PENDING_APPROVAL');
  assert.equal(revision.revisionType, 'POLICY_REVISION');
  assert.equal(revision.plugCycleId, previous.plugCycleId);
  assert.equal(revision.plugEventId, previous.plugEventId);
  assert.equal(getActiveGovernanceProfile('cpslai1').profileId, previous.profileId);
  assert.equal(getGovernanceProfile('cpslai1').pendingRevision.profileId, revision.profileId);

  const updated = updateGovernanceProfile('cpslai1', { recommendation: 'ALLOW' }, 'fixture-editor', identity(revision));
  assert.equal(updated.profile.policies.recommendation, 'ALLOW');
  assert.equal(updated.activeProfile.profileId, previous.profileId);
  assert.deepEqual(updated.activeProfile.policies.governableActions, previous.policies.governableActions);

  const rejectRevision = createGovernanceProfileRevision('cpslai1', identity(previous)).profile;
  const rejected = await rejectGovernanceProfile('cpslai1', 'fixture-reviewer', identity(rejectRevision));
  assert.equal(rejected.profile.status, 'DENIED');
  assert.equal(rejected.activeProfile.profileId, previous.profileId);
  assert.equal(getActiveGovernanceProfile('cpslai1').profileId, previous.profileId);

  const finalRevision = createGovernanceProfileRevision('cpslai1', identity(previous)).profile;
  updateGovernanceProfile('cpslai1', { recommendation: 'ALLOW' }, 'fixture-editor', identity(finalRevision));
  const activated = await approveGovernanceProfile('cpslai1', 'fixture-reviewer', identity(finalRevision));
  assert.equal(activated.profile.status, 'APPROVED');
  assert.equal(activated.profile.plugCycleId, previous.plugCycleId);
  assert.equal(getActiveGovernanceProfile('cpslai1').profileId, activated.profile.profileId);

  const result = evaluatePhysicalRecommendationGovernance({
    recommendation: {
      cpsId: 'CPSLAI1', timestamp: new Date().toISOString(), recommendationId: 'fixture-rec',
      recommendationState: 'NO_ACTION_REQUIRED', action: 'MAINTAIN_OPERATIONAL_CONDITIONS',
      communicationState: 'CURRENT', evidenceCount: 1, evidence: { references: ['fixture-evidence'] },
    },
    profile: activated.profile,
    ppuCycleState: 'ACTIVE',
  });
  assert.equal(result.governanceStatus, 'INFORMATIONAL_ONLY');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
  assert.equal(result.executionStatus, 'NOT_EXECUTED');
  assert.match(result.applicablePolicy, /recommendation \(ALLOW\)/);
});

test.after(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});
