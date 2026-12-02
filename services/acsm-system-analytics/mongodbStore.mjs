import { loadInstalledAcsmMongoClientFactory } from '../../lib/acsm/hcmMongoPersistence.mjs';
import { MANAGED_CPS_IDS } from './contracts.js';

export const SYSTEM_ANALYTICS_MONGO_COLLECTIONS = Object.freeze(['system_analytics_state']);

const READ_MODEL_ID = 'acsm-read-model';
const RESULT_ID = 'acsm-system-analytics-latest';
const MANAGED_CPS = new Set(MANAGED_CPS_IDS);
const clone = (value) => structuredClone(value);
const storeError = (code, message) => Object.assign(new Error(message), { code });

/** Single-document CAS persistence works on the local standalone MongoDB too. */
export class MongoReadModelStore {
  constructor({ db, client } = {}) {
    this.db = db;
    this.client = client;
    this.revision = null;
    if (!db) throw new TypeError('MongoReadModelStore requires db.');
  }

  async load() {
    const document = await this.db.collection('system_analytics_state').findOne({ _id: READ_MODEL_ID });
    this.revision = document?.revision ?? null;
    return document ? clone(document.state) : null;
  }

  async save(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_STATE_INVALID', 'Read model state must be an object.');
    const expectedRevision = this.revision;
    const revision = (expectedRevision || 0) + 1;
    const cpsIds = [...new Set([...Object.keys(state.registry || {}), ...Object.keys(state.knowledgeStore?.cps || {})])].sort();
    if (cpsIds.some((cpsId) => !MANAGED_CPS.has(cpsId))) {
      throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_CPS_IDENTITY_INVALID', 'Read model contains a CPS outside the managed ACSM set.');
    }
    const document = { _id: READ_MODEL_ID, revision, state: clone(state), updatedAt: new Date() };
    if (Buffer.byteLength(JSON.stringify(document), 'utf8') > 15 * 1024 * 1024) {
      throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_STATE_TOO_LARGE', 'Read model exceeds the safe single-document size limit.');
    }
    const collection = this.db.collection('system_analytics_state');
    try {
      if (expectedRevision === null) await collection.insertOne(document);
      else {
        const result = await collection.replaceOne({ _id: READ_MODEL_ID, revision: expectedRevision }, document);
        if (result.matchedCount !== 1) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE', 'Read model changed since it was loaded.');
      }
      this.revision = revision;
    } catch (error) {
      if (error.code === 11000) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE', 'Read model was concurrently initialized.');
      throw error;
    }
  }
}

/** Mongo persistence for the SystemAnalyticsService load/save/current contract. */
export class MongoAnalyticsStore {
  constructor({ db, client } = {}) {
    this.db = db;
    this.client = client;
    this.revision = null;
    this.value = null;
    if (!db || !client) throw new TypeError('MongoAnalyticsStore requires db and client.');
  }

  async load() {
    const document = await this.db.collection('system_analytics_state').findOne({ _id: RESULT_ID });
    this.revision = document?.revision ?? null;
    this.value = document ? { latest: clone(document.latest), processedKeys: clone(document.processedKeys || []) } : null;
    return clone(this.value);
  }

  async save(value) {
    if (!value || typeof value !== 'object' || !Array.isArray(value.processedKeys)) {
      throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_RESULT_INVALID', 'Analytics result must include processedKeys.');
    }
    const expectedRevision = this.revision;
    const revision = (expectedRevision || 0) + 1;
    const document = {
      _id: RESULT_ID, stateId: RESULT_ID, revision,
      latest: clone(value.latest ?? null),
      processedKeys: [...new Set(value.processedKeys.map(String))],
      updatedAt: new Date().toISOString(),
    };
    const collection = this.db.collection('system_analytics_state');
    try {
      if (expectedRevision === null) await collection.insertOne(document);
      else {
        const result = await collection.replaceOne({ _id: RESULT_ID, revision: expectedRevision }, document);
        if (result.matchedCount !== 1) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE', 'Analytics state changed since it was loaded.');
      }
    } catch (error) {
      if (error.code === 11000) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_CONCURRENT_UPDATE', 'Analytics state was concurrently initialized.');
      throw error;
    }
    this.revision = revision;
    this.value = { latest: clone(document.latest), processedKeys: clone(document.processedKeys) };
    return clone(this.value);
  }

  current() { return clone(this.value); }
}

export async function connectSystemAnalyticsMongo(config, { clientFactory } = {}) {
  const factory = clientFactory || await loadInstalledAcsmMongoClientFactory();
  const options = { appName: config.appName || 'acsm-system-analytics' };
  if (config.username) options.auth = { username: config.username, password: config.password };
  const client = factory(config.uri, options);
  await client.connect();
  try {
    const db = client.db(config.database);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
    const missing = SYSTEM_ANALYTICS_MONGO_COLLECTIONS.filter((name) => !existing.has(name));
    if (missing.length) throw storeError('ACSM_SYSTEM_ANALYTICS_MONGODB_COLLECTIONS_MISSING', `Missing pre-provisioned system collections: ${missing.join(',')}.`);
    return Object.freeze({
      client, db, close: () => client.close(),
      readModelStore: new MongoReadModelStore({ db, client }),
      analyticsStore: new MongoAnalyticsStore({ db, client }),
    });
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}
