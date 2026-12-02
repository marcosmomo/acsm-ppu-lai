import { createHash as sha256 } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  ACSM_MONGODB_SCHEMA_MODES,
  connectAcsmMongo,
  insertAcsmIdempotent,
  loadAcsmMongoConfig,
  prepareAcsmDocument,
  replaceAcsmRevision,
  validateAcsmMongoConfig,
} from './mongodbPersistence.mjs';

export const HCM_MONGO_COLLECTIONS = Object.freeze([
  'hcm_episodes',
  'hcm_events',
  'hcm_knowledge',
  'hcm_decisions',
  'hcm_effectiveness',
  'hcm_level2_projections',
]);

const LOCAL_COLLECTIONS = Object.freeze({
  episodes: ['hcm_episodes', 'episodeId'],
  events: ['hcm_events', 'eventId'],
  decisions: ['hcm_decisions', 'decisionId'],
  effectiveness: ['hcm_effectiveness', 'effectivenessId'],
  knowledgeItems: ['hcm_knowledge', 'knowledgeId'],
});
const ASSOCIATABLE_SOURCES = new Set(['level1', 'learning', 'reasoning']);
const clone = (value) => structuredClone(value);
const normalizeCpsId = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};
const withoutMongoMetadata = (document) => {
  const { _id, _acsmRevision, _acsmOrder, ...value } = document;
  return value;
};
const repositoryError = (message, status = 503, code = 'HCM_MONGODB_UNAVAILABLE') => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

export function loadHcmStorageSelection(env = process.env) {
  const requested = String(env.ACSM_HCM_STORAGE || 'json').trim().toLowerCase();
  if (!['json', 'mongodb'].includes(requested)) throw new Error('ACSM_HCM_STORAGE_INVALID');
  return Object.freeze({ mode: requested, mongo: requested === 'mongodb' ? loadAcsmMongoConfig(env) : null });
}

export function validateHcmStorageSelection(selection) {
  if (!selection || !['json', 'mongodb'].includes(selection.mode)) throw new Error('ACSM_HCM_STORAGE_INVALID');
  if (selection.mode === 'mongodb') validateAcsmMongoConfig(selection.mongo);
  return selection;
}

/** Protect the synchronous legacy services from silently writing JSON in Mongo mode. */
export function assertSynchronousHcmJsonMode(env = process.env) {
  const mode = String(env.ACSM_HCM_STORAGE || 'json').trim().toLowerCase();
  if (mode !== 'json') {
    if (mode !== 'mongodb') throw new Error('ACSM_HCM_STORAGE_INVALID');
    throw repositoryError('MongoDB HCM is selected, but the legacy synchronous HCM service is not a MongoDB writer. Use the async adapter or keep ACSM_HCM_STORAGE=json.', 503, 'HCM_MONGODB_ASYNC_ADAPTER_REQUIRED');
  }
}

/**
 * The driver is already installed under the existing CPS Mongo package. Only
 * its MongoClient implementation is reused; database/credentials are ACSM's.
 */
export async function loadInstalledAcsmMongoClientFactory() {
  const require = createRequire(path.join(
    process.cwd(), 'services', 'cps-lai-01-mongodb', 'package.json',
  ));
  const { MongoClient } = require('mongodb');
  if (!MongoClient) throw new Error('ACSM_MONGODB_DRIVER_UNAVAILABLE');
  return (uri, options) => new MongoClient(uri, options);
}

export async function connectHcmMongo(selection, { clientFactory } = {}) {
  validateHcmStorageSelection(selection);
  if (selection.mode !== 'mongodb') throw new Error('ACSM_HCM_MONGODB_NOT_SELECTED');
  const factory = clientFactory || await loadInstalledAcsmMongoClientFactory();
  let replicaSet;
  try { replicaSet = new URL(selection.mongo.uri).searchParams.get('replicaSet'); }
  catch { throw new Error('ACSM_MONGODB_REPLICA_SET_URI_REQUIRED'); }
  if (!replicaSet) throw new Error('ACSM_MONGODB_REPLICA_SET_URI_REQUIRED');
  return connectAcsmMongo({ ...selection.mongo, enabled: true }, {
    clientFactory: factory,
    collections: HCM_MONGO_COLLECTIONS,
    requiredReplicaSet: replicaSet,
    schemaMode: ACSM_MONGODB_SCHEMA_MODES.RUNTIME,
  });
}

