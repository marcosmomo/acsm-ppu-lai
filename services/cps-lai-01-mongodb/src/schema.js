import { COLLECTIONS } from './model.js';

const baseRequired = ['cpsId', 'dataSpace'];
const objectSchema = (required, properties = {}) => ({
  bsonType: 'object', required: [...baseRequired, ...required],
  properties: {
    cpsId: { enum: ['cpslai1'] },
    dataSpace: { bsonType: 'object', required: ['assetId', 'resourceId', 'catalog', 'schemaVersion', 'contentHash'] },
    ...properties,
  },
});

export const collectionDefinitions = Object.freeze({
  operational_records: {
    validator: { $jsonSchema: objectSchema(['recordId', 'recordType', 'topic', 'sourceTimestamp', 'receivedAt', 'dedupeKey', 'payloadHash', 'payload'], {
      recordId: { bsonType: 'string' }, recordType: { enum: ['telemetry', 'oee', 'health', 'operational_state'] },
      topic: { bsonType: 'string' }, sourceTimestamp: { bsonType: 'date' }, receivedAt: { bsonType: 'date' },
      dedupeKey: { bsonType: 'string' }, payloadHash: { bsonType: 'string' }, payload: { bsonType: 'object' },
    }) },
    indexes: [
      { key: { cpsId: 1, topic: 1, dedupeKey: 1 }, name: 'uq_operational_identity', unique: true },
      { key: { cpsId: 1, recordType: 1, sourceTimestamp: -1 }, name: 'ix_operational_history' },
    ],
  },
  cognitive_knowledge: {
    validator: { $jsonSchema: objectSchema(['knowledgeId', 'modelVersion', 'generatedAt', 'learning', 'reasoning', 'prediction', 'recommendation', 'contentHash'], {
      knowledgeId: { bsonType: 'string' }, modelVersion: { bsonType: 'string' }, generatedAt: { bsonType: 'date' },
      learning: { bsonType: 'object' }, reasoning: { bsonType: 'object' }, prediction: { bsonType: 'object' }, recommendation: { bsonType: 'object' }, contentHash: { bsonType: 'string' },
    }) },
    indexes: [
      { key: { knowledgeId: 1 }, name: 'uq_cognitive_id', unique: true },
      { key: { cpsId: 1, contentHash: 1 }, name: 'uq_cognitive_content', unique: true },
      { key: { cpsId: 1, generatedAt: -1 }, name: 'ix_cognitive_history' },
    ],
  },
  ppu_events: {
    validator: { $jsonSchema: objectSchema(['eventId', 'operation', 'result', 'occurredAt', 'recordedAt', 'source', 'eventHash'], {
      eventId: { bsonType: 'string' }, operation: { enum: ['PLUG', 'PLAY', 'STOP', 'MAINTENANCE', 'RETURN', 'UNPLUG', 'GOVERNANCE_APPROVAL', 'GOVERNANCE_REJECTION'] },
      result: { enum: ['REQUESTED', 'GOVERNANCE_DECIDED', 'ACKNOWLEDGED', 'COMPLETED', 'FAILED'] },
      occurredAt: { bsonType: 'date' }, recordedAt: { bsonType: 'date' }, source: { bsonType: 'string' }, eventHash: { bsonType: 'string' },
    }) },
    indexes: [
      { key: { cpsId: 1, eventId: 1 }, name: 'uq_ppu_event', unique: true },
      { key: { cpsId: 1, correlationId: 1, occurredAt: 1 }, name: 'ix_ppu_cycle' },
      { key: { cpsId: 1, operation: 1, occurredAt: -1 }, name: 'ix_ppu_history' },
    ],
  },
  hcm_episodes: {
    validator: { $jsonSchema: objectSchema(['episodeId', 'status', 'trigger', 'startedAt', 'updatedAt', 'knowledgeIds', 'events', 'decisions', 'contentHash'], {
      episodeId: { bsonType: 'string' }, status: { enum: ['open', 'closed', 'timeout'] }, trigger: { bsonType: 'string' },
      startedAt: { bsonType: 'date' }, updatedAt: { bsonType: 'date' }, knowledgeIds: { bsonType: 'array' }, events: { bsonType: 'array' }, decisions: { bsonType: 'array' }, contentHash: { bsonType: 'string' },
    }) },
    indexes: [
      { key: { episodeId: 1 }, name: 'uq_hcm_episode', unique: true },
      { key: { cpsId: 1, status: 1, startedAt: -1 }, name: 'ix_hcm_episode_status' },
    ],
  },
  hcm_knowledge: {
    validator: { $jsonSchema: objectSchema(['knowledgeId', 'source', 'createdAt', 'originalKnowledge', 'contentSignature', 'seenCount', 'lastSeenAt'], {
      knowledgeId: { bsonType: 'string' }, source: { bsonType: 'string' }, createdAt: { bsonType: 'date' },
      originalKnowledge: { bsonType: 'object' }, contentSignature: { bsonType: 'string' }, seenCount: { bsonType: ['int', 'long', 'double'] }, lastSeenAt: { bsonType: 'date' },
    }) },
    indexes: [
      { key: { knowledgeId: 1 }, name: 'uq_hcm_knowledge_id', unique: true },
      { key: { cpsId: 1, source: 1, contentSignature: 1 }, name: 'uq_hcm_knowledge_content', unique: true },
      { key: { episodeId: 1, createdAt: 1 }, name: 'ix_hcm_knowledge_episode' },
    ],
  },
});

export async function initializeCollections(db) {
  const existing = new Map((await db.listCollections({}, { nameOnly: false }).toArray()).map((item) => [item.name, item]));
  for (const name of COLLECTIONS) {
    const definition = collectionDefinitions[name];
    if (!existing.has(name)) {
      await db.createCollection(name, { validator: definition.validator, validationLevel: 'strict', validationAction: 'error' });
    }
    const collection = db.collection(name);
    const indexes = await collection.listIndexes().toArray();
    for (const definitionIndex of definition.indexes) {
      const sameName = indexes.find(({ name: indexName }) => indexName === definitionIndex.name);
      const sameKey = indexes.find((index) => JSON.stringify(index.key) === JSON.stringify(definitionIndex.key));
      if (sameName || sameKey) {
        const current = sameName || sameKey;
        if (JSON.stringify(current.key) !== JSON.stringify(definitionIndex.key) || Boolean(current.unique) !== Boolean(definitionIndex.unique)) {
          throw new Error(`MONGODB_INDEX_CONFLICT:${name}:${definitionIndex.name}`);
        }
        continue;
      }
      const { key, ...options } = definitionIndex;
      await collection.createIndex(key, options);
    }
  }
}
