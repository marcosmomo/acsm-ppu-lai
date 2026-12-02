import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { projectSystemicHcmKnowledge } from '../lib/hcm/systemicKnowledge.mjs';
import {
  listSystemicHcmKnowledge,
  upsertSystemicHcmProjection,
} from '../services/memory/systemicHcmMemoryService.mjs';

const originalEnv = {
  hcm: process.env.HCM_STORE_PATH,
  systemic: process.env.HCM_LEVEL2_STORE_PATH,
};
const temporaryDirectories = [];
const makeTemp = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-level2-'));
  temporaryDirectories.push(directory);
  return directory;
};

afterEach(() => {
  if (originalEnv.hcm === undefined) delete process.env.HCM_STORE_PATH;
  else process.env.HCM_STORE_PATH = originalEnv.hcm;
  if (originalEnv.systemic === undefined) delete process.env.HCM_LEVEL2_STORE_PATH;
  else process.env.HCM_LEVEL2_STORE_PATH = originalEnv.systemic;
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const makeEpisode = (overrides = {}) => ({
  episodeId: 'episode-test-01',
  targetCps: 'cpslai1',
  status: 'closed',
  startedAt: '2026-10-20T10:00:00.000Z',
  closedAt: '2026-10-20T10:10:00.000Z',
  events: [
    {
      episodeId: 'episode-test-01', eventId: 'event-observation', timestamp: '2026-10-20T10:05:00.000Z',
      eventType: 'human_observation',
      content: {
        observation: 'Observed belt slippage during the synthetic scenario.',
        contributor: { subject: 'operator-demo', trust: 'DECLARED', authenticated: false },
        provenance: { classification: 'HUMAN', evidenceReferences: ['synthetic-run-2026-10-20'] },
      },
    },
    {
      episodeId: 'episode-test-01', eventId: 'event-feedback', timestamp: '2026-10-20T10:09:00.000Z',
      eventType: 'feedback', content: { result: 'recorded', contributor: { trust: 'DECLARED', authenticated: false } },
    },
  ],
  decisions: [{
    episodeId: 'episode-test-01', decisionId: 'decision-01', timestamp: '2026-10-20T10:06:00.000Z',
    action: 'Inspect drive tension', decidedBy: 'operator-demo',
    contributor: { subject: 'operator-demo', trust: 'DECLARED', authenticated: false },
  }],
  effectiveness: [{
    episodeId: 'episode-test-01', effectivenessId: 'effectiveness-01', result: 'partially_effective',
    beforeMetrics: { oee: 0.62 }, afterMetrics: { oee: 0.66 }, oeeGain: 0.04,
    evidenceProvenance: {
      before: { classification: 'SYNTHETIC', scenario: 'conveyor-belt-demo', source: 'simulation-run-A', reference: 'baseline-frame-set', interval: { from: '2026-10-20T10:00:00Z', to: '2026-10-20T10:03:00Z' } },
      after: { classification: 'SYNTHETIC', scenario: 'conveyor-belt-demo', source: 'simulation-run-B', reference: 'post-intervention-frame-set', interval: { from: '2026-10-20T10:07:00Z', to: '2026-10-20T10:10:00Z' } },
    },
  }],
  ...overrides,
});

const makeKnowledge = (overrides = {}) => ({
  knowledgeId: 'knowledge-test-01',
  episodeId: 'episode-test-01',
  cpsId: 'cpslai1',
  source: 'level1',
  createdAt: '2026-10-20T10:04:00.000Z',
  originalKnowledge: {
    provenance: { classification: 'INFERRED', source: 'cognitive-service', evidenceReferences: ['synthetic-run-2026-10-20'] },
    learning: { learningPattern: 'performance_degradation', provenance: { classification: 'INFERRED' } },
    reasoning: { dominantLoss: 'performance', probableCause: 'drive slippage' },
    prediction: { predictedValue: 0.61, horizon: 'next shift' },
    recommendation: { text: 'Inspect drive tension.' },
    secretPayloadNotProjected: 'must not be copied',
  },
  ...overrides,
});

test('systemic projection requires explicit episode association and a finalized supported LAI CPS episode', () => {
  const episode = makeEpisode();
  assert.equal(projectSystemicHcmKnowledge({ episode, knowledgeItem: makeKnowledge() }).identity.knowledgeId, 'knowledge-test-01');
  assert.equal(projectSystemicHcmKnowledge({ episode, knowledgeItem: makeKnowledge({ source: 'learning' }) }).origin.knowledgeSource, 'learning');
  assert.equal(projectSystemicHcmKnowledge({ episode, knowledgeItem: makeKnowledge({ source: 'reasoning' }) }).origin.knowledgeSource, 'reasoning');
  assert.equal(projectSystemicHcmKnowledge({ episode, knowledgeItem: makeKnowledge({ episodeId: '' }) }), null);
  assert.equal(projectSystemicHcmKnowledge({ episode, knowledgeItem: makeKnowledge({ source: 'manual' }) }), null);
  assert.equal(projectSystemicHcmKnowledge({ episode: makeEpisode({ status: 'open' }), knowledgeItem: makeKnowledge() }), null);
  assert.equal(projectSystemicHcmKnowledge({ episode: makeEpisode({ targetCps: 'cpslai2' }), knowledgeItem: makeKnowledge({ cpsId: 'cpslai2' }) }).identity.cpsId, 'cpslai2');
  assert.equal(projectSystemicHcmKnowledge({ episode: makeEpisode({ targetCps: 'cpslai3' }), knowledgeItem: makeKnowledge({ cpsId: 'cpslai3' }) }).identity.cpsId, 'cpslai3');
  assert.equal(projectSystemicHcmKnowledge({ episode: makeEpisode({ targetCps: 'cpslai4' }), knowledgeItem: makeKnowledge({ cpsId: 'cpslai4' }) }), null);
  assert.equal(projectSystemicHcmKnowledge({ episode: makeEpisode({ trigger: 'governance approval' }), knowledgeItem: makeKnowledge() }), null);
});

test('projection is compact and preserves evidence, declared identity and synthetic provenance without promotion', () => {
  const projection = projectSystemicHcmKnowledge({ episode: makeEpisode(), knowledgeItem: makeKnowledge() });
  assert.equal(projection.provenance.classification, 'INFERRED');
  assert.equal(projection.evidenceReferences[0], 'synthetic-run-2026-10-20');
  const effectivenessReferences = projection.evidenceReferences.find((reference) => typeof reference === 'object');
  assert.equal(effectivenessReferences.before.classification, 'SYNTHETIC');
  assert.equal(effectivenessReferences.after.reference, 'post-intervention-frame-set');
  assert.equal(projection.cognitive.learning.learningPattern, 'performance_degradation');
  assert.equal(projection.cognitive.reasoning.dominantLoss, 'performance');
  assert.equal(projection.human.observations[0].contributor.trust, 'DECLARED');
  assert.equal(projection.human.observations[0].contributor.authenticated, false);
  assert.equal(projection.human.decisions[0].contributor.trust, 'DECLARED');
  assert.equal(projection.effectiveness.evidenceProvenance.before.classification, 'SYNTHETIC');
  assert.equal(projection.effectiveness.evidenceProvenance.after.classification, 'SYNTHETIC');
  assert.equal(JSON.stringify(projection).includes('must not be copied'), false);
});

test('systemic persistence deduplicates identity, retains revisions and recovers after module reload', async () => {
  const directory = makeTemp();
  const file = path.join(directory, 'level2.json');
  const projection = projectSystemicHcmKnowledge({ episode: makeEpisode(), knowledgeItem: makeKnowledge() });
  const first = upsertSystemicHcmProjection(projection, { file });
  const duplicate = upsertSystemicHcmProjection(projection, { file });
  assert.equal(first.created, true);
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.record.revision, 1);

  const revised = structuredClone(projection);
  revised.human.decisions[0].action = 'Inspect and tension drive';
  const update = upsertSystemicHcmProjection(revised, { file });
  assert.equal(update.record.revision, 2);
  assert.equal(update.record.history.length, 2);

  await import(`../services/memory/systemicHcmMemoryService.mjs?restart=${Date.now()}`);
  const recovered = listSystemicHcmKnowledge({ file });
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].identity.episodeId, 'episode-test-01');
  assert.equal(recovered[0].revision, 2);
  assert.equal(recovered[0].history[0].projection.human.decisions[0].action, 'Inspect drive tension');
});

