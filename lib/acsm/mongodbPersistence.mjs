/**
 * Inactive-by-default persistence foundation for the ACSM database.
 * No connection or filesystem work occurs when this module is imported.
 */

export const ACSM_MONGODB_COLLECTIONS = Object.freeze([
  'hcm_episodes',
  'hcm_events',
  'hcm_knowledge',
  'hcm_decisions',
  'hcm_effectiveness',
  'hcm_level2_projections',
  'governance_profiles',
  'governance_history',
  'governance_pending_actions',
  'ppu_outbox',
  'cognitive_ingestion_queue',
  'cps_operational_state',
  'system_analytics_history',
  'system_analytics_state',
]);

const ID_FIELDS = Object.freeze({
  hcm_episodes: 'episodeId',
  hcm_events: 'eventId',
  hcm_knowledge: 'knowledgeId',
  hcm_decisions: 'decisionId',
  hcm_effectiveness: 'effectivenessId',
  hcm_level2_projections: 'recordId',
  governance_profiles: 'profileId',
  governance_history: 'id',
  governance_pending_actions: 'actionId',
  ppu_outbox: 'eventId',
  cognitive_ingestion_queue: 'dedupeKey',
  cps_operational_state: 'cpsId',
  system_analytics_history: null,
  system_analytics_state: 'stateId',
});

// Mongo's built-in _id index is the only unique index prepared here. These
// identities are present in the current contracts; historical fields such as
// timestamps, CPS IDs, correlations and revisions are deliberately not unique.
export const ACSM_MONGODB_INDEXES = Object.freeze(
  Object.fromEntries(ACSM_MONGODB_COLLECTIONS.map((name) => [name, Object.freeze([])])),
);

export const ACSM_MONGODB_SCHEMA_MODES = Object.freeze({
  ADMINISTRATIVE: 'administrative',
  RUNTIME: 'runtime',
});

const CPS_DATABASES = new Set(['cpslai1_db', 'cpslai2_db', 'cpslai3_db']);
const enabled = (value) => String(value ?? '').trim().toLowerCase() === 'true';

export function loadAcsmMongoConfig(env = process.env) {
  const database = String(env.ACSM_MONGODB_DATABASE || 'acsm_db').trim();
  if (!database) throw new Error('ACSM_MONGODB_DATABASE_REQUIRED');
  if (CPS_DATABASES.has(database.toLowerCase())) throw new Error('ACSM_MONGODB_DATABASE_MUST_BE_ISOLATED');
  return Object.freeze({
    enabled: enabled(env.ACSM_MONGODB_ENABLED),
    uri: String(env.ACSM_MONGODB_URI || '').trim(),
    username: String(env.ACSM_MONGODB_USERNAME || '').trim() || undefined,
    password: String(env.ACSM_MONGODB_PASSWORD || '') || undefined,
    database,
    appName: String(env.ACSM_MONGODB_APP_NAME || 'acsm-persistence').trim(),
  });
}

export function validateAcsmMongoConfig(config) {
  if (!config?.enabled) throw new Error('ACSM_MONGODB_DISABLED');
  if (!config.uri) throw new Error('ACSM_MONGODB_URI_REQUIRED');
  if (!config.database || CPS_DATABASES.has(String(config.database).toLowerCase())) {
    throw new Error('ACSM_MONGODB_DATABASE_MUST_BE_ISOLATED');
  }
  if (Boolean(config.username) !== Boolean(config.password)) {
    throw new Error('ACSM_MONGODB_CREDENTIALS_INCOMPLETE');
  }
  return config;
}

const asPlainDocument = (document) =>
  document && typeof document === 'object' && !Array.isArray(document);
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

/** Validate only stable structural contracts; preserve the complete source document. */
export function prepareAcsmDocument(collection, source) {
  if (!ACSM_MONGODB_COLLECTIONS.includes(collection)) throw new Error('ACSM_MONGODB_UNKNOWN_COLLECTION');
  if (!asPlainDocument(source)) throw new Error('ACSM_MONGODB_DOCUMENT_REQUIRED');

  const document = structuredClone(source);
  const idField = ID_FIELDS[collection];
  let id = idField ? document[idField] : document._id;
  if (idField && (id === undefined || id === null || String(id).trim() === '')) {
    throw new Error(`ACSM_MONGODB_${idField.toUpperCase()}_REQUIRED`);
  }
  if (idField) id = String(id);
  if (document._id !== undefined && String(document._id) !== String(id)) {
    throw new Error('ACSM_MONGODB_ID_MISMATCH');
  }

  if (collection === 'hcm_level2_projections') {
    const identity = document.identity || {};
    if (!identity.cpsId || !identity.episodeId || !identity.knowledgeId) {
      throw new Error('ACSM_MONGODB_PROJECTION_CORRELATION_REQUIRED');
    }
    const expected = `${identity.cpsId}:${identity.episodeId}:${identity.knowledgeId}`;
    if (String(document.recordId) !== expected) throw new Error('ACSM_MONGODB_PROJECTION_ID_MISMATCH');
  }
  if (collection === 'ppu_outbox' && (!document.cpsId || !document.operation || !document.result)) {
    throw new Error('ACSM_MONGODB_PPU_CORRELATION_REQUIRED');
  }
  if (collection === 'hcm_knowledge' && !Object.hasOwn(document, 'originalKnowledge')) {
    throw new Error('ACSM_MONGODB_ORIGINAL_KNOWLEDGE_REQUIRED');
  }

  if (idField) document._id = id;
  return document;
}

