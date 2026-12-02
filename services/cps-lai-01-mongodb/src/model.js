import { createHash, randomUUID } from 'node:crypto';

export const CPS_ID = 'cpslai1';
export const COLLECTIONS = Object.freeze([
  'operational_records',
  'cognitive_knowledge',
  'ppu_events',
  'hcm_episodes',
  'hcm_knowledge',
]);

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value instanceof Date ? value.toISOString() : value);
};

export const sha256 = (value) => createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex');

export const asDate = (value, field) => {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || !Number.isFinite(date.getTime())) throw new Error(`${field} must be a valid timestamp.`);
  return date;
};

const assertCps = (value) => {
  if (String(value || '').toLowerCase() !== CPS_ID) throw new Error('Document must belong to cpslai1.');
  return CPS_ID;
};

const dataSpace = ({ catalog, resourceId, createdAt, contentHash, provenance = {} }) => ({
  assetId: 'urn:acsm:cps:cpslai1',
  resourceId: `urn:acsm:cps:cpslai1:${catalog}:${resourceId}`,
  catalog,
  semanticId: `urn:acsm:semantic:${catalog}:v1`,
  schemaVersion: '1.0',
  contentType: 'application/json',
  version: 1,
  createdAt,
  modifiedAt: createdAt,
  publisher: provenance.publisher || CPS_ID,
  provenance,
  classification: provenance.classification || 'internal',
  quality: provenance.quality || {},
  contentHash,
  accessPolicyRef: null,
  contractOfferRef: null,
});

export function buildOperationalRecord(input, now = new Date()) {
  const cpsId = assertCps(input.cpsId);
  const recordType = String(input.recordType || '');
  if (!['telemetry', 'oee', 'health', 'operational_state'].includes(recordType)) throw new Error('Unsupported operational recordType.');
  if (!input.topic) throw new Error('topic is required.');
  const receivedAt = asDate(input.receivedAt || now, 'receivedAt');
  const sourceTimestamp = asDate(input.sourceTimestamp || input.publishedAt || input.payload?.timestamp, 'sourceTimestamp');
  const payload = structuredClone(input.payload || {});
  const payloadHash = sha256(payload);
  // Values alone never identify a reading. A source timestamp, sequence/message id,
  // or caller-supplied idempotency key is part of every deterministic identity.
  const identity = input.dedupeKey || input.messageId || input.sequence != null
    ? String(input.dedupeKey || input.messageId || `${input.topic}:${input.sequence}`)
    : `${cpsId}\n${input.topic}\n${sourceTimestamp.toISOString()}\n${payloadHash}`;
  const dedupeKey = input.dedupeKey || sha256(identity);
  const recordId = String(input.recordId || randomUUID());
  const provenance = structuredClone(input.provenance || {});
  return {
    recordId, cpsId, recordType, topic: String(input.topic),
    schemaVersion: String(input.schemaVersion || payload.schemaVersion || '1.0'),
    sourceTimestamp,
    publishedAt: input.publishedAt ? asDate(input.publishedAt, 'publishedAt') : sourceTimestamp,
    receivedAt,
    dedupeKey,
    payloadHash,
    payload,
    projection: structuredClone(input.projection || {}),
    transport: { protocol: 'mqtt', qos: null, retained: false, ...structuredClone(input.transport || {}) },
    evidence: structuredClone(input.evidence || payload.evidence || {}),
    provenance,
    ingestion: { status: 'stored', normalizerVersion: 'cpslai1-mongodb-v1', ingestedAt: receivedAt },
    dataSpace: dataSpace({ catalog: 'operational', resourceId: recordId, createdAt: sourceTimestamp, contentHash: payloadHash, provenance }),
  };
}

export function buildCognitiveKnowledge(input, now = new Date()) {
  const cpsId = assertCps(input.cpsId);
  for (const field of ['learning', 'reasoning', 'prediction', 'recommendation', 'evidenceWindow']) {
    if (!input[field] || typeof input[field] !== 'object') throw new Error(`${field} is required.`);
  }
  const generatedAt = asDate(input.generatedAt || input.timestamp, 'generatedAt');
  const content = { learning: input.learning, reasoning: input.reasoning, prediction: input.prediction, recommendation: input.recommendation, evidence: input.evidence || {}, evidenceWindow: input.evidenceWindow };
  const originalPayload = structuredClone(input.originalPayload || input);
  const contentHash = sha256(originalPayload);
  const knowledgeId = String(input.knowledgeId || input.id || `cognitive_${contentHash}`);
  const provenance = structuredClone(input.provenance || input.sourceMetadata || {});
  return {
    knowledgeId, cpsId, knowledgeType: 'cognitive_snapshot',
    schemaVersion: String(input.schemaVersion || '1.0'), modelVersion: String(input.modelVersion || ''),
    generatedAt, sourceTopic: String(input.sourceTopic || input.outputTopic || ''),
    ...structuredClone(content), originalPayload,
    messageId: input.messageId || null, correlationId: input.correlationId || null,
    revision: Number(input.revision || 1),
    sourceMetadata: structuredClone(input.sourceMetadata || {}),
    functionalImpact: structuredClone(input.functionalImpact || {}),
    contentHash, episodeId: input.episodeId || null,
    ppuCorrelationIds: [...new Set(input.ppuCorrelationIds || [])],
    provenance, ingestedAt: asDate(input.ingestedAt || now, 'ingestedAt'),
    dataSpace: dataSpace({ catalog: 'cognitive', resourceId: knowledgeId, createdAt: generatedAt, contentHash, provenance }),
  };
}