test('systemic path cannot alias configured local HCM repository', () => {
  const directory = makeTemp();
  const localFile = path.join(directory, 'local.json');
  process.env.HCM_STORE_PATH = localFile;
  const projection = projectSystemicHcmKnowledge({ episode: makeEpisode(), knowledgeItem: makeKnowledge() });
  assert.throws(() => upsertSystemicHcmProjection(projection, { file: localFile }), /separate from the local HCM store/);
});

test('read API materializes only eligible local records and leaves the local HCM source untouched', async () => {
  const directory = makeTemp();
  const localFile = path.join(directory, 'local-hcm.json');
  const systemicFile = path.join(directory, 'systemic-hcm.json');
  const localStore = {
    episodes: [makeEpisode()],
    events: makeEpisode().events,
    decisions: makeEpisode().decisions,
    effectiveness: makeEpisode().effectiveness,
    knowledgeItems: [makeKnowledge(), makeKnowledge({ knowledgeId: 'knowledge-unassociated', episodeId: '' })],
  };
  fs.writeFileSync(localFile, JSON.stringify(localStore));
  const originalBytes = fs.readFileSync(localFile);
  process.env.HCM_STORE_PATH = localFile;
  process.env.HCM_LEVEL2_STORE_PATH = systemicFile;

  const { GET } = await import('../app/api/hcm/level2/route.js');
  const response = await GET(new Request('http://localhost/api/hcm/level2?cpsId=cpslai1'));
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(payload.records.length, 1);
  assert.equal(payload.records[0].identity.knowledgeId, 'knowledge-test-01');
  assert.equal(payload.distribution, 'disabled');
  assert.deepEqual(fs.readFileSync(localFile), originalBytes);
});
