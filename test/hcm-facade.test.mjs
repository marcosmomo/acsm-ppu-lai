import test from 'node:test';
import assert from 'node:assert/strict';
import { createHcmFacade } from '../lib/acsm/hcmFacade.mjs';

const emptyStore = () => ({ episodes: [], events: [], decisions: [], effectiveness: [], knowledgeItems: [] });
const clone = (value) => structuredClone(value);
const configuredMongoEnv = {
  ACSM_HCM_STORAGE: 'mongodb',
  ACSM_MONGODB_ENABLED: 'true',
  ACSM_MONGODB_URI: 'mongodb://acsm.invalid',
  ACSM_MONGODB_DATABASE: 'acsm_db',
};

function fakeAdapter(initial = emptyStore()) {
  let state = clone(initial);
  let version = 0;
  let reads = 0;
  let writes = 0;
  return {
    async loadLocalStore() { reads += 1; const snapshot = clone(state); Object.defineProperty(snapshot, '__version', { value: version, enumerable: false }); return snapshot; },
    async saveLocalStore(next) {
      if (next.__version !== version) {
        const error = new Error('snapshot conflict'); error.code = 'HCM_MONGODB_CONCURRENT_UPDATE'; throw error;
      }
      state = clone(next); version += 1; writes += 1;
    },
    async listSystemicKnowledge() { return []; },
    async readSystemicStore() { return { schemaVersion: '1.0', records: [] }; },
    async upsertSystemicProjection(projection) { return { record: { recordId: `${projection.identity.cpsId}:${projection.identity.episodeId}:${projection.identity.knowledgeId}` }, created: true, changed: true }; },
    metrics: () => ({ reads, writes, state: clone(state) }),
  };
}

test('JSON mode is the default and reuses legacy sync services without creating a Mongo adapter', async () => {
  let factoryCalls = 0;
  const facade = createHcmFacade({ env: {}, mongoAdapterFactory: async () => { factoryCalls += 1; throw new Error('must not connect'); } });
  assert.equal(facade.mode, 'json');
  assert.equal(facade.getHcmRepositoryDiagnostics().pathMode, 'project-default');
  assert.equal(Array.isArray(await facade.listEpisodes({ limit: 0 })), true);
  assert.equal(factoryCalls, 0);
});

test('Mongo facade runs existing registration and association rules against an async snapshot', async () => {
  const adapter = fakeAdapter({
    ...emptyStore(),
    episodes: [{ episodeId: 'ep-open', targetCps: 'cpslai1', status: 'open', startedAt: '2026-01-01T00:00:00Z' }],
  });
  const facade = createHcmFacade({ env: configuredMongoEnv, mongoAdapter: adapter });
  const result = await facade.registerKnowledgeItem({
    cpsId: 'cpslai1', source: 'learning', episodeId: 'ep-open',
    originalKnowledge: { learning: { value: 0.8 }, provenance: { source: 'CPS-LAI-01', reference: 'physical-window-1' } },
  });
  assert.equal(result.knowledgeItem.episodeId, 'ep-open');
  assert.equal(result.knowledgeItem.originalKnowledge.provenance.source, 'CPS-LAI-01');
  assert.equal(adapter.metrics().writes, 1);
  assert.equal((await facade.getKnowledgeItemById(result.knowledgeItem.knowledgeId)).knowledgeId, result.knowledgeItem.knowledgeId);
  await assert.rejects(facade.registerKnowledgeItem({
    cpsId: 'cpslai2', source: 'reasoning', episodeId: 'ep-open', originalKnowledge: { reasoning: { value: 1 } },
  }), (error) => error.status === 409);
});

test('Mongo facade serializes duplicate cognitive submissions and preserves HCM source semantics', async () => {
  const adapter = fakeAdapter();
  const facade = createHcmFacade({ env: configuredMongoEnv, mongoAdapter: adapter });
  const payload = { cpsId: 'cpslai1', source: 'reasoning', originalKnowledge: { reasoning: { result: 'stable' }, sourceMetadata: { provenance: 'physical' } } };
  const [first, duplicate] = await Promise.all([
    facade.registerKnowledgeItem(payload),
    facade.registerKnowledgeItem(payload),
  ]);
  assert.equal(first.knowledgeItem.knowledgeId, duplicate.knowledgeItem.knowledgeId);
  assert.equal(duplicate.reused, true);
  assert.equal(adapter.metrics().state.knowledgeItems.length, 1);
  assert.equal(adapter.metrics().state.knowledgeItems[0].seenCount, 2);
});

