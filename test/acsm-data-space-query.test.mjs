import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACSM_DATA_SPACE_COLLECTIONS, authorizeAcsmDataSpace, queryAcsmDataSpace,
} from '../lib/acsm/dataSpaceQuery.mjs';
import { createAcsmDataSpaceOpenApi } from '../lib/acsm/dataSpaceOpenApi.mjs';
import { connectAcsmDataSpaceMongo } from '../lib/acsm/dataSpaceMongo.mjs';
import { GET, POST } from '../app/api/data-space/acsm/[...path]/route.js';

class MemoryCollection {
  constructor(documents = []) { this.documents = structuredClone(documents); }
  find() { return { toArray: async () => structuredClone(this.documents) }; }
  async findOne(filter) { return structuredClone(this.documents.find((item) => Object.entries(filter).every(([key, value]) => item[key] === value)) || null); }
}
class MemoryDb {
  constructor(seed = {}) { this.seed = seed; this.read = []; }
  collection(name) { this.read.push(name); return new MemoryCollection(this.seed[name] || []); }
}
const url = (path, query = '') => `http://localhost/api/data-space/acsm/${path}${query}`;

test('dedicated bearer authentication is mandatory and constant-format failures are explicit', () => {
  assert.throws(() => authorizeAcsmDataSpace(new Headers(), 'query-secret'), (error) => error.status === 401 && error.code === 'UNAUTHORIZED');
  assert.throws(() => authorizeAcsmDataSpace(new Headers(), ''), (error) => error.status === 503 && error.code === 'QUERY_TOKEN_NOT_CONFIGURED');
  assert.doesNotThrow(() => authorizeAcsmDataSpace(new Headers({ authorization: 'Bearer query-secret' }), 'query-secret'));
});

test('HTTP query is rejected before database access when unauthenticated and serves authenticated OpenAPI', async () => {
  const previous = process.env.ACSM_DATA_SPACE_QUERY_TOKEN;
  process.env.ACSM_DATA_SPACE_QUERY_TOKEN = 'route-query-secret';
  try {
    const context = { params: Promise.resolve({ path: ['openapi.json'] }) };
    const denied = await GET(new Request(url('openapi.json')), context);
    assert.equal(denied.status, 401);
    const accepted = await GET(new Request(url('openapi.json'), { headers: { authorization: 'Bearer route-query-secret' } }), context);
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).openapi, '3.1.0');
  } finally {
    if (previous === undefined) delete process.env.ACSM_DATA_SPACE_QUERY_TOKEN;
    else process.env.ACSM_DATA_SPACE_QUERY_TOKEN = previous;
  }
});

test('lists and gets by stable identifier with deterministic cursor pagination', async () => {
  const db = new MemoryDb({ hcm_episodes: [
    { _id: 'ep-1', episodeId: 'ep-1', targetCps: 'cpslai1', openedAt: '2026-01-01T00:00:00.000Z', source: 'FIELD_VALIDATED' },
    { _id: 'ep-2', episodeId: 'ep-2', targetCps: 'cpslai1', openedAt: '2026-01-02T00:00:00.000Z', source: 'DEMONSTRATION_SYNTHETIC' },
  ] });
  const first = await queryAcsmDataSpace({ db, resourcePath: 'hcm/episodes', url: url('hcm/episodes', '?limit=1&order=asc') });
  assert.equal(first.data[0].episodeId, 'ep-1');
  assert.ok(first.page.nextCursor);
  const second = await queryAcsmDataSpace({ db, resourcePath: 'hcm/episodes', url: url('hcm/episodes', `?limit=1&order=asc&cursor=${first.page.nextCursor}`) });
  assert.equal(second.data[0].episodeId, 'ep-2');
  const exact = await queryAcsmDataSpace({ db, resourcePath: 'hcm/episodes', url: url('hcm/episodes', '?id=ep-2') });
  assert.equal(exact.data.length, 1);
  assert.equal(exact.data[0].synthetic, true);
});

