import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getCpsLai1HumanReviewScenarios } from '../services/governance/cpsLai1HumanReviewExperiment.mjs';
import { createExperimentalHumanReviewRepository } from '../services/governance/experimentalHumanReviewStore.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-human-review-v1-'));
const storePath = path.join(root, 'human-reviews.json');
const now = () => '2026-12-20T15:00:00.000Z';

test('historical scenario preserves physical provenance and allows voluntary review', async () => {
  const scenarios = await getCpsLai1HumanReviewScenarios();
  const historical = scenarios.find((item) => item.executionMode === 'HISTORICAL_REPLAY');
  assert.equal(historical.recommendation.recommendationId, 'prc1-e7aa5bf90b1f936c');
  assert.equal(historical.recommendation.action, 'INVESTIGATE_OR_MONITOR_DEVIATION');
  assert.equal(historical.recommendation.modelVersion, 'v1-6b4e2d2526d5');
  assert.equal(historical.recommendation.requiresHumanReview, false);
  assert.equal(historical.governance.governanceStatus, 'INFORMATIONAL_ONLY');
  assert.ok(historical.recommendation.evidence.references.length > 0);
});

test('existing Physical Recommendation rule requests review after three distinct fixture deviations', async () => {
  const synthetic = (await getCpsLai1HumanReviewScenarios()).find((item) => item.executionMode === 'SYNTHETIC_TEST');
  assert.equal(synthetic.fixtureIdentity, 'SYNTHETIC_TEST_THREE_QUALIFIED_CONSECUTIVE_DEVIATIONS_V1');
  assert.equal(synthetic.qualifyingEvaluations.length, 3);
  assert.equal(new Set(synthetic.qualifyingEvaluations.map((item) => item.reasoningId)).size, 3);
  assert.equal(synthetic.recommendation.recommendationState, 'HUMAN_REVIEW_REQUIRED');
  assert.equal(synthetic.recommendation.action, 'REQUEST_HUMAN_EVALUATION');
  assert.equal(synthetic.governance.governanceStatus, 'HUMAN_REVIEW_REQUIRED');
});

test('accept, reject and additional-evidence decisions remain informational and isolated by execution mode', async () => {
  const scenarios = await getCpsLai1HumanReviewScenarios();
  const historical = scenarios.find((item) => item.executionMode === 'HISTORICAL_REPLAY');
  const synthetic = scenarios.find((item) => item.executionMode === 'SYNTHETIC_TEST');
  const repository = createExperimentalHumanReviewRepository({ storePath, now });
  const inputs = [
    [historical, 'ACCEPT_INFORMATIONAL_GUIDANCE', 'fixture-accept-reviewer'],
    [historical, 'REJECT_INFORMATIONAL_GUIDANCE', 'fixture-reject-reviewer'],
    [synthetic, 'REQUEST_ADDITIONAL_EVIDENCE', 'fixture-evidence-reviewer'],
  ];
  for (const [scenario, humanDecision, reviewerId] of inputs) {
    const result = await repository.register({ scenario, input: { recommendationId: scenario.recommendation.recommendationId, reviewerId, humanDecision, rationale: `Fixture rationale for ${humanDecision}`, additionalKnowledge: 'Fixture specialist knowledge only.' } });
    assert.equal(result.review.actionAuthorization, 'NOT_AUTHORIZED');
    assert.equal(result.review.executionStatus, 'NOT_EXECUTED');
    assert.equal(result.review.physicalExecutionAttempted, false);
    assert.equal(result.review.hcmCompatibility.automaticHcmPersistence, false);
  }
  assert.equal(repository.list({ executionMode: 'HISTORICAL_REPLAY' }).length, 2);
  assert.equal(repository.list({ executionMode: 'SYNTHETIC_TEST' }).length, 1);
});

test('exact repeated contribution is idempotent and persisted reviews recover from a new repository', async () => {
  const historical = (await getCpsLai1HumanReviewScenarios()).find((item) => item.executionMode === 'HISTORICAL_REPLAY');
  const repository = createExperimentalHumanReviewRepository({ storePath, now });
  const input = { recommendationId: historical.recommendation.recommendationId, reviewerId: 'fixture-idempotent-reviewer', humanDecision: 'ACCEPT_INFORMATIONAL_GUIDANCE', rationale: 'Fixture repeatable rationale.', additionalKnowledge: '' };
  const first = await repository.register({ scenario: historical, input });
  const second = await repository.register({ scenario: historical, input });
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(second.idempotent, true);
  assert.equal(first.review.humanReviewId, second.review.humanReviewId);
  const recovered = createExperimentalHumanReviewRepository({ storePath, now }).list({ recommendationId: historical.recommendation.recommendationId });
  assert.ok(recovered.some((review) => review.humanReviewId === first.review.humanReviewId));
});

test('traceability record distinguishes review from profile approval and operational authorization', async () => {
  const synthetic = (await getCpsLai1HumanReviewScenarios()).find((item) => item.executionMode === 'SYNTHETIC_TEST');
  const repository = createExperimentalHumanReviewRepository({ storePath, now });
  const { review } = await repository.register({ scenario: synthetic, input: { recommendationId: synthetic.recommendation.recommendationId, reviewerId: 'fixture-trace-reviewer', humanDecision: 'REJECT_INFORMATIONAL_GUIDANCE', rationale: 'Fixture traceability rationale.', additionalKnowledge: 'No physical effectiveness is claimed.' } });
  for (const key of ['humanReviewId', 'cpsId', 'recommendationId', 'learningModelVersion', 'evidence', 'cognitiveReferences', 'governanceProfile', 'governanceDecision', 'executionMode', 'humanReviewRequirement', 'reviewerId', 'humanDecision', 'rationale', 'evidenceTimestamp', 'reviewedAt', 'actionAuthorization', 'executionStatus']) assert.notEqual(review[key], undefined, key);
  assert.equal(review.contributionType, 'human');
  assert.equal(review.reviewStatus, 'COMPLETED');
});

test('interface reuses Physical Recommendation and Selective Governance with compact English Human Review fields', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'components', 'CpsLai1PhysicalAnalytics.js'), 'utf8');
  for (const label of ['PhysicalRecommendationPanel', 'Selective Governance', 'Human Review', 'Review Status', 'Human Decision', 'Reviewer', 'Rationale', 'Additional Knowledge', 'Review Timestamp']) assert.match(source, new RegExp(label));
  assert.match(source, /scenario\.executionMode/);
  assert.doesNotMatch(source, /executeGovernedAction|writeSingleNode|mqtt\.publish/i);
  const page = fs.readFileSync(path.join(process.cwd(), 'app', 'experiments', 'human-review', 'page.js'), 'utf8');
  assert.match(page, /HumanReviewExperiment/);
  assert.match(page, /No operational action is authorized or executed/);
});

test.after(() => fs.rmSync(root, { recursive: true, force: true }));
