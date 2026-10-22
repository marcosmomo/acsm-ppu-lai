import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildCognitiveTemporalPatch,
  shouldAcceptCognitiveSnapshot,
} from '../lib/analytics/cognitiveTemporalState.mjs';
import { buildDecisionSupportRecommendations } from '../lib/hcm/decisionSupportRecommendations.mjs';

const t1 = '2026-10-20T12:00:01.000Z';
const t2 = '2026-10-20T12:00:02.000Z';
const t3 = '2026-10-20T12:00:03.000Z';

test('A: later OEE timestamp does not block a new cognitive stream envelope', () => {
  const analytics = { lastUpdate: t3, cognitiveLastUpdate: t1 };
  assert.equal(shouldAcceptCognitiveSnapshot({
    incomingTimestamp: t2,
    lastCognitiveTimestamp: analytics.cognitiveLastUpdate,
  }), true);
});

test('B: duplicate Learning timestamp is rejected', () => {
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: t2, lastCognitiveTimestamp: t2 }), false);
});

test('C: Learning older than the last accepted Learning is rejected', () => {
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: t1, lastCognitiveTimestamp: t2 }), false);
});

test('D: newer Learning updates Recommendation and its timestamps', () => {
  const previous = { recommendation: { text: 'Old' }, cognitiveLastUpdate: t1, recommendationLastUpdate: t1 };
  const patch = buildCognitiveTemporalPatch({
    existing: previous,
    incoming: { recommendation: { text: 'New' }, lastUpdate: t2 },
    incomingTimestamp: t2,
  });
  assert.equal(patch.recommendation.text, 'New');
  assert.equal(patch.cognitiveLastUpdate, t2);
  assert.equal(patch.recommendationLastUpdate, t2);
});

test('E: a later operational update cannot erase the accepted Recommendation', () => {
  const cognitive = buildCognitiveTemporalPatch({
    existing: {}, incoming: { recommendation: { text: 'Current' }, lastUpdate: t1 }, incomingTimestamp: t1,
  });
  const afterOee = { ...cognitive, oee: { oee: 0.7 }, lastUpdate: t3 };
  assert.equal(afterOee.recommendation.text, 'Current');
  assert.equal(afterOee.cognitiveLastUpdate, t1);
  assert.equal(afterOee.lastUpdate, t3);
});

test('F: partial cognitive update preserves Recommendation and recommendation timestamp', () => {
  const previous = { recommendation: { text: 'Preserved' }, cognitiveLastUpdate: t1, recommendationLastUpdate: t1 };
  const patch = buildCognitiveTemporalPatch({
    existing: previous,
    incoming: { learning: { state: 'updated' }, recommendation: null, lastUpdate: t2 },
    incomingTimestamp: t2,
  });
  assert.equal(patch.recommendation.text, 'Preserved');
  assert.equal(patch.cognitiveLastUpdate, t2);
  assert.equal(patch.recommendationLastUpdate, t1);
});

test('G: temporal controls remain independent for two CPS identifiers', () => {
  const state = { cpslai1: { cognitiveLastUpdate: t2 }, cpslai2: { cognitiveLastUpdate: t1 } };
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: t2, lastCognitiveTimestamp: state.cpslai1.cognitiveLastUpdate }), false);
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: t2, lastCognitiveTimestamp: state.cpslai2.cognitiveLastUpdate }), true);
});

test('H: cognition without any valid Recommendation remains unavailable in Decision Support', () => {
  const result = buildDecisionSupportRecommendations({ cpsId: 'cpslai1', originalRecommendation: null, currentContextAvailable: true });
  assert.equal(result.primaryRecommendation.text, null);
});

test('I: Historical Recommendation remains independent from Primary Recommendation', () => {
  const result = buildDecisionSupportRecommendations({
    cpsId: 'cpslai1', originalRecommendation: null, currentContextAvailable: true,
    experiences: [{ episodeId: 'ep', knowledgeId: 'k', historicalRecommendation: 'Historical', origin: { source: 'level1' } }],
    qualifications: [{ episodeId: 'ep', eligibilityClassification: 'CONTEXT_ONLY' }],
  });
  assert.equal(result.primaryRecommendation.text, null);
  assert.equal(result.historicalEvidence[0].historicalRecommendation, 'Historical');
  assert.equal(result.alternatives.length, 0);
});

test('J: Decision Support presents the accepted current Recommendation', () => {
  const patch = buildCognitiveTemporalPatch({
    existing: {}, incoming: { recommendation: { text: 'Current cognitive advice' } }, incomingTimestamp: t2,
  });
  const result = buildDecisionSupportRecommendations({
    cpsId: 'cpslai1', originalRecommendation: patch.recommendation, originalTimestamp: patch.recommendationLastUpdate,
  });
  assert.equal(result.primaryRecommendation.text, 'Current cognitive advice');
  assert.equal(result.primaryRecommendation.provenance.timestamp, t2);
});

test('CPSContext uses the cognitive marker while preserving general lastUpdate behavior', () => {
  const context = fs.readFileSync('context/CPSContext.js', 'utf8');
  const panel = fs.readFileSync('components/DecisionSupportRecommendationsPanel.js', 'utf8');
  assert.match(context, /lastCognitiveTimestamp: existingAnalytics\?\.cognitiveLastUpdate/);
  assert.match(context, /lastUpdate: normalized\?\.lastUpdate \|\| new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(context, /currentLearningTimestamp = .*\.lastUpdate/);
  assert.match(panel, /analytics\?\.recommendationLastUpdate/);
  assert.doesNotMatch(panel, /historicalRecommendation.*originalRecommendation/);
});