test('validates filters and applies cps, time, source, type and provenance filters', async () => {
  const db = new MemoryDb({ hcm_events: [
    { eventId: 'e1', episodeId: 'ep1', cpsId: 'cpslai1', timestamp: '2026-02-01T10:00:00Z', source: 'learning', eventType: 'observation', provenance: { classification: 'DEMONSTRATION_SYNTHETIC', physicalValidation: false } },
    { eventId: 'e2', episodeId: 'ep2', cpsId: 'cpslai2', timestamp: '2026-02-02T10:00:00Z', source: 'field', eventType: 'feedback', provenance: { classification: 'FIELD_VALIDATED', physicalValidation: true } },
  ] });
  const result = await queryAcsmDataSpace({ db, resourcePath: 'hcm/events', url: url('hcm/events', '?cpsId=cpslai1&from=2026-02-01T00%3A00%3A00Z&to=2026-02-01T23%3A59%3A59Z&source=learning&type=observation&provenance=DEMONSTRATION_SYNTHETIC') });
  assert.deepEqual(result.data.map(({ eventId }) => eventId), ['e1']);
  await assert.rejects(() => queryAcsmDataSpace({ db, resourcePath: 'hcm/events', url: url('hcm/events', '?limit=101') }), /limit/);
  await assert.rejects(() => queryAcsmDataSpace({ db, resourcePath: 'hcm/events', url: url('hcm/events', '?where=%7B%22%24ne%22%3Anull%7D') }), /Unknown query parameter/);
});

test('safe projection preserves identities, references and provenance but removes sensitive/raw fields recursively', async () => {
  const db = new MemoryDb({ hcm_knowledge: [{
    _id: 'k1', knowledgeId: 'k1', cpsId: 'cpslai1', episodeId: 'ep1', createdAt: '2026-03-01T00:00:00Z',
    source: 'DEMONSTRATION_SYNTHETIC', originalKnowledge: { secret: 'raw' }, content: 'human narrative',
    references: [{ episodeId: 'ep1', externalId: 'evidence-1' }], provenance: { classification: 'DEMONSTRATION_SYNTHETIC', physicalValidation: false, token: 'hidden' },
    metadata: { password: 'hidden', model: 'safe-model' },
  }] });
  const result = await queryAcsmDataSpace({ db, resourcePath: 'hcm/knowledge', url: url('hcm/knowledge') });
  const serialized = JSON.stringify(result.data[0]);
  assert.equal(result.data[0].knowledgeId, 'k1');
  assert.equal(result.data[0].references[0].externalId, 'evidence-1');
  assert.equal(result.data[0].synthetic, true);
  assert.equal(result.data[0].physicalValidation, false);
  assert.equal(result.data[0].provenance.classification, 'DEMONSTRATION_SYNTHETIC');
  assert.equal(result.data[0].metadata.model, 'safe-model');
  assert.doesNotMatch(serialized, /raw|human narrative|hidden|originalKnowledge|password|token/);
});

test('projects safe provenance metadata stored inside hidden originalKnowledge', async () => {
  const db = new MemoryDb({ hcm_knowledge: [{
    _id: 'k2', knowledgeId: 'k2', cpsId: 'cpslai1', source: 'learning', createdAt: '2026-03-02T00:00:00Z',
    originalKnowledge: { learning: { potentiallySensitive: true }, provenance: { source: 'DEMONSTRATION_SYNTHETIC', classification: 'SYNTHETIC', physicalValidation: false, runId: 'run-2', messageId: 'message-2' } },
  }] });
  const result = await queryAcsmDataSpace({ db, resourcePath: 'hcm/knowledge', url: url('hcm/knowledge', '?provenance=DEMONSTRATION_SYNTHETIC') });
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].provenance.runId, 'run-2');
  assert.equal(result.data[0].synthetic, true);
  assert.equal(result.data[0].physicalValidation, false);
  assert.equal(Object.hasOwn(result.data[0], 'originalKnowledge'), false);
});

