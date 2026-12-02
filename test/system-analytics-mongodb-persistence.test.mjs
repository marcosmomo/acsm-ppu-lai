import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { loadConfig, validateConfig } from '../services/acsm-system-analytics/config.js';
import { AcsmOperationalReadModel } from '../lib/acsm/operationalReadModel.mjs';
import { SystemAnalyticsService } from '../services/acsm-system-analytics/service.js';
import { startSystemAnalyticsConsumer } from '../services/acsm-system-analytics/consumer.js';
import {
  connectSystemAnalyticsMongo,
  MongoAnalyticsStore,
  MongoReadModelStore,
  SYSTEM_ANALYTICS_MONGO_COLLECTIONS,
} from '../services/acsm-system-analytics/mongodbStore.mjs';

class DuplicateKeyError extends Error { constructor() { super('duplicate'); this.code = 11000; } }

class FakeCollection {
  documents = new Map();
  async findOne(filter) { return structuredClone(this.documents.get(filter._id) || null); }
  find(filter = {}) {
    const rows = [...this.documents.values()].filter((document) => Object.entries(filter).every(([key, value]) => {
      if (key === '_id' && value && typeof value === 'object' && '$ne' in value) return document._id !== value.$ne;
      return document[key] === value;
    }));
    return { toArray: async () => structuredClone(rows) };
  }
  async insertOne(document) {
    if (this.documents.has(document._id)) throw new DuplicateKeyError();
    this.documents.set(document._id, structuredClone(document));
    return { acknowledged: true };
  }
  async replaceOne(filter, replacement, options = {}) {
    const existing = this.documents.get(filter._id);
    if (existing && Object.entries(filter).every(([key, value]) => existing[key] === value)) {
      this.documents.set(replacement._id, structuredClone(replacement));
      return { matchedCount: 1, upsertedCount: 0 };
    }
    if (!existing && options.upsert) {
      this.documents.set(replacement._id, structuredClone(replacement));
      return { matchedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, upsertedCount: 0 };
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
}

const clientFor = (db, hello = { setName: 'rs-analytics-test', isWritablePrimary: true, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 }) => ({
  closed: false,
  async connect() {},
  db(name) { return name === 'admin' ? { command: async () => hello } : db; },
  startSession() { return { withTransaction: async (callback) => callback({}), endSession: async () => {} }; },
  async close() { this.closed = true; },
});

const mongoEnv = (extra = {}) => ({
  ACSM_SYSTEM_ANALYTICS_ENABLED: 'true',
  ACSM_SYSTEM_ANALYTICS_MQTT_URL: 'mqtt://test',
  ACSM_SYSTEM_ANALYTICS_STORAGE: 'mongodb',
  ACSM_MONGODB_ENABLED: 'true',
  ACSM_MONGODB_URI: 'mongodb://127.0.0.1:27017',
  ACSM_MONGODB_DATABASE: 'acsm_ppu_lai_db',
  ...extra,
});

test('storage defaults to JSON; Mongo mode requires the isolated local ACSM-PPU-LAI database', () => {
  assert.equal(loadConfig({}).storage, 'json');
  assert.doesNotThrow(() => validateConfig(loadConfig({
    ACSM_SYSTEM_ANALYTICS_ENABLED: 'true', ACSM_SYSTEM_ANALYTICS_MQTT_URL: 'mqtt://test',
  })));
  assert.equal(validateConfig(loadConfig(mongoEnv())).storage, 'mongodb');
  assert.throws(() => validateConfig(loadConfig(mongoEnv({ ACSM_MONGODB_DATABASE: 'cpslai2_db' }))), /ISOLATED|MUST_BE_ACSM_PPU_LAI_DB/);
  assert.throws(() => validateConfig(loadConfig(mongoEnv({ ACSM_MONGODB_URI: 'mongodb://localhost:27018' }))), /LOOPBACK_REQUIRED/);
  assert.throws(() => validateConfig(loadConfig(mongoEnv({ ACSM_MONGODB_URI: 'mongodb://localhost:27017/cpslai1_db' }))), /DATABASE_MISMATCH/);
  assert.throws(() => validateConfig(loadConfig(mongoEnv({ ACSM_MONGODB_ENABLED: 'false' }))), /MONGODB_DISABLED/);
  assert.throws(() => loadConfig({ ACSM_SYSTEM_ANALYTICS_STORAGE: 'file' }), /STORAGE_INVALID/);
});

test('Mongo runtime connection requires a pre-provisioned system collection and supports standalone MongoDB', async () => {
  const db = new FakeDb(); const client = clientFor(db);
  db.created.push(...SYSTEM_ANALYTICS_MONGO_COLLECTIONS);
  const connected = await connectSystemAnalyticsMongo(loadConfig(mongoEnv()).mongo, {
    clientFactory: () => client,
  });
  assert.deepEqual(db.created.sort(), [...SYSTEM_ANALYTICS_MONGO_COLLECTIONS].sort());
  assert.deepEqual(db.commands, []);
  assert.equal(connected.db, db);
  await connected.close();
  assert.equal(client.closed, true);

  const wrongDb = new FakeDb(); const wrongClient = clientFor(wrongDb);
  await assert.rejects(connectSystemAnalyticsMongo(loadConfig(mongoEnv()).mongo, { clientFactory: () => wrongClient }), /Missing pre-provisioned system collections/);
  assert.deepEqual(wrongDb.created, []);
  assert.equal(wrongClient.closed, true);
});

test('read model atomically persists a standalone-safe state document, recovers, and rejects stale writers', async () => {
  const db = new FakeDb(); const client = clientFor(db);
  const first = new MongoReadModelStore({ db, client });
  assert.equal(await first.load(), null);
  const state = {
    registry: { cpslai1: { cpsId: 'cpslai1' }, cpslai2: { cpsId: 'cpslai2' } },
    playStates: { cpslai1: 'play', cpslai2: null },
    oeeState: { cpslai1: { oee: 0.8 } },
    temporal: { cpslai1: { oee: 100 } },
    lifecycleEligibility: { cpslai1: { eligible: true } },
    knowledgeStore: {
      cps: { cpslai1: { cpsId: 'cpslai1', history: [{ ts: 100 }] }, cpslai2: { cpsId: 'cpslai2', history: [] } },
      system: { snapshots: [{ timestamp: 100 }, { timestamp: 200 }], learningHistory: [{ ts: 150 }] },
    },
  };
  await first.save(state);
  assert.deepEqual([...db.collection('system_analytics_state').documents.keys()], ['acsm-read-model']);
  const recoveredStore = new MongoReadModelStore({ db, client });
  assert.deepEqual(await recoveredStore.load(), state);
  const staleStore = new MongoReadModelStore({ db, client });
  await staleStore.load();
  const next = structuredClone(state);
  next.registry.cpslai1.operationalState = 'running';
  next.knowledgeStore.system.snapshots.push({ timestamp: 300 });
  await recoveredStore.save(next);
  await assert.rejects(staleStore.save(state), (error) => error.code === 'ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE');
  const final = new MongoReadModelStore({ db, client });
  assert.deepEqual(await final.load(), next);
  assert.deepEqual(db.collection('system_analytics_state').documents.get('acsm-read-model').state.knowledgeStore.cps.cpslai2, state.knowledgeStore.cps.cpslai2);
  assert.deepEqual(db.collection('system_analytics_state').documents.get('acsm-read-model').state.knowledgeStore.system.snapshots, next.knowledgeStore.system.snapshots);
});

test('analytics result and idempotency keys survive restart and compare-and-set prevents concurrent overwrite', async () => {
  const db = new FakeDb(); const client = clientFor(db);
  const first = new MongoAnalyticsStore({ db, client });
  assert.equal(await first.load(), null);
  await first.save({ latest: { calculatedAt: '2026-10-26T12:00:00Z', analytics: { cpsCount: 2 } }, processedKeys: ['evt-1', 'evt-1'] });
  assert.deepEqual(first.current().processedKeys, ['evt-1']);
  const recovered = new MongoAnalyticsStore({ db, client });
  assert.deepEqual(await recovered.load(), first.current());
  const stale = new MongoAnalyticsStore({ db, client });
  await stale.load();
  await recovered.save({ latest: { calculatedAt: '2026-10-26T12:01:00Z' }, processedKeys: ['evt-1', 'evt-2'] });
  await assert.rejects(stale.save({ latest: { calculatedAt: 'stale' }, processedKeys: [] }), (error) => error.code === 'ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE');
  assert.deepEqual(new MongoAnalyticsStore({ db, client }).current(), null);
  const latest = new MongoAnalyticsStore({ db, client });
  await latest.load();
  assert.deepEqual(latest.current().processedKeys, ['evt-1', 'evt-2']);
  assert.equal(db.collection('system_analytics_state').documents.get('acsm-system-analytics-latest').revision, 2);
});

test('SystemAnalyticsService resumes its Mongo-backed read model and suppresses a redelivered message after restart', async () => {
  const db = new FakeDb(); const client = clientFor(db);
  const activeAcsm = { id: 'acsm1', managedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'], allowedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'] };
  const firstReadModel = new AcsmOperationalReadModel({ activeAcsm, persistence: new MongoReadModelStore({ db, client }), now: () => 1000 });
  const firstService = new SystemAnalyticsService({ readModel: firstReadModel, resultStore: new MongoAnalyticsStore({ db, client }), now: () => new Date('2026-10-26T12:00:00Z') });
  await firstService.recover();
  await firstReadModel.registerCps({ cpsId: 'cpslai1' });
  const message = { topic: 'cpslai1/oee', payload: { cpsId: 'cpslai1', eventId: 'oee-1', timestamp: 1200, oee: 0.8 } };
  assert.equal((await firstService.accept(message)).accepted, true);

  const restartedReadModel = new AcsmOperationalReadModel({ activeAcsm, persistence: new MongoReadModelStore({ db, client }), now: () => 2000 });
  const restartedService = new SystemAnalyticsService({ readModel: restartedReadModel, resultStore: new MongoAnalyticsStore({ db, client }), now: () => new Date('2026-10-26T12:01:00Z') });
  await restartedService.recover();
  assert.equal(restartedReadModel.inputs().oeeState.cpslai1.oee, 0.8);
  assert.deepEqual(await restartedService.accept(message), { accepted: false, duplicate: true });
});

test('consumer selects Mongo stores explicitly without loading JSON stores', async () => {
  class Client extends EventEmitter { end(_force, _options, callback) { callback(); } }
  const db = new FakeDb(); db.created.push(...SYSTEM_ANALYTICS_MONGO_COLLECTIONS);
  const mongoClient = clientFor(db); const mongo = await connectSystemAnalyticsMongo(loadConfig(mongoEnv()).mongo, { clientFactory: () => mongoClient });
  const runtime = await startSystemAnalyticsConsumer(loadConfig(mongoEnv()), {
    activeAcsm: { id: 'acsm1', managedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'], allowedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'] },
    mongoConnection: mongo,
    listPpuOutboxEvents: () => [],
    mqttConnect: () => new Client(),
  });
  assert.ok(runtime.readModel.persistence instanceof MongoReadModelStore);
  assert.deepEqual(runtime.service.resultStore, mongo.analyticsStore);
  assert.ok(db.collection('system_analytics_state').documents.has('acsm-system-analytics-latest'));
  await runtime.close();
  assert.equal(mongoClient.closed, true);
});
