import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACSM_MONGODB_COLLECTIONS,
  ACSM_MONGODB_INDEXES,
  ACSM_MONGODB_SCHEMA_MODES,
  connectAcsmMongo,
  insertAcsmIdempotent,
  loadAcsmMongoConfig,
  prepareAcsmDocument,
  replaceAcsmRevision,
  validateAcsmMongoConfig,
} from '../lib/acsm/mongodbPersistence.mjs';
import {
  assertSynchronousHcmJsonMode,
  connectHcmMongo,
  createHcmMongoPersistence,
  HCM_MONGO_COLLECTIONS,
  loadHcmStorageSelection,
  validateHcmStorageSelection,
} from '../lib/acsm/hcmMongoPersistence.mjs';

class DuplicateKeyError extends Error { constructor() { super('duplicate'); this.code = 11000; } }

class FakeCollection {
  documents = new Map();
  indexes = [];
  async insertOne(document) {
    if (this.documents.has(document._id)) throw new DuplicateKeyError();
    this.documents.set(document._id, structuredClone(document));
    return { acknowledged: true };
  }
  async findOne(filter) {
    const document = this.documents.get(filter._id);
    if (!document) return null;
    if (filter.revision !== undefined && document.revision !== filter.revision) return null;
    return structuredClone(document);
  }
  async replaceOne(filter, document) {
    const existing = this.documents.get(filter._id);
    if (!existing || (filter.revision !== undefined && existing.revision !== filter.revision)) return { matchedCount: 0 };
    this.documents.set(document._id, structuredClone(document));
    return { matchedCount: 1 };
  }
  async createIndex(keys, options) { this.indexes.push({ keys, options }); }
  find(query = {}) {
    const rows = [...this.documents.values()].filter((doc) => Object.entries(query).every(([path, value]) => {
      const actual = path.split('.').reduce((current, part) => current?.[part], doc);
      return actual === value;
    }));
    return { toArray: async () => structuredClone(rows) };
  }
  async replaceOne(filter, document) {
    const existing = this.documents.get(filter._id);
    if (!existing) return { matchedCount: 0 };
    for (const [key, value] of Object.entries(filter)) {
      if (key === '_id') continue;
      if (value && typeof value === 'object' && '$exists' in value) {
        if ((existing[key] !== undefined) !== value.$exists) return { matchedCount: 0 };
      } else if (existing[key] !== value) return { matchedCount: 0 };
    }
    this.documents.set(document._id, structuredClone(document));
    return { matchedCount: 1 };
  }
  async insertOne(document) {
    if (this.documents.has(document._id)) throw new DuplicateKeyError();
    this.documents.set(document._id, structuredClone(document));
    return { acknowledged: true };
  }
}

class FakeDb {
  collections = new Map();
  created = [];
  commands = [];
  collection(name) {
    if (!this.collections.has(name)) this.collections.set(name, new FakeCollection());
    return this.collections.get(name);
  }
  listCollections() { return { toArray: async () => this.created.map((name) => ({ name })) }; }
  async createCollection(name, options) { this.created.push(name); this.collection(name).options = options; }
  async command(command) { this.commands.push(command); this.collection(command.collMod).options = command; }
  startSession() { return { withTransaction: async (callback) => callback(), endSession: async () => {} }; }
}

test('config defaults to disabled and isolates its logical DB from CPS databases', () => {
  const config = loadAcsmMongoConfig({ ACSM_MONGODB_URI: 'mongodb://localhost:27017' });
  assert.equal(config.enabled, false);
  assert.equal(config.database, 'acsm_db');
  assert.throws(() => validateAcsmMongoConfig(config), /DISABLED/);
  assert.throws(() => loadAcsmMongoConfig({ ACSM_MONGODB_DATABASE: 'cpslai2_db' }), /ISOLATED/);
  assert.throws(() => validateAcsmMongoConfig({ enabled: true, uri: 'mongodb://local', database: 'acsm_db', username: 'acsm' }), /CREDENTIALS_INCOMPLETE/);
});

test('declares exactly the requested collections and no guessed unique secondary indexes', () => {
  assert.deepEqual(ACSM_MONGODB_COLLECTIONS, [
    'hcm_episodes', 'hcm_events', 'hcm_knowledge', 'hcm_decisions', 'hcm_effectiveness',
    'hcm_level2_projections', 'governance_profiles', 'governance_history',
    'governance_pending_actions', 'ppu_outbox', 'cognitive_ingestion_queue',
    'cps_operational_state', 'system_analytics_history', 'system_analytics_state',
  ]);
  assert.ok(Object.values(ACSM_MONGODB_INDEXES).every((indexes) => indexes.length === 0));
});