test('flattens singleton analytics history arrays and excludes analytics idempotency keys', async () => {
  const db = new MemoryDb({
    system_analytics_history: [{ _id: 'acsm-system-history', snapshots: [{ recordId: 's1', order: 1, value: { timestamp: 1000, cpsId: 'cpslai1', analytics: { oee: 0.8 } } }], learningHistory: [{ recordId: 'l1', order: 2, value: { ts: 2000, cpsId: 'cpslai1', learning: { score: 1 } } }] }],
    system_analytics_state: [{ _id: 'acsm-system-analytics-latest', stateId: 'latest', revision: 2, updatedAt: '2026-03-01T00:00:00Z', processedKeys: ['mqtt:secret'], latest: { calculatedAt: '2026-03-01T00:00:00Z', analytics: { globalOee: 0.7 } } }],
  });
  const history = await queryAcsmDataSpace({ db, resourcePath: 'system-analytics/history', url: url('system-analytics/history', '?order=asc') });
  assert.deepEqual(history.data.map((item) => item.historyType), ['snapshot', 'learning']);
  const latest = await queryAcsmDataSpace({ db, resourcePath: 'system-analytics/latest', url: url('system-analytics/latest') });
  assert.equal(latest.data[0].analytics.globalOee, 0.7);
  assert.doesNotMatch(JSON.stringify(latest), /processedKeys|mqtt:secret/);
});

test('public projection removes case-insensitive key collisions for interoperable JSON', async () => {
  const db = new MemoryDb({ system_analytics_state: [{
    _id: 'acsm-system-analytics-latest', stateId: 'latest', updatedAt: '2026-03-01T00:00:00Z',
    latest: { calculatedAt: '2026-03-01T00:00:00Z', analytics: { criticalCPS: 'cpslai1', criticalCps: 'cpslai1' } },
  }] });
  const result = await queryAcsmDataSpace({ db, resourcePath: 'system-analytics/latest', url: url('system-analytics/latest') });
  assert.equal(result.data[0].analytics.criticalCPS, 'cpslai1');
  assert.equal(Object.hasOwn(result.data[0].analytics, 'criticalCps'), false);
});

test('empty collections return a valid empty page and read only the ACSM resource collection', async () => {
  const db = new MemoryDb();
  const result = await queryAcsmDataSpace({ db, resourcePath: 'hcm/decisions', url: url('hcm/decisions') });
  assert.deepEqual(result.data, []);
  assert.deepEqual(db.read, ['hcm_decisions']);
  assert.equal(result.provenance.database, 'acsm_ppu_lai_db');
});

test('write methods are rejected and OpenAPI covers the authenticated resources', async () => {
  const response = await POST();
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  const spec = createAcsmDataSpaceOpenApi();
  assert.equal(Object.keys(spec.paths).length, 13);
  assert.ok(spec.paths['/system-analytics/history'].get.security);
  assert.equal(spec.components.securitySchemes.bearerQueryToken.scheme, 'bearer');
});

test('Mongo connector enforces acsm_ppu_lai_db and runtime schema validation for the exposed collections', async () => {
  await assert.rejects(() => connectAcsmDataSpaceMongo({ ACSM_MONGODB_ENABLED: 'true', ACSM_MONGODB_URI: 'mongodb://127.0.0.1:27019/?replicaSet=rs-acsm', ACSM_MONGODB_DATABASE: 'other' }, { clientFactory: () => ({}) }), /MUST_BE_ACSM_PPU_LAI_DB/);
  const calls = { create: 0, collMod: 0, indexes: 0 };
  const db = { listCollections: () => ({ toArray: async () => ACSM_DATA_SPACE_COLLECTIONS.map((name) => ({ name })) }), createCollection: async () => { calls.create += 1; }, command: async () => { calls.collMod += 1; }, collection: () => ({ createIndex: async () => { calls.indexes += 1; } }) };
  const client = { connect: async () => {}, close: async () => {}, db: (name) => name === 'admin' ? { command: async () => ({ setName: 'rs-acsm', isWritablePrimary: true, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 }) } : db };
  const connection = await connectAcsmDataSpaceMongo({ ACSM_MONGODB_ENABLED: 'true', ACSM_MONGODB_URI: 'mongodb://127.0.0.1:27019/?replicaSet=rs-acsm', ACSM_MONGODB_DATABASE: 'acsm_ppu_lai_db' }, { clientFactory: () => client });
  assert.equal(connection.db, db);
  assert.deepEqual(calls, { create: 0, collMod: 0, indexes: 0 });
});