export function buildPpuEvent(input, now = new Date()) {
  const cpsId = assertCps(input.cpsId);
  if (!input.eventId || !input.operation || !input.result || !input.source) throw new Error('eventId, operation, result and source are required.');
  const occurredAt = asDate(input.occurredAt, 'occurredAt');
  const payload = structuredClone(input.payload || input);
  const eventHash = sha256(payload);
  const provenance = structuredClone(input.provenance || { publisher: input.source });
  const lifecycleStage = {
    REQUESTED: 'request', GOVERNANCE_DECIDED: 'governance_decision', ACKNOWLEDGED: 'confirmation',
    COMPLETED: 'conclusion', FAILED: 'failure',
  }[String(input.result)];
  return {
    eventId: String(input.eventId), cpsId, schemaVersion: String(input.schemaVersion || '1.0'),
    operation: String(input.operation), result: String(input.result), previousState: input.previousState ?? null,
    newState: input.newState ?? null, occurredAt, recordedAt: asDate(input.recordedAt || now, 'recordedAt'),
    source: String(input.source), actor: structuredClone(input.actor || null), humanDecision: structuredClone(input.humanDecision || null),
    lifecycleStage, topic: input.topic || null,
    correlationId: input.correlationId || null, commandId: input.commandId || null, episodeId: input.episodeId || null,
    evidence: structuredClone(input.evidence || {}), payload, eventHash, provenance,
    transport: structuredClone(input.transport || { protocol: 'mqtt', qos: null, retained: false }),
    dataSpace: dataSpace({ catalog: 'ppu-lifecycle', resourceId: input.eventId, createdAt: occurredAt, contentHash: eventHash, provenance }),
  };
}

export function buildHcmEpisode(input, now = new Date()) {
  const cpsId = assertCps(input.cpsId || input.targetCps);
  if (!input.episodeId || !input.trigger) throw new Error('episodeId and trigger are required.');
  const startedAt = asDate(input.startedAt, 'startedAt');
  const originalSnapshot = structuredClone(input.originalSnapshot || input);
  const contentHash = sha256(originalSnapshot);
  const provenance = structuredClone(input.provenance || {});
  return {
    episodeId: String(input.episodeId), cpsId, status: String(input.status || 'open'), trigger: String(input.trigger),
    triggerReasons: structuredClone(input.triggerReasons || []), problemType: input.problemType || null,
    startedAt, updatedAt: asDate(input.updatedAt || now, 'updatedAt'),
    closedAt: input.closedAt ? asDate(input.closedAt, 'closedAt') : null,
    source: input.source || null, targetCps: input.targetCps || cpsId, asset: input.asset || null,
    metrics: structuredClone(input.metrics || {}), risk: input.risk || null, recommendation: input.recommendation || null,
    contextSnapshot: structuredClone(input.contextSnapshot || {}), knowledgeIds: [...new Set(input.knowledgeIds || [])],
    cognitiveKnowledgeIds: [...new Set(input.cognitiveKnowledgeIds || [])],
    events: structuredClone(input.events || []), decisions: structuredClone(input.decisions || []),
    effectiveness: structuredClone(input.effectiveness || null), ppuEventIds: [...new Set(input.ppuEventIds || [])],
    revision: Number(input.revision || 1), contentHash, provenance, originalSnapshot, migration: structuredClone(input.migration || null),
    dataSpace: dataSpace({ catalog: 'hcm-local', resourceId: input.episodeId, createdAt: startedAt, contentHash, provenance }),
  };
}

export function buildHcmKnowledge(input, now = new Date()) {
  const cpsId = assertCps(input.cpsId);
  if (!input.knowledgeId || !input.source || !input.originalKnowledge) throw new Error('knowledgeId, source and originalKnowledge are required.');
  const createdAt = asDate(input.createdAt || input.timestamp, 'createdAt');
  const contentSignature = String(input.contentSignature || sha256({ cpsId, source: input.source, originalKnowledge: input.originalKnowledge }));
  const provenance = structuredClone(input.provenance || input.originalKnowledge?.provenance || {});
  const metadataHash = sha256({ episodeId: input.episodeId || null, associatedAt: input.associatedAt || null, seenCount: input.seenCount || 1, lastSeenAt: input.lastSeenAt || createdAt, humanCuration: input.humanCuration || null, curationHistory: input.curationHistory || [], revision: input.revision || 1 });
  return {
    knowledgeId: String(input.knowledgeId), cpsId, source: String(input.source), knowledgeType: String(input.knowledgeType || 'hcm_knowledge'),
    createdAt, timestamp: asDate(input.timestamp || createdAt, 'timestamp'), originalKnowledge: structuredClone(input.originalKnowledge),
    contentSignature, episodeId: input.episodeId || null, associatedAt: input.associatedAt ? asDate(input.associatedAt, 'associatedAt') : null,
    seenCount: Number(input.seenCount || 1), lastSeenAt: asDate(input.lastSeenAt || createdAt, 'lastSeenAt'),
    humanCuration: structuredClone(input.humanCuration || null), curationHistory: structuredClone(input.curationHistory || []),
    revision: Number(input.revision || 1), metadataHash, provenance, migration: structuredClone(input.migration || null),
    dataSpace: dataSpace({ catalog: 'hcm-local', resourceId: input.knowledgeId, createdAt, contentHash: contentSignature, provenance }),
    updatedAt: asDate(input.updatedAt || now, 'updatedAt'),
  };
}