test('preserves complete HCM payload, provenance, human contributions and PPU correlations', () => {
  const originalKnowledge = { learning: { modelVersion: '1.1' }, prediction: { state: 'generated' } };
  const source = {
    knowledgeId: 'k-1', source: 'learning', revision: 2, originalKnowledge,
    provenance: { cpsId: 'cpslai1', physical: { source: 'sensor' } },
    episodeId: 'e-1', ppuCorrelationIds: ['ppu-1'], humanCuration: { status: 'ANNOTATED', actor: 'operator' },
  };
  const prepared = prepareAcsmDocument('hcm_knowledge', source);
  assert.equal(prepared._id, source.knowledgeId);
  assert.deepEqual(prepared.originalKnowledge, originalKnowledge);
  assert.deepEqual(prepared.provenance, source.provenance);
  assert.equal(prepared.humanCuration.actor, 'operator');
  assert.deepEqual(prepared.ppuCorrelationIds, ['ppu-1']);
  assert.equal(source._id, undefined);
});

test('validates systemic HCM identity and PPU correlations without dropping source fields', () => {
  const projection = { recordId: 'cpslai1:e-1:k-1', identity: { cpsId: 'cpslai1', episodeId: 'e-1', knowledgeId: 'k-1' }, revision: 4, history: [{ revision: 4 }], projection: { source: 'reasoning' } };
  assert.deepEqual(prepareAcsmDocument('hcm_level2_projections', projection).history, projection.history);
  assert.throws(() => prepareAcsmDocument('hcm_level2_projections', { ...projection, recordId: 'wrong' }), /ID_MISMATCH/);
  assert.throws(() => prepareAcsmDocument('ppu_outbox', { eventId: 'p-1', operation: 'PLAY', result: 'COMPLETED' }), /CORRELATION_REQUIRED/);
  assert.equal(prepareAcsmDocument('ppu_outbox', { eventId: 'p-1', cpsId: 'cpslai1', operation: 'PLAY', result: 'COMPLETED', correlationId: 'cycle-7', evidence: { actor: 'operator' } })._id, 'p-1');
});

test('connect is explicit, uses ACSM DB and configures validators without touching any CPS DB', async () => {
  const db = new FakeDb();
  const client = { connect: async () => {}, db: (name) => { assert.equal(name, 'acsm_db'); return db; }, close: async () => {} };
  const config = { enabled: true, uri: 'mongodb://localhost', database: 'acsm_db', appName: 'test-acsm' };
  const result = await connectAcsmMongo(config, { clientFactory: (uri, options) => { assert.equal(uri, config.uri); assert.equal(options.appName, config.appName); return client; } });
  assert.equal(result.db, db);
  assert.deepEqual(db.created.sort(), [...ACSM_MONGODB_COLLECTIONS].sort());
  assert.ok([...db.collections.values()].every((collection) => collection.indexes.length === 0));
});

test('runtime connection verifies provisioned collections and never changes schema', async () => {
  const db = new FakeDb();
  db.created.push('hcm_episodes', 'hcm_events');
  const hello = { setName: 'rs-acsm', isWritablePrimary: true, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 };
  const client = {
    closed: false, connect: async () => {},
    db: (name) => name === 'admin' ? { command: async () => hello } : db,
    close: async function close() { this.closed = true; },
  };
  const config = { enabled: true, uri: 'mongodb://localhost/?replicaSet=rs-acsm', database: 'acsm_db', appName: 'runtime-test' };
  const connected = await connectAcsmMongo(config, {
    clientFactory: () => client,
    collections: ['hcm_episodes', 'hcm_events'],
    requiredReplicaSet: 'rs-acsm',
    schemaMode: ACSM_MONGODB_SCHEMA_MODES.RUNTIME,
  });
  assert.equal(connected.db, db);
  assert.deepEqual(db.created, ['hcm_episodes', 'hcm_events']);
  assert.deepEqual(db.commands, []);
  assert.ok([...db.collections.values()].every((collection) => collection.indexes.length === 0));
  await connected.close();
});

test('runtime connection fails closed when a required collection is absent', async () => {
  const db = new FakeDb();
  db.created.push('hcm_episodes');
  const hello = { setName: 'rs-acsm', isWritablePrimary: true, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 };
  const client = {
    closed: false, connect: async () => {},
    db: (name) => name === 'admin' ? { command: async () => hello } : db,
    close: async function close() { this.closed = true; },
  };
  await assert.rejects(connectAcsmMongo(
    { enabled: true, uri: 'mongodb://localhost/?replicaSet=rs-acsm', database: 'acsm_db', appName: 'runtime-test' },
    {
      clientFactory: () => client, collections: ['hcm_episodes', 'hcm_events'],
      requiredReplicaSet: 'rs-acsm', schemaMode: ACSM_MONGODB_SCHEMA_MODES.RUNTIME,
    },
  ), /REQUIRED_COLLECTIONS_MISSING:hcm_events/);
  assert.equal(client.closed, true);
  assert.deepEqual(db.commands, []);
});