test('Mongo facade preserves human feedback, decision, curation and effectiveness audit records', async () => {
  const adapter = fakeAdapter({
    ...emptyStore(),
    episodes: [{ episodeId: 'ep-human', targetCps: 'cpslai1', status: 'open', oee: 0.5, startedAt: '2026-01-01T00:00:00Z' }],
  });
  const facade = createHcmFacade({ env: configuredMongoEnv, mongoAdapter: adapter });
  const knowledge = await facade.registerKnowledgeItem({ cpsId: 'cpslai1', source: 'learning', originalKnowledge: { learning: { result: 'pattern' }, provenance: { source: 'CPS-LAI-01' } } });
  const association = await facade.associateKnowledgeItem(knowledge.knowledgeItem.knowledgeId, { episodeId: 'ep-human' });
  assert.equal(association.knowledgeItem.episodeId, 'ep-human');
  const feedback = await facade.registerEvent({ episodeId: 'ep-human', eventType: 'feedback', contributionType: 'human', observedBy: 'operator-17', content: { contributionType: 'human', note: 'reviewed outcome' } });
  assert.equal(feedback.event.content.contributor.subject, 'operator-17');
  const decision = await facade.registerDecision({ episodeId: 'ep-human', decisionType: 'human', decidedBy: 'operator-17', action: 'inspect', rationale: 'operator assessment', targetCps: 'cpslai1' });
  assert.equal(decision.decision.decidedBy, 'operator-17');
  const curation = await facade.curateKnowledgeItem(knowledge.knowledgeItem.knowledgeId, { status: 'ANNOTATED', comment: 'human verified', curatedBy: 'operator-17' });
  assert.equal(curation.knowledgeItem.curationHistory.at(-1).comment, 'human verified');
  const effectiveness = await facade.registerEffectiveness({
    episodeId: 'ep-human',
    beforeMetrics: { oee: 0.5, availability: 0.7, performance: 0.8, quality: 0.9 },
    afterMetrics: { oee: 0.6, availability: 0.8, performance: 0.8, quality: 0.9 },
    evidenceProvenance: {
      before: { classification: 'SYNTHETIC', source: 'controlled test baseline', reference: 'baseline window A', scenario: 'scenario baseline A', interval: { from: '2026-01-01T00:00:00Z', to: '2026-01-01T00:05:00Z' } },
      after: { classification: 'SYNTHETIC', source: 'controlled test result', reference: 'result window B', scenario: 'scenario result B', interval: { from: '2026-01-01T00:05:00Z', to: '2026-01-01T00:10:00Z' } },
    },
  });
  assert.equal(effectiveness.effectiveness.feedbackEventId, feedback.event.eventId);
  assert.equal(effectiveness.episode.status, 'closed');
  assert.equal(adapter.metrics().state.decisions.length, 1);
  assert.equal(adapter.metrics().state.effectiveness.length, 1);
  assert.ok(adapter.metrics().state.events.some((event) => event.eventType === 'knowledge_curated'));
});

test('Mongo facade delegates only finalized systemic projections and returns the same consolidation counts', async () => {
  const adapter = fakeAdapter();
  const facade = createHcmFacade({ env: configuredMongoEnv, mongoAdapter: adapter });
  const projection = {
    identity: { cpsId: 'cpslai2', episodeId: 'episode-2', knowledgeId: 'knowledge-2' },
    origin: { episodeStatus: 'closed', knowledgeSource: 'learning' },
    provenance: { source: 'physical' }, human: { decisions: [] },
  };
  assert.deepEqual(await facade.consolidateSystemicHcmProjections([projection]), { processed: 1, created: 1, updated: 0 });
  await assert.rejects(facade.consolidateSystemicHcmProjections([{
    ...projection, origin: { ...projection.origin, episodeStatus: 'open' },
  }]), /finalized HCM episodes/);
});

test('Mongo storage selection is validated and never falls back to JSON when configuration is invalid', () => {
  assert.throws(() => createHcmFacade({ env: { ACSM_HCM_STORAGE: 'mongodb' }, mongoAdapter: fakeAdapter() }), /ACSM_MONGODB_DISABLED/);
});