/**
 * Connect to the ACSM database. Administrative mode prepares schema and is
 * retained as the compatibility default. Runtime mode is read/write-service
 * safe: it verifies pre-provisioned collections without changing schema.
 */
export async function connectAcsmMongo(config, {
  clientFactory,
  collections = ACSM_MONGODB_COLLECTIONS,
  requiredReplicaSet,
  schemaMode = ACSM_MONGODB_SCHEMA_MODES.ADMINISTRATIVE,
} = {}) {
  validateAcsmMongoConfig(config);
  if (typeof clientFactory !== 'function') throw new Error('ACSM_MONGODB_CLIENT_FACTORY_REQUIRED');
  if (!Array.isArray(collections) || !collections.length || collections.some((name) => !ACSM_MONGODB_COLLECTIONS.includes(name))) {
    throw new Error('ACSM_MONGODB_COLLECTIONS_INVALID');
  }
  if (!Object.values(ACSM_MONGODB_SCHEMA_MODES).includes(schemaMode)) {
    throw new Error('ACSM_MONGODB_SCHEMA_MODE_INVALID');
  }
  if (schemaMode === ACSM_MONGODB_SCHEMA_MODES.RUNTIME && !requiredReplicaSet) {
    throw new Error('ACSM_MONGODB_RUNTIME_REPLICA_SET_REQUIRED');
  }
  const options = { appName: config.appName };
  if (config.username) options.auth = { username: config.username, password: config.password };
  const client = clientFactory(config.uri, options);
  await client.connect();
  try {
    if (requiredReplicaSet) {
      const hello = await client.db('admin').command({ hello: 1 });
      if (hello.setName !== requiredReplicaSet || hello.isWritablePrimary !== true) {
        throw new Error('ACSM_MONGODB_REPLICA_SET_PRIMARY_REQUIRED');
      }
      if (!Number.isInteger(hello.maxWireVersion) || hello.maxWireVersion < 7 ||
          !Number.isFinite(hello.logicalSessionTimeoutMinutes) || hello.logicalSessionTimeoutMinutes <= 0) {
        throw new Error('ACSM_MONGODB_TRANSACTIONS_REQUIRED');
      }
    }
    const db = client.db(config.database);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
    if (schemaMode === ACSM_MONGODB_SCHEMA_MODES.RUNTIME) {
      const missing = collections.filter((name) => !existing.has(name));
      if (missing.length) {
        throw new Error(`ACSM_MONGODB_REQUIRED_COLLECTIONS_MISSING:${missing.join(',')}`);
      }
      return Object.freeze({ client, db, close: () => client.close() });
    }
    for (const name of collections) {
      const validator = {
        $jsonSchema: {
          bsonType: 'object',
          required: ['_id'],
          properties: { _id: { bsonType: ['string', 'objectId'] } },
        },
      };
      if (!existing.has(name)) {
        await db.createCollection(name, { validator, validationLevel: 'strict', validationAction: 'error' });
      } else {
        await db.command({ collMod: name, validator, validationLevel: 'strict', validationAction: 'error' });
      }
      for (const index of ACSM_MONGODB_INDEXES[name]) await db.collection(name).createIndex(index.keys, index.options);
    }
    return Object.freeze({ client, db, close: () => client.close() });
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

/** Insert-once write: identical retries are accepted; conflicts never overwrite source or revision data. */
export async function insertAcsmIdempotent(db, collection, source) {
  const document = prepareAcsmDocument(collection, source);
  const target = db.collection(collection);
  try {
    await target.insertOne(document);
    return { created: true, document };
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await target.findOne({ _id: document._id });
    if (!existing) throw error;
    const comparable = structuredClone(existing);
    delete comparable._id;
    const retry = structuredClone(document);
    delete retry._id;
    if (stableStringify(comparable) !== stableStringify(retry)) throw new Error('ACSM_MONGODB_IDEMPOTENCY_CONFLICT');
    return { created: false, document: existing };
  }
}

/** Optimistic revision replacement. Callers must supply the revision they read. */
export async function replaceAcsmRevision(db, collection, source, { expectedRevision }) {
  const document = prepareAcsmDocument(collection, source);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0 || !Number.isInteger(document.revision)) {
    throw new Error('ACSM_MONGODB_REVISION_REQUIRED');
  }
  const target = db.collection(collection);
  if (expectedRevision === 0) {
    if (document.revision !== 1) throw new Error('ACSM_MONGODB_REVISION_CONFLICT');
    return insertAcsmIdempotent(db, collection, document);
  }
  if (document.revision <= expectedRevision) throw new Error('ACSM_MONGODB_REVISION_NOT_ADVANCED');
  const result = await target.replaceOne({ _id: document._id, revision: expectedRevision }, document);
  if (result.matchedCount !== 1) throw new Error('ACSM_MONGODB_REVISION_CONFLICT');
  return { created: false, document: await target.findOne({ _id: document._id }) };
}
