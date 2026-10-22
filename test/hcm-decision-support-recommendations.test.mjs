import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildDecisionSupportRecommendations,
  decisionRecommendationText,
} from '../lib/hcm/decisionSupportRecommendations.mjs';

const experience = (text = 'Inspect the conveyor alignment.') => ({
  episodeId: 'episode-1',
  knowledgeId: 'knowledge-1',
  historicalRecommendation: text,
  similarity: { status: 'evaluated', score: 90 },
  evidenceQuality: { score: 100 },
  origin: { source: 'level1' },
});
const qualification = (classification = 'CONTEXT_ONLY') => ({
  episodeId: 'episode-1',
  knowledgeId: 'knowledge-1',
  eligibilityClassification: classification,
  evidenceQuality: { status: classification === 'EVIDENCE_SUPPORTED' ? 'qualified' : 'insufficient' },
  reasonCodes: classification === 'EVIDENCE_SUPPORTED' ? ['METRICS_COMPARABLE'] : ['METRIC_SCALE_INVALID'],
  uncertainties: [],
  provenance: { episodeId: 'episode-1', knowledgeId: 'knowledge-1' },
  justification: 'Qualification policy result.',
});
const build = (overrides = {}) => buildDecisionSupportRecommendations({
  cpsId: 'cpslai1',
  originalRecommendation: { text: 'Continue controlled operation.', priority: 'medium' },
  originalTimestamp: '2026-10-20T10:00:00.000Z',
  currentContextAvailable: true,
  experiences: [experience()],
  qualifications: [qualification()],
  ...overrides,
});

test('preserves the complete original Recommendation without mutation', () => {
  const original = { text: 'Primary A', priority: 'high', recommendedAction: { type: 'inspect' } };
  const result = build({ originalRecommendation: original });
  assert.deepEqual(result.primaryRecommendation.recommendation, original);
  assert.notEqual(result.primaryRecommendation.recommendation, original);
  assert.equal(result.primaryRecommendation.text, 'Primary A');
});

test('represents an absent original Recommendation without promoting history', () => {
  const result = build({ originalRecommendation: null });
  assert.equal(result.primaryRecommendation.text, null);
  assert.equal(result.alternatives.length, 0);
});

test('identical historical and original texts retain evidence provenance without duplication', () => {
  const result = build({
    originalRecommendation: 'Same text',
    experiences: [experience('Same text')],
    qualifications: [qualification('EVIDENCE_SUPPORTED')],
  });
  assert.equal(result.alternatives.length, 0);
  assert.equal(result.historicalEvidence[0].historicalRecommendation, 'Same text');
  assert.equal(result.historicalEvidence[0].provenance.episodeId, 'episode-1');
});

test('CONTEXT_ONLY history is never an operational alternative', () => {
  const result = build();
  assert.equal(result.alternatives.length, 0);
  assert.equal(result.historicalEvidence[0].eligibilityClassification, 'CONTEXT_ONLY');
  assert.ok(result.historicalEvidence[0].reasonCodes.includes('METRIC_SCALE_INVALID'));
});

test('EVIDENCE_SUPPORTED fixture may provide a distinct historical alternative with provenance', () => {
  const result = build({ qualifications: [qualification('EVIDENCE_SUPPORTED')] });
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].provenance.source, 'hcm_level1');
  assert.equal(result.alternatives[0].provenance.episodeId, 'episode-1');
});

test('returns no-alternatives status when no explicit supported candidate exists', () => {
  const result = build({ experiences: [], qualifications: [], cognitiveAlternatives: [] });
  assert.equal(result.alternativesStatus, 'NO_ADDITIONAL_EVIDENCE_SUPPORTED_ALTERNATIVES');
});

test('limits explicit cognitive alternatives to two and preserves per-item provenance', () => {
  const result = build({
    experiences: [], qualifications: [],
    cognitiveAlternatives: ['Alternative A', 'Alternative B', 'Alternative C'],
  });
  assert.deepEqual(result.alternatives.map((item) => item.text), ['Alternative A', 'Alternative B']);
  assert.ok(result.alternatives.every((item) => item.provenance.source === 'cognitive_layer'));
});

test('missing or stale/unavailable current context blocks every alternative but preserves history', () => {
  const result = build({
    currentContextAvailable: false,
    cognitiveAlternatives: ['Do not expose this as current.'],
    qualifications: [qualification('EVIDENCE_SUPPORTED')],
  });
  assert.equal(result.alternatives.length, 0);
  assert.equal(result.historicalEvidence.length, 1);
});

test('governance contract never authorizes or executes action', () => {
  const result = build({ qualifications: [qualification('EVIDENCE_SUPPORTED')] });
  assert.deepEqual(result.governance, {
    decisionSupportOnly: true,
    humanEvaluationRequired: true,
    actionExecuted: false,
    ppuAuthorizationGranted: false,
  });
});

test('recommendation text accepts object, JSON string and plain text without changing source', () => {
  assert.equal(decisionRecommendationText({ text: 'Object' }), 'Object');
  assert.equal(decisionRecommendationText('{"text":"JSON"}'), 'JSON');
  assert.equal(decisionRecommendationText('Plain'), 'Plain');
});

test('integration is one read-only endpoint and one unified Analytics panel', () => {
  const route = fs.readFileSync('app/api/hcm/decision-support/route.js', 'utf8');
  const panel = fs.readFileSync('components/DecisionSupportRecommendationsPanel.js', 'utf8');
  const dashboard = fs.readFileSync('components/CPSDashboard.js', 'utf8');
  assert.match(route, /retrieveLevel1Experiences/);
  assert.match(route, /buildExperienceAwareRecommendation/);
  assert.match(route, /qualifyHistoricalEvidence/);
  assert.doesNotMatch(route, /register|writeStore|POST|PUT|PATCH|DELETE/);
  assert.equal((panel.match(/fetch\(/g) || []).length, 1);
  assert.match(dashboard, /DecisionSupportRecommendationsPanel/);
  assert.doesNotMatch(dashboard, /<HCMExperienceRetrievalPanel|<ExperienceAwareRecommendationPanel/);
});