/** Async HCM document repositories; constructing them does not connect. */
export function createHcmMongoPersistence({ db, client, now = () => new Date() } = {}) {
  if (!db) throw new Error('ACSM_HCM_MONGODB_DATABASE_HANDLE_REQUIRED');
  const snapshots = new WeakMap();

  const loadLocalStore = async () => {
    if (typeof client?.startSession !== 'function') throw repositoryError('Consistent HCM MongoDB snapshots require client session transactions.', 503, 'HCM_MONGODB_TRANSACTIONS_REQUIRED');
    const store = {};
    const tokens = {};
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        for (const [key, [collection]] of Object.entries(LOCAL_COLLECTIONS)) {
          const documents = await db.collection(collection).find({}, { session }).toArray();
          const ordered = [...documents].sort((a, b) => Number(a._acsmOrder ?? 0) - Number(b._acsmOrder ?? 0));
          store[key] = ordered.map(withoutMongoMetadata);
          tokens[key] = ordered.map((document) => ({
            id: String(document._id), revision: Number(document._acsmRevision || 1), hasTechnicalRevision: document._acsmRevision !== undefined,
            order: Number(document._acsmOrder ?? 0),
            value: withoutMongoMetadata(document),
          })).sort((a, b) => a.id.localeCompare(b.id));
        }
      }, { readConcern: { level: 'snapshot' }, readPreference: 'primary' });
    } finally {
      await session.endSession();
    }
    snapshots.set(store, stableStringify(tokens));
    return store;
  };

  const saveLocalStore = async (store) => {
    const expected = snapshots.get(store);
    if (expected === undefined) throw repositoryError('HCM MongoDB writes require a store snapshot loaded by this adapter.', 409, 'HCM_MONGODB_SNAPSHOT_REQUIRED');
    if (typeof client?.startSession !== 'function') throw repositoryError('HCM MongoDB multi-document writes require client session transactions.', 503, 'HCM_MONGODB_TRANSACTIONS_REQUIRED');

    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        const actualTokens = {};
        for (const [key, [collection]] of Object.entries(LOCAL_COLLECTIONS)) {
          const current = await db.collection(collection).find({}, { session }).toArray();
          actualTokens[key] = current.map((document) => ({
            id: String(document._id), revision: Number(document._acsmRevision || 1), hasTechnicalRevision: document._acsmRevision !== undefined,
            order: Number(document._acsmOrder ?? 0),
            value: withoutMongoMetadata(document),
          })).sort((a, b) => a.id.localeCompare(b.id));
        }
        if (stableStringify(actualTokens) !== expected) {
          throw repositoryError('HCM changed since this snapshot was read; reload before retrying.', 409, 'HCM_MONGODB_CONCURRENT_UPDATE');
        }

        for (const [key, [collection, idField]] of Object.entries(LOCAL_COLLECTIONS)) {
          const target = db.collection(collection);
          const currentById = new Map(actualTokens[key].map((entry) => [entry.id, entry]));
          const desired = Array.isArray(store[key]) ? store[key] : [];
          const desiredIds = new Set(desired.map((document) => String(document?.[idField] || '')));
          if (actualTokens[key].some((entry) => !desiredIds.has(entry.id))) {
            throw repositoryError('HCM history removal is not supported by the MongoDB adapter.', 409, 'HCM_MONGODB_DELETE_FORBIDDEN');
          }
          for (const source of desired) {
            const prepared = prepareAcsmDocument(collection, source);
            const existing = currentById.get(prepared._id);
            if (!existing) {
              await target.insertOne({ ...prepared, _acsmRevision: 1, _acsmOrder: desired.indexOf(source) }, { session });
              continue;
            }
            const requestedOrder = desired.indexOf(source);
            if (stableStringify(existing.value) === stableStringify(source) && existing.order === requestedOrder) continue;
            const replacement = { ...prepared, _acsmRevision: existing.revision + 1, _acsmOrder: requestedOrder };
            const revisionFilter = !existing.hasTechnicalRevision
              ? { _id: prepared._id, _acsmRevision: { $exists: false } }
              : { _id: prepared._id, _acsmRevision: existing.revision };
            const result = await target.replaceOne(
              revisionFilter, replacement, { session },
            );
            if (result.matchedCount !== 1) {
              throw repositoryError('Concurrent HCM document update detected.', 409, 'HCM_MONGODB_CONCURRENT_UPDATE');
            }
          }
        }
      });
      const saved = await loadLocalStore();
      for (const key of Object.keys(LOCAL_COLLECTIONS)) store[key] = saved[key];
      snapshots.set(store, snapshots.get(saved));
      return clone(store);
    } finally {
      await session.endSession();
    }
  };

  const readSystemicStore = async () => {
    const records = await db.collection('hcm_level2_projections').find({}).toArray();
    const ordered = [...records].sort((a, b) => {
      const left = Number.isInteger(a._acsmOrder) ? a._acsmOrder : Number.POSITIVE_INFINITY;
      const right = Number.isInteger(b._acsmOrder) ? b._acsmOrder : Number.POSITIVE_INFINITY;
      return left - right || Date.parse(a.lastSeenAt || '') - Date.parse(b.lastSeenAt || '') || String(a.recordId).localeCompare(String(b.recordId));
    });
    return { schemaVersion: '1.0', records: ordered.map(withoutMongoMetadata) };
  };

  const associateKnowledge = async (knowledgeId, episodeId) => {
    if (typeof client?.startSession !== 'function') throw repositoryError('HCM association requires MongoDB transactions.', 503, 'HCM_MONGODB_TRANSACTIONS_REQUIRED');
    const session = client.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const knowledgeCollection = db.collection('hcm_knowledge');
        const episodeCollection = db.collection('hcm_episodes');
        const item = await knowledgeCollection.findOne({ _id: String(knowledgeId) }, { session });
        if (!item) throw repositoryError('Knowledge item not found.', 404, 'HCM_KNOWLEDGE_NOT_FOUND');
        const episode = await episodeCollection.findOne({ _id: String(episodeId) }, { session });
        if (!episode) throw repositoryError('A valid episodeId is required to associate HCM knowledge.', 404, 'HCM_EPISODE_NOT_FOUND');
        const currentAssociation = withoutMongoMetadata(item).episodeId;
        if (String(episode.status).toLowerCase() !== 'open') throw repositoryError('Knowledge can only be associated with an open HCM episode.', 409, 'HCM_EPISODE_NOT_OPEN');
        if (normalizeCpsId(episode.targetCps || episode.cpsId) !== normalizeCpsId(item.cpsId)) {
          throw repositoryError('Knowledge and episode must belong to the same CPS.', 409, 'HCM_CPS_MISMATCH');
        }
        if (!ASSOCIATABLE_SOURCES.has(String(item.source || '').toLowerCase())) throw repositoryError('Knowledge source cannot be associated with an HCM episode.', 422, 'HCM_KNOWLEDGE_SOURCE_NOT_ASSOCIATABLE');
        if (currentAssociation === String(episodeId)) {
          result = { knowledgeItem: withoutMongoMetadata(item), episode: withoutMongoMetadata(episode), reused: true };
          return;
        }
        if (currentAssociation) throw repositoryError('Knowledge is already associated with another HCM episode.', 409, 'HCM_KNOWLEDGE_ALREADY_ASSOCIATED');
        const associated = { ...withoutMongoMetadata(item), episodeId: String(episodeId), associatedAt: now().toISOString() };
        const revisionFilter = item._acsmRevision === undefined
          ? { _id: String(knowledgeId), _acsmRevision: { $exists: false } }
          : { _id: String(knowledgeId), _acsmRevision: item._acsmRevision };
        const update = await knowledgeCollection.replaceOne(revisionFilter, {
          ...prepareAcsmDocument('hcm_knowledge', associated),
          _acsmRevision: Number(item._acsmRevision || 1) + 1,
          _acsmOrder: Number(item._acsmOrder || 0),
        }, { session });
        if (update.matchedCount !== 1) throw repositoryError('Knowledge was concurrently updated.', 409, 'HCM_MONGODB_CONCURRENT_UPDATE');
        result = { knowledgeItem: associated, episode: withoutMongoMetadata(episode), reused: false };
      });
      return result;
    } finally {
      await session.endSession();
    }
  };

  const upsertSystemicProjection = async (projection) => {
    const identity = projection?.identity || {};
    if (!['cpslai1', 'cpslai2', 'cpslai3'].includes(identity.cpsId) || !identity.episodeId || !identity.knowledgeId) {
      throw repositoryError('Systemic HCM projection identity is invalid.', 400, 'HCM_MONGODB_PROJECTION_IDENTITY_INVALID');
    }
    const recordId = `${identity.cpsId}:${identity.episodeId}:${identity.knowledgeId}`;
    if (!['closed', 'timeout'].includes(String(projection?.origin?.episodeStatus || '').toLowerCase())) {
      throw repositoryError('Only projections from finalized HCM episodes can be persisted.', 409, 'HCM_EPISODE_NOT_FINALIZED');
    }
    if (!ASSOCIATABLE_SOURCES.has(String(projection?.origin?.knowledgeSource || '').toLowerCase())) {
      throw repositoryError('Only explicitly associatable HCM knowledge can be projected.', 422, 'HCM_KNOWLEDGE_SOURCE_NOT_ASSOCIATABLE');
    }
    if (projection.recordId && projection.recordId !== recordId) throw repositoryError('Systemic HCM projection ID mismatch.', 400, 'HCM_MONGODB_PROJECTION_ID_MISMATCH');
    const signature = sha256('sha256').update(stableStringify(projection)).digest('hex');
    const target = db.collection('hcm_level2_projections');
    const existing = await target.findOne({ _id: recordId });
    const timestamp = now().toISOString();
    if (!existing) {
      const record = {
        recordId, identity: clone(identity), revision: 1, signature,
        firstSeenAt: timestamp, lastSeenAt: timestamp, projection: clone(projection),
        history: [{ revision: 1, signature, recordedAt: timestamp, projection: clone(projection) }],
      };
      try {
        await insertAcsmIdempotent(db, 'hcm_level2_projections', record);
        return { record, created: true, changed: true };
      } catch (error) {
        if (error?.code !== 11000 && error?.message !== 'ACSM_MONGODB_IDEMPOTENCY_CONFLICT') throw error;
        return upsertSystemicProjection(projection);
      }
    }
    const prior = withoutMongoMetadata(existing);
    if (prior.signature === signature) return { record: prior, created: false, changed: false };
    const revision = Number(prior.revision || 0) + 1;
    const record = {
      ...prior, revision, signature, lastSeenAt: timestamp, projection: clone(projection),
      history: [...(Array.isArray(prior.history) ? prior.history : []), { revision, signature, recordedAt: timestamp, projection: clone(projection) }],
    };
    await replaceAcsmRevision(db, 'hcm_level2_projections', record, { expectedRevision: prior.revision });
    return { record, created: false, changed: true };
  };

  const listSystemicKnowledge = async ({ cpsId = 'cpslai1', limit = 100 } = {}) => {
    const normalized = String(cpsId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const bounded = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 500) : 100;
    const query = normalized === 'all' ? {} : { 'identity.cpsId': normalized };
    const records = await db.collection('hcm_level2_projections').find(query).toArray();
    return records.map(withoutMongoMetadata)
      .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)).slice(0, bounded);
  };

  return Object.freeze({
    mode: 'mongodb', loadLocalStore, saveLocalStore, associateKnowledge,
    readSystemicStore, upsertSystemicProjection, listSystemicKnowledge,
  });
}
