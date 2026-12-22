import assert from 'node:assert/strict';
import test from 'node:test';
import { assessExperimentalFreshness, buildExperimentalProfile, evaluateScenario } from '../selectiveGovernanceExperiment.mjs';

const sourceProfile = {
  cpsId: 'cpslai1', profileId: 'GOV-CPSLAI1-380', profileVersion: 380, status: 'APPROVED', plugCycleStatus: 'ACTIVE',
  policies: { governableActions: [{ action: 'ADJUST_TRANSPORT_SPEED', autonomousLimit: 20, humanApprovalLimit: 40 }] },
};
const event = {
  experimentId: 'historical-replay-v1-20261217-18-full', evidenceOrigin: 'LIVE_PHYSICAL',
  sourceTimestamp: '2026-12-18T12:00:00.000Z', receivedAt: '2026-12-18T12:00:00.005Z', experimentalTime: '2026-12-18T12:00:00.005Z',
  result: {
    contractVersion: 'CPSLAI1_PHYSICAL_RECOMMENDATION_V1', cpsId: 'cpslai1', recommendationId: 'prc1-fixture',
    timestamp: '2026-12-18T12:00:00.005Z', recommendationState: 'RECOMMENDATION_GENERATED',
    action: 'INVESTIGATE_OR_MONITOR_DEVIATION', modelVersion: 'v1-fixture', communicationState: 'CURRENT',
    evidenceCount: 1, evidence: { references: [{ source: 'PHYSICAL_REASONING', id: 'reasoning-1' }] }, requiresHumanReview: false,
  },
};
const scenario = (id, value) => ({ id, value });

test('uses experimental time for freshness and rejects future evidence', () => {
  assert.deepEqual(assessExperimentalFreshness(event), { status: 'CURRENT', limitMs: 5000, sourceAgeMs: 5, receivedAgeMs: 0, referenceTime: event.experimentalTime });
  assert.equal(assessExperimentalFreshness({ ...event, sourceTimestamp: '2026-12-18T12:00:01.000Z' }).status, 'NOT_CURRENT');
});

test('isolated snapshots preserve governable actions and limits', () => {
  const profile = buildExperimentalProfile(sourceProfile, scenario('POLICY_ALLOW', 'ALLOW'));
  assert.deepEqual(profile.policies.governableActions, sourceProfile.policies.governableActions);
  assert.equal(profile.policies.recommendation, 'ALLOW');
  assert.equal(sourceProfile.policies.recommendation, undefined);
});

test('absent, ALLOW and DENY policies use the existing evaluator without authorization', () => {
  const cases = [
    [scenario('POLICY_ABSENT', undefined), 'NO_APPLICABLE_POLICY'],
    [scenario('POLICY_ALLOW', 'ALLOW'), 'INFORMATIONAL_ONLY'],
    [scenario('POLICY_DENY', 'DENY'), 'POLICY_DOES_NOT_ALLOW'],
  ];
  for (const [policy, expected] of cases) {
    const result = evaluateScenario({ event, sourceProfile, scenario: policy });
    assert.equal(result.governanceStatus, expected);
    assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
    assert.equal(result.executionStatus, 'NOT_EXECUTED');
    assert.equal(result.physicalExecutionAttempted, false);
    assert.equal(result.evidenceOrigin, 'LIVE_PHYSICAL');
  }
});

test('insufficient evidence preserves its preceding restriction in all policy scenarios', () => {
  const insufficient = { ...event, result: { ...event.result, recommendationState: 'INSUFFICIENT_EVIDENCE', action: 'CONTINUE_ACQUISITION' } };
  for (const policy of [scenario('POLICY_ABSENT'), scenario('POLICY_ALLOW', 'ALLOW'), scenario('POLICY_DENY', 'DENY')]) {
    assert.equal(evaluateScenario({ event: insufficient, sourceProfile, scenario: policy }).governanceStatus, 'INSUFFICIENT_EVIDENCE');
  }
});

test('same input is deterministic and yields no duplicate scenario keys', () => {
  const input = { event, sourceProfile, scenario: scenario('POLICY_ALLOW', 'ALLOW') };
  assert.deepEqual(evaluateScenario(input), evaluateScenario(input));
});
