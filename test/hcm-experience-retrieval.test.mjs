import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateExperienceSimilarity,
  hasCurrentExperienceContext,
  retrieveLevel1Experiences,
} from '../lib/hcm/experienceRetrieval.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const knowledge = (episodeId, timestamp = '2026-10-20T10:00:00.000Z') => ({
  knowledgeId: `knowledge-${episodeId}`,
  episodeId,
  cpsId: 'cpslai1',
  source: 'level1',
  timestamp,
  originalKnowledge: {
    knowledge: { oee: 0.68 },
    learning: { trend: 'stable', learningPattern: 'stable_operation' },
    reasoning: {
      physicalOperationalState: 'RUNNING',
      dominantLoss: 'performance',
      recommendation: 'Inspect performance loss.',
      evidence: { window: { from: 'a', to: 'b' } },
    },
  },
});

const episode = (episodeId, overrides = {}) => ({
  episodeId,
  targetCps: 'cpslai1',
  status: 'closed',
  trigger: 'performance_degradation',
  startedAt: '2026-10-20T09:00:00.000Z',
  contextSnapshot: {},
  ...overrides,
});

test('similarity is deterministic and explains unavailable fields', () => {
  const result = evaluateExperienceSimilarity(
    { cpsId: 'cpslai1', dominantLoss: 'performance', oee: 0.7 },
    { dominantLoss: 'performance', oee: 0.68 }
  );
  assert.equal(result.score > 50, true);
  assert.equal(result.status, 'evaluated');
  assert.equal(result.oeeDistance, 0.02);
  assert.deepEqual(result.matchedCriteria, ['same_cps', 'same_dominant_loss', 'similar_oee']);
  assert.equal(result.unavailableCriteria.includes('same_operational_state'), true);
});

test('historical retrieval remains available while similarity awaits current context', () => {
  assert.equal(hasCurrentExperienceContext({ cpsId: 'cpslai1' }), false);
  const result = retrieveLevel1Experiences({
    episodes: [episode('eligible')],
    knowledgeItems: [knowledge('eligible')],
    before: '2026-10-20T12:00:00.000Z',
    currentContext: { cpsId: 'cpslai1' },
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].similarity.status, 'awaiting_current_context');
  assert.equal(result[0].similarity.score, null);
  assert.equal(result[0].historicalRecommendation, 'Inspect performance loss.');
});

test('retrieval excludes governance, current, future, open and unassociated episodes', () => {
  const episodes = [
    episode('eligible'),
    episode('governance', { trigger: 'governance' }),
    episode('current'),
    episode('future', { startedAt: '2026-10-21T09:00:00.000Z' }),
    episode('open', { status: 'open' }),
    episode('unassociated'),
  ];
  const result = retrieveLevel1Experiences({
    episodes,
    knowledgeItems: [knowledge('eligible'), knowledge('governance'), knowledge('current'), knowledge('future'), knowledge('open')],
    currentEpisodeId: 'current',
    before: '2026-10-20T12:00:00.000Z',
    currentContext: {
      cpsId: 'CPS-LAI-01',
      operationalState: 'RUNNING',
      dominantLoss: 'performance',
      oee: 0.7,
      trend: 'stable',
      learningPattern: 'stable_operation',
    },
  });
  assert.deepEqual(result.map((item) => item.episodeId), ['eligible']);
  assert.equal(result[0].historicalRecommendation, 'Inspect performance loss.');
});

test('invalid effectiveness scale is reported and never becomes a causal claim', () => {
  const result = retrieveLevel1Experiences({
    episodes: [episode('eligible')],
    knowledgeItems: [knowledge('eligible')],
    events: [{ episodeId: 'eligible', eventType: 'feedback', content: { observation: 'Observed.' } }],
    decisions: [{ episodeId: 'eligible', decisionType: 'human' }],
    effectiveness: [{
      episodeId: 'eligible',
      result: 'effective',
      beforeMetrics: { oee: 80 },
      afterMetrics: { oee: 100 },
      feedbackEventId: 'feedback-1',
    }],
    before: '2026-10-20T12:00:00.000Z',
    currentContext: { cpsId: 'cpslai1', oee: 0.7 },
  });
  assert.equal(result[0].effectiveness.result, 'effective');
  assert.equal(result[0].effectiveness.causalClaim, false);
  assert.equal(result[0].effectiveness.trustedForScoring, false);
  assert.deepEqual(result[0].effectiveness.warnings, [
    'invalid_before_metric_scale',
    'invalid_after_metric_scale',
  ]);
});

test('Analytics mounts Historical Experience outside the current-cognition branch', () => {
  const dashboard = fs.readFileSync(path.join(projectRoot, 'components', 'CPSDashboard.js'), 'utf8');
  const panel = fs.readFileSync(path.join(projectRoot, 'components', 'DecisionSupportRecommendationsPanel.js'), 'utf8');
  const conditionalEnd = dashboard.indexOf('<DecisionSupportRecommendationsPanel');
  assert.equal(conditionalEnd > dashboard.indexOf("title=\"Local Adaptive Intelligence\""), true);
  assert.match(dashboard, /currentContextAvailable=\{cognitiveContextCurrent\}/);
  assert.match(panel, /Current cognitive context unavailable/);
  assert.match(panel, /Contextual similarity/);
  assert.match(panel, /No eligible prior operational experience was found/);
});