test('HCM runtime connection requests only its six collections', async () => {
  const db = new FakeDb();
  db.created.push(...HCM_MONGO_COLLECTIONS);
  const hello = { setName: 'rs-acsm', isWritablePrimary: true, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 };
  const client = {
    connect: async () => {},
    db: (name) => name === 'admin' ? { command: async () => hello } : db,
    close: async () => {},
  };
  const selection = loadHcmStorageSelection({
    ACSM_HCM_STORAGE: 'mongodb', ACSM_MONGODB_ENABLED: 'true',
    ACSM_MONGODB_URI: 'mongodb://localhost/?replicaSet=rs-acsm', ACSM_MONGODB_DATABASE: 'acsm_db',
  });
  const connected = await connectHcmMongo(selection, { clientFactory: () => client });
  assert.deepEqual(db.created.sort(), [...HCM_MONGO_COLLECTIONS].sort());
  assert.deepEqual(db.commands, []);
  await connected.close();
});

test('insert is idempotent and rejects same identity with conflicting content', async () => {
  const db = new FakeDb();
  const source = { eventId: 'evt-1', episodeId: 'ep-1', timestamp: '2026-01-01T00:00:00Z', provenance: { source: 'cps' } };
  assert.equal((await insertAcsmIdempotent(db, 'hcm_events', source)).created, true);
  assert.equal((await insertAcsmIdempotent(db, 'hcm_events', source)).created, false);
  assert.equal((await insertAcsmIdempotent(db, 'hcm_events', { provenance: { source: 'cps' }, timestamp: '2026-01-01T00:00:00Z', episodeId: 'ep-1', eventId: 'evt-1' })).created, false);
  await assert.rejects(insertAcsmIdempotent(db, 'hcm_events', { ...source, timestamp: '2026-01-02T00:00:00Z' }), /IDEMPOTENCY_CONFLICT/);
});

test('revision writes use compare-and-set and refuse stale/concurrent replacements', async () => {
  const db = new FakeDb();
  const initial = { episodeId: 'ep-1', revision: 1, status: 'open', events: [] };
  await replaceAcsmRevision(db, 'hcm_episodes', initial, { expectedRevision: 0 });
  const next = { ...initial, revision: 2, status: 'closed' };
  const results = await Promise.allSettled([
    replaceAcsmRevision(db, 'hcm_episodes', next, { expectedRevision: 1 }),
    replaceAcsmRevision(db, 'hcm_episodes', { ...next, status: 'timeout' }, { expectedRevision: 1 }),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  await assert.rejects(replaceAcsmRevision(db, 'hcm_episodes', next, { expectedRevision: 1 }), /REVISION_NOT_ADVANCED|REVISION_CONFLICT/);
});

test('HCM storage selection defaults to JSON and MongoDB requires explicit isolated config', () => {
  assert.equal(loadHcmStorageSelection({}).mode, 'json');
  assert.equal(loadHcmStorageSelection({ ACSM_HCM_STORAGE: 'JSON' }).mode, 'json');
  assert.throws(() => loadHcmStorageSelection({ ACSM_HCM_STORAGE: 'file' }), /INVALID/);
  assert.throws(() => validateHcmStorageSelection(loadHcmStorageSelection({ ACSM_HCM_STORAGE: 'mongodb', ACSM_MONGODB_URI: 'mongodb://localhost' })), /DISABLED/);
  const selection = loadHcmStorageSelection({
    ACSM_HCM_STORAGE: 'mongodb', ACSM_MONGODB_URI: 'mongodb://localhost', ACSM_MONGODB_ENABLED: 'true',
  });
  assert.equal(validateHcmStorageSelection(selection).mode, 'mongodb');
  assert.throws(() => assertSynchronousHcmJsonMode({ ACSM_HCM_STORAGE: 'mongodb', ACSM_MONGODB_URI: 'mongodb://localhost' }), (error) => error.code === 'HCM_MONGODB_ASYNC_ADAPTER_REQUIRED');
  assert.throws(() => validateHcmStorageSelection({ ...selection, mongo: { ...selection.mongo, database: 'cpslai1_db' } }), /ISOLATED/);
});

test('HCM Mongo adapter round-trips local document metadata and rejects stale snapshots', async () => {
  const db = new FakeDb();
  const client = { startSession: () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} }) };
  db.collection('hcm_episodes').documents.set('ep-1', { _id: 'ep-1', episodeId: 'ep-1', targetCps: 'cpslai1', status: 'open', contextSnapshot: { provenance: 'original' }, _acsmRevision: 1, _acsmOrder: 0 });
  db.collection('hcm_knowledge').documents.set('k-1', { _id: 'k-1', knowledgeId: 'k-1', cpsId: 'cpslai1', source: 'learning', originalKnowledge: { prediction: { state: 'generated' } }, provenance: { physical: true }, episodeId: null, _acsmRevision: 1, _acsmOrder: 0 });
  const adapter = createHcmMongoPersistence({ db, client, now: () => new Date('2026-03-01T00:00:00Z') });
  const stale = await adapter.loadLocalStore();
  const current = await adapter.loadLocalStore();
  current.knowledgeItems[0].humanCuration = { status: 'ANNOTATED', comment: 'reviewed', contributor: { subject: 'operator' } };
  current.events.push({ eventId: 'ev-1', episodeId: 'ep-1', eventType: 'human_observation', content: { provenance: { origin: 'operator' } } });
  await adapter.saveLocalStore(current);
  const persisted = await adapter.loadLocalStore();
  assert.equal(persisted.knowledgeItems[0].provenance.physical, true);
  assert.equal(persisted.knowledgeItems[0].humanCuration.contributor.subject, 'operator');
  assert.equal(persisted.events[0].eventId, 'ev-1');
  await assert.rejects(adapter.saveLocalStore(stale), (error) => error.code === 'HCM_MONGODB_CONCURRENT_UPDATE');
});

