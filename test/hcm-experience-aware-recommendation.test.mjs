import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildExperienceAwareRecommendation } from '../lib/hcm/experienceAwareRecommendation.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const originalRecommendation = {
  state: 'generated',
  category: 'investigate',
  text: 'Inspect the current performance loss.',
  recommendedAction: 'Review cycle-time evidence.',
  execution: 'not_authorized',
  evidence: ['current-window'],
};

const experience = (overrides = {}) => ({
  episodeId: 'episode-operational-1',
  knowledgeId: 'knowledge-operational-1',
  origin: {
    cpsId: 'cpslai1',
    source: 'level1',
    episodeStartedAt: '2026-10-19T10:00:00.000Z',
    knowledgeTimestamp: '2026-10-19T10:10:00.000Z',
  },
  historicalRecommendation: 'Inspect historical performance loss.',
  similarity: { status: 'evaluated', score: 82, matchedCriteria: ['same_cps', 'same_dominant_loss'] },
  evidenceQuality: { score: 88, warnings: [], available: ['valid_effectiveness'], missing: [] },
  effectiveness: {
    result: 'partially_effective',
    experienceLearned: 'A limited change was observed.',
    trustedForScoring: true,
    causalClaim: false,
    warnings: [],
  },
  ...overrides,
});

const build = (overrides = {}) => buildExperienceAwareRecommendation({
  cpsId: 'cpslai1',
  currentContext: { cpsId: 'cpslai1', operationalState: 'RUNNING', dominantLoss: 'performance', oee: 0.7 },
  originalRecommendation,
  experiences: [experience()],
  ...overrides,
});

test('awaits current cognitive context while reporting persisted historical availability', () => {
  const result = build({ currentContext: { cpsId: 'cpslai1' } });
  assert.equal(result.historicalContextAvailable, true);
  assert.equal(result.historicalInfluenceStatus, 'awaiting_current_context');
  assert.equal(result.experienceAwareExplanation, 'Awaiting current CPS cognitive context');
});

test('reports when no eligible historical experience exists', () => {
  const result = build({ experiences: [] });
  assert.equal(result.historicalContextAvailable, false);
  assert.equal(result.experienceAwareExplanation, 'No eligible historical experience available');
});

test('similar valid experience remains contextual and never modifies or executes recommendation', () => {
  const result = build();
  assert.equal(result.historicalInfluenceStatus, 'context_only_validated_evidence');
  assert.equal(result.outcomeEvidenceTrusted, true);
  assert.equal(result.recommendationModified, false);
  assert.equal(result.actionExecuted, false);
  assert.deepEqual(result.originalRecommendation, originalRecommendation);
  assert.notEqual(result.originalRecommendation, originalRecommendation);
});

test('similar experience with insufficient evidence cannot influence recommendation', () => {
  const result = build({ experiences: [experience({
    evidenceQuality: { score: 50, warnings: ['feedback_reference_missing'] },
    effectiveness: null,
  })] });
  assert.equal(result.historicalInfluenceStatus, 'context_only_insufficient_evidence');
  assert.equal(result.outcomeEvidenceTrusted, false);
});

test('effective classification with invalid metric scale is context only and not causal', () => {
  const result = build({ experiences: [experience({
    evidenceQuality: { score: 63, warnings: ['invalid_before_metric_scale', 'invalid_after_metric_scale'] },
    effectiveness: {
      result: 'effective',
      beforeMetrics: { oee: 80 },
      afterMetrics: { oee: 100 },
      trustedForScoring: false,
      causalClaim: false,
      warnings: ['invalid_before_metric_scale', 'invalid_after_metric_scale'],
    },
  })] });
  assert.equal(result.observedOutcome.recordedClassification, 'effective');
  assert.equal(result.observedOutcome.observedOutcomeSummary, null);
  assert.equal(result.observedOutcome.recordedNarrativeExcluded, false);
  assert.equal(result.observedOutcome.causalClaim, false);
  assert.equal(result.outcomeEvidenceTrusted, false);
  assert.match(result.limitations.join(' '), /untrusted metrics/i);
});

test('governance episode is rejected as operational experience', () => {
  const result = build({ experiences: [experience({ type: 'governance_event' })] });
  assert.equal(result.historicalContextAvailable, false);
  assert.deepEqual(result.matchedExperienceIds, []);
});

test('open or explicitly ineligible episode is rejected', () => {
  const result = build({ experiences: [
    experience({ status: 'open' }),
    experience({ episodeId: 'episode-2', eligibility: { eligible: false } }),
  ] });
  assert.equal(result.historicalContextAvailable, false);
});

test('low similarity remains available as history but is not a match', () => {
  const result = build({ experiences: [experience({ similarity: { status: 'evaluated', score: 30 } })] });
  assert.equal(result.historicalContextAvailable, true);
  assert.deepEqual(result.matchedExperienceIds, []);
  assert.equal(result.historicalInfluenceStatus, 'no_similar_historical_experience');
});

test('multiple experiences preserve deterministic retrieval order and provenance', () => {
  const second = experience({
    episodeId: 'episode-operational-2',
    knowledgeId: 'knowledge-operational-2',
    similarity: { status: 'evaluated', score: 65 },
  });
  const result = build({ experiences: [experience(), second] });
  assert.deepEqual(result.matchedExperienceIds, ['episode-operational-1', 'episode-operational-2']);
  assert.deepEqual(result.provenance.map((item) => item.knowledgeId), [
    'knowledge-operational-1',
    'knowledge-operational-2',
  ]);
  assert.equal(result.similarityScore, 82);
});

test('original Recommendation is deeply preserved and input is never mutated', () => {
  const before = structuredClone(originalRecommendation);
  const result = build();
  result.originalRecommendation.evidence.push('display-only-change');
  assert.deepEqual(originalRecommendation, before);
});

test('API and panel are read-only and expose explicit no-action semantics', () => {
  const route = fs.readFileSync(path.join(projectRoot, 'app', 'api', 'hcm', 'experience-aware-recommendation', 'route.js'), 'utf8');
  const panel = fs.readFileSync(path.join(projectRoot, 'components', 'ExperienceAwareRecommendationPanel.js'), 'utf8');
  const unifiedPanel = fs.readFileSync(path.join(projectRoot, 'components', 'DecisionSupportRecommendationsPanel.js'), 'utf8');
  const dashboard = fs.readFileSync(path.join(projectRoot, 'components', 'CPSDashboard.js'), 'utf8');
  assert.match(route, /export async function GET/);
  assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
  assert.doesNotMatch(`${route}\n${panel}`, /mqtt|ppu command|writeStore|registerEvent/i);
  assert.match(panel, /no action was executed/i);
  assert.match(unifiedPanel, /No action executed/);
  assert.match(dashboard, /<DecisionSupportRecommendationsPanel/);
});

test('provenance and explanations are stable across equivalent evaluations', () => {
  const first = build();
  const second = build();
  assert.deepEqual(first.provenance, second.provenance);
  assert.equal(first.experienceAwareExplanation, second.experienceAwareExplanation);
});
