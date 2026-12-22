import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluatePhysicalRecommendationGovernance } from '../lib/governance/physicalRecommendationGovernance.mjs';

const profile = (recommendation = 'ALLOW') => ({
  cpsId: 'cpslai1', profileId: 'GOV-CPSLAI1-001', status: 'APPROVED', plugCycleStatus: 'ACTIVE',
  policies: { recommendation },
});
const recommendation = (overrides = {}) => ({
  contractVersion: 'CPSLAI1_PHYSICAL_RECOMMENDATION_V1', cpsId: 'cpslai1',
  recommendationId: 'prc1-fixture', timestamp: '2026-12-18T12:00:00.000Z',
  recommendationState: 'NO_ACTION_REQUIRED', action: 'MAINTAIN_OPERATIONAL_CONDITIONS',
  communicationState: 'CURRENT', requiresHumanReview: false, evidenceCount: 3,
  evidence: { references: [{ source: 'PHYSICAL_REASONING', id: 'reasoning-1' }] },
  ...overrides,
});

test('normal recommendation is permitted as informational guidance only', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation(), profile: profile() });
  assert.equal(result.governanceStatus, 'INFORMATIONAL_ONLY');
  assert.equal(result.governanceDecision, 'Allow informational guidance only');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
  assert.equal(result.executionStatus, 'NOT_EXECUTED');
});

test('insufficient evidence does not become authorization', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ recommendationState: 'INSUFFICIENT_EVIDENCE', action: 'CONTINUE_ACQUISITION' }), profile: profile() });
  assert.equal(result.governanceStatus, 'INSUFFICIENT_EVIDENCE');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
  const untraceable = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ evidenceCount: 0, evidence: { references: [] } }), profile: profile() });
  assert.equal(untraceable.governanceStatus, 'INSUFFICIENT_EVIDENCE');
});

test('inactivity remains distinct from insufficient evidence and action', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ recommendationState: 'INACTIVE', action: 'NONE' }), profile: profile() });
  assert.equal(result.governanceStatus, 'INACTIVE');
  assert.equal(result.governanceDecision, 'No action required');
  assert.equal(result.executionStatus, 'NOT_EXECUTED');
});

test('communication loss blocks governance assessment without an action', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ recommendationState: 'COMMUNICATION_LOST', communicationState: 'COMMUNICATION_LOST', action: 'VERIFY_CONNECTIVITY' }), profile: profile() });
  assert.equal(result.governanceStatus, 'COMMUNICATION_LOST');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
});

test('qualified deviation maps only to informational guidance, never a setpoint action', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ recommendationState: 'RECOMMENDATION_GENERATED', action: 'INVESTIGATE_OR_MONITOR_DEVIATION' }), profile: profile() });
  assert.equal(result.governanceStatus, 'INFORMATIONAL_ONLY');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
  assert.doesNotMatch(JSON.stringify(result), /ADJUST_TRANSPORT_SPEED/);
});

test('persistent deviation requires human review and does not create a governed action', () => {
  const result = evaluatePhysicalRecommendationGovernance({ recommendation: recommendation({ recommendationState: 'HUMAN_REVIEW_REQUIRED', action: 'REQUEST_HUMAN_EVALUATION', requiresHumanReview: true }), profile: profile() });
  assert.equal(result.governanceStatus, 'HUMAN_REVIEW_REQUIRED');
  assert.equal(result.humanReviewRequirement, 'Required before any operational decision');
  assert.equal(result.actionAuthorization, 'NOT_AUTHORIZED');
});

test('missing policy and non-allow policy do not authorize intervention', () => {
  const requested = recommendation({ recommendationState: 'RECOMMENDATION_GENERATED', action: 'INVESTIGATE_OR_MONITOR_DEVIATION' });
  assert.equal(evaluatePhysicalRecommendationGovernance({ recommendation: requested, profile: profile(null) }).governanceStatus, 'NO_APPLICABLE_POLICY');
  assert.equal(evaluatePhysicalRecommendationGovernance({ recommendation: requested, profile: profile('REQUIRED') }).governanceStatus, 'POLICY_DOES_NOT_ALLOW');
});

test('unknown action semantics and inactive Plug cycle are denied by default', () => {
  const unknown = recommendation({ recommendationState: 'RECOMMENDATION_GENERATED', action: 'ADJUST_TRANSPORT_SPEED' });
  assert.equal(evaluatePhysicalRecommendationGovernance({ recommendation: unknown, profile: profile() }).governanceStatus, 'NO_SEMANTIC_POLICY_MATCH');
  assert.equal(evaluatePhysicalRecommendationGovernance({ recommendation: recommendation(), profile: { ...profile(), plugCycleStatus: 'CLOSED' } }).governanceStatus, 'PPU_CYCLE_NOT_ACTIVE');
});

test('retained/repeated input is deterministic and has no write or execution path', async () => {
  const input = { recommendation: recommendation(), profile: profile() };
  assert.deepEqual(evaluatePhysicalRecommendationGovernance(input), evaluatePhysicalRecommendationGovernance(input));
  const source = await readFile(new URL('../lib/governance/physicalRecommendationGovernance.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|mqtt|writeSingleNode|executeGovernedAction|createPendingAction/i);
  assert.match(source, /actionAuthorization: 'NOT_AUTHORIZED'/);
  assert.match(source, /executionStatus: 'NOT_EXECUTED'/);
});

test('Analytics panel renders the read-only Selective Governance assessment', async () => {
  const source = await readFile(new URL('../components/CpsLai1PhysicalAnalytics.js', import.meta.url), 'utf8');
  assert.match(source, /Selective Governance/);
  assert.match(source, /evaluatePhysicalRecommendationGovernance/);
  assert.match(source, /Governance Status/);
  assert.match(source, /Applicable Policy/);
  assert.match(source, /Governance Decision/);
  assert.match(source, /Decision Timestamp/);
  assert.match(source, /Execution:/);
});
