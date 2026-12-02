import { sha256, buildOperationalRecord } from './model.js';
import { TOPICS, validateMessage } from '../../cps-lai-01-persistence/src/contracts.js';
import { normalizeMessage } from '../../cps-lai-01-persistence/src/normalize.js';

const RECORD_TYPES = Object.freeze({
  'cpslai1/data': 'telemetry',
  'cpslai1/status': 'operational_state',
  'cpslai1/oee': 'oee',
  'cpslai1/health': 'health',
});

export class OperationalMessageValidationError extends Error {
  constructor(errors) {
    super(`Operational message rejected: ${errors.join(', ')}`);
    this.name = 'OperationalMessageValidationError';
    this.errors = errors;
  }
}

export function normalizeOperationalMessage(envelope, { maxEvidenceAgeMS = 15000 } = {}) {
  const receivedAt = new Date(envelope.receivedAt || Date.now());
  const validation = validateMessage(envelope.topic, envelope.payload, 'cpslai1');
  if (!validation.ok || !TOPICS.includes(envelope.topic)) {
    throw new OperationalMessageValidationError(validation.errors || ['unsupported_topic']);
  }

  const normalized = normalizeMessage({
    ...envelope,
    receivedAt,
    cpsId: 'cpslai1',
    maxEvidenceAgeMs: maxEvidenceAgeMS,
  });
  const sourceTimestamp = normalized.record.sourceTimestamp || normalized.record.publishedAt || receivedAt;
  // The established normalizer identifies timestamped payloads by their canonical content.
  // Timestamp-less status/health observations also include the preserved receipt instant, so
  // equal legitimate observations are not collapsed while a replay of the same spool entry is.
  const dedupeKey = normalized.record.sourceTimestamp || normalized.record.publishedAt
    ? normalized.record.dedupeKey
    : sha256(`${normalized.record.dedupeKey}\n${receivedAt.toISOString()}`);
  const projection = envelope.topic === 'cpslai1/data'
    ? { kind: 'telemetry', samples: normalized.samples }
    : normalized.projection;

  return buildOperationalRecord({
    cpsId: 'cpslai1',
    recordType: RECORD_TYPES[envelope.topic],
    topic: envelope.topic,
    sourceTimestamp,
    publishedAt: normalized.record.publishedAt || sourceTimestamp,
    receivedAt,
    dedupeKey,
    payload: normalized.record.payload,
    schemaVersion: normalized.record.schemaVersion || '1.0',
    projection,
    transport: { protocol: 'mqtt', qos: envelope.qos ?? null, retained: Boolean(envelope.retain) },
    evidence: normalized.record.payload.evidence || normalized.record.payload.operationalStateEvidence || {},
    provenance: {
      publisher: 'cpslai1',
      source: normalized.record.payload.source || normalized.record.payload.producerComponent || 'cpslai1-mqtt',
      sourceTopic: envelope.topic,
      contract: 'cps-lai-01-persistence/contracts.js',
      normalizer: 'cps-lai-01-persistence/normalize.js',
      originalPayloadHash: normalized.record.payloadHash,
    },
  }, receivedAt);
}