test('Mongo HCM association preserves explicit same-CPS/open-episode eligibility and is idempotent', async () => {
  const db = new FakeDb();
  const client = { startSession: () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} }) };
  db.collection('hcm_episodes').documents.set('ep-open', { _id: 'ep-open', episodeId: 'ep-open', targetCps: 'cpslai1', status: 'open' });
  db.collection('hcm_episodes').documents.set('ep-closed', { _id: 'ep-closed', episodeId: 'ep-closed', targetCps: 'cpslai1', status: 'closed' });
  db.collection('hcm_knowledge').documents.set('k-learning', { _id: 'k-learning', knowledgeId: 'k-learning', cpsId: 'cpslai1', source: 'learning', originalKnowledge: { learning: { value: 1 } }, provenance: { source: 'CPS-LAI-01' }, episodeId: null });
  db.collection('hcm_knowledge').documents.set('k-other-cps', { _id: 'k-other-cps', knowledgeId: 'k-other-cps', cpsId: 'cpslai2', source: 'reasoning', originalKnowledge: {}, episodeId: null });
  const adapter = createHcmMongoPersistence({ db, client, now: () => new Date('2026-04-01T00:00:00Z') });
  const associated = await adapter.associateKnowledge('k-learning', 'ep-open');
  assert.equal(associated.knowledgeItem.episodeId, 'ep-open');
  assert.equal(associated.knowledgeItem.provenance.source, 'CPS-LAI-01');
  assert.equal((await adapter.associateKnowledge('k-learning', 'ep-open')).reused, true);
  await assert.rejects(adapter.associateKnowledge('k-learning', 'ep-closed'), (error) => error.code === 'HCM_EPISODE_NOT_OPEN');
  await assert.rejects(adapter.associateKnowledge('k-other-cps', 'ep-open'), (error) => error.code === 'HCM_CPS_MISMATCH');
});

test('systemic HCM adapter only stores finalized eligible projections and keeps revision history', async () => {
  const db = new FakeDb();
  const adapter = createHcmMongoPersistence({ db, now: () => new Date('2026-05-01T00:00:00Z') });
  const projection = {
    identity: { cpsId: 'cpslai1', episodeId: 'ep-1', knowledgeId: 'k-1' },
    origin: { episodeStatus: 'closed', knowledgeSource: 'reasoning' },
    provenance: { origin: 'physical sensor' }, human: { decisions: [{ decisionId: 'd-1' }] }, effectiveness: { effectivenessId: 'fx-1' },
  };
  assert.equal((await adapter.upsertSystemicProjection(projection)).record.revision, 1);
  assert.equal((await adapter.upsertSystemicProjection(projection)).changed, false);
  await assert.rejects(adapter.upsertSystemicProjection({ ...projection, origin: { ...projection.origin, episodeStatus: 'open' } }), (error) => error.code === 'HCM_EPISODE_NOT_FINALIZED');
  const changed = await adapter.upsertSystemicProjection({ ...projection, provenance: { origin: 'updated physical evidence' } });
  assert.equal(changed.record.revision, 2);
  assert.equal(changed.record.history.length, 2);
  const listed = await adapter.listSystemicKnowledge({ cpsId: 'cpslai1' });
  assert.equal(listed[0].projection.human.decisions[0].decisionId, 'd-1');
  assert.equal((await adapter.readSystemicStore()).records.length, 1);
});
