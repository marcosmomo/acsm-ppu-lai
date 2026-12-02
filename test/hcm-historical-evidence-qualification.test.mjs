import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { retrieveLevel1Experiences } from '../lib/hcm/experienceRetrieval.mjs';
import {
  HISTORICAL_EVIDENCE_POLICY_VERSION,
  qualifyHistoricalEvidence,
} from '../lib/hcm/historicalEvidenceQualification.mjs';

const qualifiedFixture = () => {
  const episodeId = 'episode-qualified';
  const knowledgeId = 'knowledge-qualified';
  const decisionId = 'decision-qualified';
  const feedbackEventId = 'feedback-qualified';
  return {
    experience: {
      episodeId,
      knowledgeId,
      origin: {
        cpsId: 'cpslai1',
        source: 'level1',
        episodeStartedAt: '2026-10-20T10:00:00.000Z',
        knowledgeTimestamp: '2026-10-20T10:05:00.000Z',
      },
      historicalContext: { operationalState: 'RUNNING', dominantLoss: 'performance', oee: 0.7 },
      historicalRecommendation: 'Inspect performance evidence.',
      similarity: { status: 'evaluated', score: 10 },
      evidenceQuality: { score: 1 },
    },
    episode: { episodeId, status: 'closed', startedAt: '2026-10-20T10:00:00.000Z', trigger: 'operational_degradation' },
    knowledgeItem: { knowledgeId, episodeId, cpsId: 'cpslai1', source: 'level1', timestamp: '2026-10-20T10:05:00.000Z' },
    currentContext: { cpsId: 'cpslai1', operationalState: 'RUNNING', dominantLoss: 'performance', oee: 0.69 },
    decisionEvidence: {
      decisionId,
      episodeId,
      decisionType: 'human',
      identitySource: 'SERVER_SESSION',
      authenticationId: 'auth-1',
      decidedBy: 'operator-1',
      decidedAt: '2026-10-20T10:10:00.000Z',
      action: 'INSPECT_PERFORMANCE',
      rationale: 'Review the measured performance loss.',
    },
    executionEvidence: {
      executionId: 'execution-1',
      episodeId,
      decisionId,
      timestamp: '2026-10-20T10:15:00.000Z',
      status: 'confirmed',
      source: 'independent_execution_log',
      action: 'INSPECT_PERFORMANCE',
    },
    feedbackEvidence: {
      eventId: feedbackEventId,
      episodeId,
      timestamp: '2026-10-20T10:25:00.000Z',
      source: 'operator_feedback',
    },
    effectivenessEvidence: {
      effectivenessId: 'effectiveness-1',
      episodeId,
      timestamp: '2026-10-20T10:40:00.000Z',
      result: 'stable',
      beforeMetrics: { availability: 0.9, performance: 0.78, quality: 0.98, oee: 0.688 },
      afterMetrics: { availability: 0.9, performance: 0.8, quality: 0.98, oee: 0.706 },
      feedbackEventId,
      trustedForScoring: true,
      warnings: [],
    },
    metricProvenance: {
      before: { unit: 'fraction', source: 'cpslai1/oee', calculationVersion: 'oee-v1' },
      after: { unit: 'fraction', source: 'cpslai1/oee', calculationVersion: 'oee-v1' },
    },
    evaluationWindows: {
      before: { from: '2026-10-20T10:00:00.000Z', to: '2026-10-20T10:14:00.000Z', sampleCount: 7, complete: true },
      after: { from: '2026-10-20T10:16:00.000Z', to: '2026-10-20T10:30:00.000Z', sampleCount: 7, complete: true },
    },
    confounderAssessment: { status: 'assessed', concurrentInterventions: [], factors: [] },
  };
};

const qualify = (mutate = () => {}) => {
  const fixture = qualifiedFixture();
  mutate(fixture);
  return qualifyHistoricalEvidence(fixture);
};

test('fully qualified fixture is EVIDENCE_SUPPORTED without using Phase A/B.1 numeric scores', () => {
  const result = qualify();
  assert.equal(result.eligibilityClassification, 'EVIDENCE_SUPPORTED');
  assert.equal(result.evidenceQuality.numericScore, null);
  assert.equal(result.failedConditions.length, 0);
  assert.equal(result.unverifiableConditions.length, 0);
  assert.equal(result.evaluationPolicyVersion, HISTORICAL_EVIDENCE_POLICY_VERSION);
  assert.equal(result.proposedRecommendationAdjustment, 'NONE');
  assert.equal(result.recommendationModified, false);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.actionExecuted, false);
  assert.equal(result.humanReviewStatus, 'NOT_EVALUATED');
});

test('invalid historical metric scale remains CONTEXT_ONLY', () => {
  const result = qualify((fixture) => { fixture.effectivenessEvidence.beforeMetrics.oee = 80; });
  assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
  assert.ok(result.reasonCodes.includes('METRIC_SCALE_INVALID'));
});

test('human decision, feedback and effective label never imply execution', () => {
  const result = qualify((fixture) => { fixture.executionEvidence = null; fixture.effectivenessEvidence.result = 'effective'; });
  assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
  assert.ok(result.reasonCodes.includes('EXECUTION_EVIDENCE_MISSING'));
  assert.equal(result.actionExecuted, false);
});

