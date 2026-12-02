import { PPU_TOPIC, validateMessage } from '../../cps-lai-01-persistence/src/contracts.js';
import { normalizeMessage } from '../../cps-lai-01-persistence/src/normalize.js';
import { buildPpuEvent } from './model.js';

export class PpuEnvelopeError extends Error {
  constructor(errors) {
    super(`PPU event rejected: ${errors.join(', ')}`);
    this.name = 'PpuEnvelopeError';
    this.errors = errors;
  }
}

export function normalizePpuMessage({ topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
  const errors = [];
  if (topic !== PPU_TOPIC) errors.push('unsupported_topic');
  if (retain) errors.push('retained_ppu_event_forbidden');
  const validation = validateMessage(topic, payload, 'cpslai1');
  if (!validation.ok) errors.push(...validation.errors);
  if (errors.length) throw new PpuEnvelopeError([...new Set(errors)]);
  const normalized = normalizeMessage({ topic, payload, receivedAt, cpsId: 'cpslai1', qos, retain });
  const event = normalized.record.payload;
  return buildPpuEvent({
    ...event,
    topic,
    payload: event,
    recordedAt: receivedAt,
    transport: { protocol: 'mqtt', qos, retained: false, receivedAt: new Date(receivedAt).toISOString() },
    provenance: {
      publisher: event.source,
      source: event.source,
      contract: 'cps-lai-01-persistence/contracts.js',
      normalizer: 'cps-lai-01-persistence/normalize.js',
      originalPayloadHash: normalized.record.payloadHash,
    },
  }, new Date(receivedAt));
}
