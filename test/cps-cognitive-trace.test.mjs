import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCognitiveTrace, findCpsEpisode } from '../lib/hcm/cognitiveTrace.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const knowledgeItem = {
  knowledgeId: 'knowledge-1',
  cpsId: 'cpslai1',
  source: 'level1',
  timestamp: '2026-10-16T12:00:00.000Z',
  episodeId: '',
  originalKnowledge: {
    learning: { learningPattern: 'stable_operation' },
    reasoning: { dominantLoss: 'performance', recommendation: 'Inspect the drive.' },
  },
};

test('trace recovers persisted Level 1 cognition without pretending it belongs to an episode', () => {
  const episode = { episodeId: 'episode-1', targetCps: 'cpslai1', decisions: [], events: [], effectiveness: [] };
  const trace = Object.fromEntries(
    buildCognitiveTrace({ knowledgeItems: [knowledgeItem], episode }).map((step) => [step.label, step])
  );

  assert.equal(trace.Learning.value.learningPattern, 'stable_operation');
  assert.equal(trace.Reasoning.value.dominantLoss, 'performance');
  assert.equal(trace.Recommendation.value, 'Inspect the drive.');
  assert.match(trace.Learning.origin, /^UNASSOCIATED CONTEXT/);
  assert.equal(trace.Learning.association, 'UNASSOCIATED_CONTEXT');
  assert.equal(trace.Reasoning.association, 'UNASSOCIATED_CONTEXT');
  assert.equal(trace.Recommendation.association, 'UNASSOCIATED_CONTEXT');
  assert.equal(knowledgeItem.episodeId, '');
  assert.equal(trace.Decision.value, null);
  assert.equal(trace.Feedback.value, null);
  assert.equal(trace.Effectiveness.value, null);
});

test('trace prioritizes knowledge explicitly associated with the selected episode', () => {
  const associated = {
    ...knowledgeItem,
    knowledgeId: 'knowledge-associated',
    episodeId: 'episode-1',
    originalKnowledge: {
      learning: { learningPattern: 'associated_pattern' },
      reasoning: { dominantLoss: 'associated_loss', recommendation: 'Associated recommendation.' },
    },
  };
  const episode = { episodeId: 'episode-1', knowledgeItems: [associated] };
  const trace = Object.fromEntries(
    buildCognitiveTrace({ knowledgeItems: [knowledgeItem], episode }).map((step) => [step.label, step])
  );
  assert.equal(trace.Learning.value.learningPattern, 'associated_pattern');
  assert.equal(trace.Recommendation.value, 'Associated recommendation.');
  assert.match(trace.Learning.origin, /^Associated Level 1 knowledge/);
  assert.equal(trace.Learning.association, 'ASSOCIATED');
});

test('trace uses only real episode records for decision, feedback and effectiveness', () => {
  const episode = {
    episodeId: 'episode-1',
    decisions: [{ decisionId: 'decision-1' }],
    events: [{ eventType: 'feedback', content: { accepted: true } }],
    effectiveness: [{ result: 'effective' }],
  };
  const trace = Object.fromEntries(
    buildCognitiveTrace({ knowledgeItems: [knowledgeItem], episode }).map((step) => [step.label, step])
  );
  assert.equal(trace.Decision.value.decisionId, 'decision-1');
  assert.deepEqual(trace.Feedback.value, { accepted: true });
  assert.equal(trace.Effectiveness.value.result, 'effective');
  assert.match(trace.Decision.origin, /^HCM episode/);
});

test('episode association is exact and supports context snapshots', () => {
  const episodes = [
    { episodeId: 'wrong', targetCps: 'cpslai10' },
    { episodeId: 'right', contextSnapshot: { cpsId: 'CPS-LAI-01' } },
  ];
  assert.equal(findCpsEpisode(episodes, 'cpslai1').episodeId, 'right');
});

test('dashboard loads both HCM sources and refreshes after persistence', () => {
  const dashboard = fs.readFileSync(path.join(projectRoot, 'components', 'CPSDashboard.js'), 'utf8');
  const collector = fs.readFileSync(path.join(projectRoot, 'components', 'CPSAnalyticsFromContext.js'), 'utf8');
  assert.match(dashboard, /\/api\/hcm\/episodes/);
  assert.match(dashboard, /\/api\/hcm\/knowledge\?\$\{query\.toString\(\)\}/);
  assert.match(dashboard, /source: 'level1'/);
  assert.match(dashboard, /limit: '1'/);
  assert.match(dashboard, /hcm:knowledge-persisted/);
  assert.match(dashboard, /setInterval\(refresh, 15000\)/);
  assert.match(collector, /new CustomEvent\('hcm:knowledge-persisted'/);
});