test('independent execution fixture satisfies execution predicate but does not report action executed by B.2a', () => {
  const result = qualify();
  assert.ok(result.satisfiedConditions.includes('independent_execution_evidence'));
  assert.ok(result.reasonCodes.includes('EXECUTION_INDEPENDENTLY_CONFIRMED'));
  assert.equal(result.actionExecuted, false);
});

test('valid and invalid before/after windows are distinguished', () => {
  assert.ok(qualify().reasonCodes.includes('EVALUATION_WINDOWS_COMPARABLE'));
  const invalid = qualify((fixture) => { fixture.evaluationWindows.after.from = '2026-10-20T10:12:00.000Z'; });
  assert.ok(invalid.reasonCodes.includes('EVALUATION_WINDOWS_INVALID'));
});

for (const [field, code, replacement] of [
  ['unit', 'METRIC_UNIT_MISMATCH', 'percent'],
  ['source', 'METRIC_SOURCE_MISMATCH', 'external/oee'],
  ['calculationVersion', 'METRIC_CALCULATION_VERSION_MISMATCH', 'oee-v2'],
]) {
  test(`metric ${field} divergence is explicit`, () => {
    const result = qualify((fixture) => { fixture.metricProvenance.after[field] = replacement; });
    assert.ok(result.reasonCodes.includes(code));
    assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
  });
}

test('knowledge timestamp before episode start fails temporal integrity', () => {
  const result = qualify((fixture) => { fixture.knowledgeItem.timestamp = '2026-10-20T09:59:00.000Z'; });
  assert.ok(result.reasonCodes.includes('KNOWLEDGE_PRECEDES_EPISODE'));
});

test('feedback without verifiable effectiveness linkage is rejected', () => {
  const result = qualify((fixture) => { fixture.effectivenessEvidence.feedbackEventId = 'different-feedback'; });
  assert.ok(result.reasonCodes.includes('FEEDBACK_LINK_INVALID'));
});

test('non-authenticated historical human identity is insufficient', () => {
  const result = qualify((fixture) => {
    fixture.decisionEvidence.identitySource = 'EXPLICIT_OPERATOR';
    fixture.decisionEvidence.authenticationId = null;
  });
  assert.ok(result.reasonCodes.includes('HUMAN_DECISION_UNAUTHENTICATED'));
  assert.notEqual(result.eligibilityClassification, 'HUMAN_REVIEWED');
});

test('missing confounder assessment remains unverifiable', () => {
  const result = qualify((fixture) => { fixture.confounderAssessment = null; });
  assert.ok(result.reasonCodes.includes('CONFOUNDER_ASSESSMENT_MISSING'));
  assert.ok(result.unverifiableConditions.includes('confounder_assessment'));
});

test('missing current context prevents semantic qualification', () => {
  const result = qualify((fixture) => { fixture.currentContext = null; });
  assert.ok(result.reasonCodes.includes('CURRENT_CONTEXT_MISSING'));
  assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
});

test('governance episode is defensively excluded even though Phase A normally filters it', () => {
  const result = qualify((fixture) => { fixture.episode.trigger = 'governance'; });
  assert.ok(result.reasonCodes.includes('GOVERNANCE_EPISODE_EXCLUDED'));
  assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
});

test('current persisted operational episode remains CONTEXT_ONLY', () => {
  const store = JSON.parse(fs.readFileSync('data/hcm-store.json', 'utf8'));
  const currentContext = { cpsId: 'cpslai1', operationalState: 'RUNNING', dominantLoss: 'performance', oee: 0.7 };
  const experiences = retrieveLevel1Experiences({ ...store, currentContext, before: new Date().toISOString(), limit: 10 });
  const experience = experiences.find((item) => item.episodeId === 'hcm_episode_1792507145775_pq610253');
  assert.ok(experience);
  const episode = store.episodes.find((item) => item.episodeId === experience.episodeId);
  const knowledgeItem = store.knowledgeItems.find((item) => item.knowledgeId === experience.knowledgeId);
  const decisionEvidence = store.decisions.find((item) => item.episodeId === experience.episodeId);
  const feedbackEvidence = store.events.find((item) => item.episodeId === experience.episodeId && item.eventType === 'feedback');
  const effectivenessEvidence = store.effectiveness.find((item) => item.episodeId === experience.episodeId);
  const result = qualifyHistoricalEvidence({
    experience,
    episode,
    knowledgeItem,
    currentContext,
    decisionEvidence,
    feedbackEvidence,
    effectivenessEvidence,
  });
  assert.equal(result.eligibilityClassification, 'CONTEXT_ONLY');
  assert.ok(result.reasonCodes.includes('KNOWLEDGE_PRECEDES_EPISODE'));
  assert.ok(result.reasonCodes.includes('HISTORICAL_CONTEXT_MISSING'));
  assert.ok(result.reasonCodes.includes('METRIC_SCALE_INVALID'));
  assert.ok(result.reasonCodes.includes('HUMAN_DECISION_UNAUTHENTICATED'));
  assert.ok(result.reasonCodes.includes('EXECUTION_EVIDENCE_MISSING'));
  assert.ok(result.reasonCodes.includes('CONFOUNDER_ASSESSMENT_MISSING'));
});
