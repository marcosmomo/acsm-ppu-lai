import { MongoClient } from 'mongodb';
import { loadConfig, validateConfig } from './config.js';
import { initializeCollections } from './schema.js';

const isDuplicate = (error) => error?.code === 11000;

export class CpsLai1MongoRepository {
  constructor(config = loadConfig(), { clientFactory = (uri, options) => new MongoClient(uri, options) } = {}) {
    this.config = validateConfig(config);
    this.client = clientFactory(config.uri, { appName: config.appName, connectTimeoutMS: config.connectTimeoutMS, retryWrites: true });
    this.db = null;
  }

  async connect({ initialize = false } = {}) {
    await this.client.connect();
    this.db = this.client.db(this.config.database);
    await this.db.command({ ping: 1 });
    if (initialize) await initializeCollections(this.db);
    return this;
  }

  async close() { await this.client.close(); }

  collection(name) {
    if (!this.db) throw new Error('MongoDB repository is not connected.');
    return this.db.collection(name);
  }

  async insertIdempotent(collection, document, identity, hashField) {
    try {
      await this.collection(collection).insertOne(document);
      return { document, created: true, reused: false };
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      const existing = await this.collection(collection).findOne(identity);
      if (!existing || existing[hashField] !== document[hashField]) {
        const conflict = new Error(`Idempotency conflict in ${collection}.`);
        conflict.code = 'MONGODB_IDEMPOTENCY_CONFLICT';
        conflict.cause = error;
        throw conflict;
      }
      return { document: existing, created: false, reused: true };
    }
  }

  insertOperational(document) {
    return this.insertIdempotent('operational_records', document, { cpsId: document.cpsId, topic: document.topic, dedupeKey: document.dedupeKey }, 'payloadHash');
  }
  insertCognitive(document) {
    return this.insertIdempotent('cognitive_knowledge', document, { cpsId: document.cpsId, contentHash: document.contentHash }, 'contentHash');
  }
  insertPpuEvent(document) {
    return this.insertIdempotent('ppu_events', document, { cpsId: document.cpsId, eventId: document.eventId }, 'eventHash');
  }
  insertHcmEpisode(document) {
    return this.insertIdempotent('hcm_episodes', document, { episodeId: document.episodeId }, 'contentHash');
  }
  insertHcmKnowledge(document) {
    return this.insertIdempotent('hcm_knowledge', document, { knowledgeId: document.knowledgeId }, 'contentSignature');
  }

  async saveHcmEpisode(document, expectedRevision = document.revision - 1) {
    return this.saveRevisioned('hcm_episodes', { episodeId: document.episodeId }, document, expectedRevision, 'contentHash');
  }

  async saveHcmKnowledge(document, expectedRevision = document.revision - 1) {
    const existing = await this.collection('hcm_knowledge').findOne({ knowledgeId: document.knowledgeId });
    if (existing && ['cpsId', 'source', 'createdAt', 'contentSignature'].some((field) => String(existing[field]) !== String(document[field])) ||
        existing && JSON.stringify(existing.originalKnowledge) !== JSON.stringify(document.originalKnowledge)) {
      const error = new Error('Immutable HCM knowledge content conflict.');
      error.code = 'MONGODB_HCM_IMMUTABLE_CONFLICT';
      throw error;
    }
    return this.saveRevisioned('hcm_knowledge', { knowledgeId: document.knowledgeId }, document, expectedRevision, 'metadataHash', existing);
  }

  async saveRevisioned(collectionName, identity, document, expectedRevision, hashField, knownExisting = undefined) {
    const collection = this.collection(collectionName);
    const existing = knownExisting === undefined ? await collection.findOne(identity) : knownExisting;
    if (!existing) {
      if (document.revision !== 1 || expectedRevision !== 0) return this.revisionConflict(collectionName, identity, 0, expectedRevision);
      await collection.insertOne(document);
      return { document, created: true, reused: false };
    }
    if (existing.revision === document.revision && existing[hashField] === document[hashField]) return { document: existing, created: false, reused: true };
    if (existing.revision !== expectedRevision || document.revision !== expectedRevision + 1) return this.revisionConflict(collectionName, identity, existing.revision, expectedRevision);
    const result = await collection.replaceOne({ ...identity, revision: expectedRevision }, { ...document, _id: existing._id });
    if (result.matchedCount !== 1) return this.revisionConflict(collectionName, identity, existing.revision, expectedRevision);
    return { document: { ...document, _id: existing._id }, created: false, reused: false };
  }

  revisionConflict(collection, identity, actualRevision, expectedRevision) {
    const error = new Error(`Revision conflict in ${collection}.`);
    error.code = 'MONGODB_HCM_REVISION_CONFLICT';
    error.details = { identity, actualRevision, expectedRevision };
    throw error;
  }

  async inspectHcmConsistency() {
    const [episodes, knowledge] = await Promise.all([
      this.collection('hcm_episodes').find({}, { projection: { episodeId: 1, knowledgeIds: 1 } }).toArray(),
      this.collection('hcm_knowledge').find({}, { projection: { knowledgeId: 1, episodeId: 1 } }).toArray(),
    ]);
    const episodeIds = new Set(episodes.map(({ episodeId }) => episodeId));
    const knowledgeIds = new Set(knowledge.map(({ knowledgeId }) => knowledgeId));
    return {
      missingKnowledge: episodes.flatMap((episode) => (episode.knowledgeIds || []).filter((id) => !knowledgeIds.has(id)).map((knowledgeId) => ({ episodeId: episode.episodeId, knowledgeId }))),
      missingEpisodes: knowledge.filter(({ episodeId }) => episodeId && !episodeIds.has(episodeId)).map(({ knowledgeId, episodeId }) => ({ knowledgeId, episodeId })),
    };
  }
}
