import { assertCognitiveEnvelope, OUTPUT_TOPIC, parseMqttPayload } from '../../cps-lai-01-cognitive/contracts.js';
import { buildCognitiveKnowledge } from './model.js';

export class CognitiveEnvelopeError extends Error {
  constructor(code, cause) {
    super(`Cognitive envelope rejected: ${code}`);
    this.name = 'CognitiveEnvelopeError';
    this.code = code;
    this.cause = cause;
  }
}

function assertSufficientEvidence(envelope) {
  const sampleCount = Number(envelope.evidenceWindow.rawSampleCount ?? envelope.evidenceWindow.aggregatedSampleCount ?? envelope.evidenceWindow.sampleCount ?? 0);
  const minimumSamples = Number(envelope.evidenceWindow.minimumSamples ?? 1);
  if (envelope.learning.ready !== true || sampleCount < minimumSamples) throw new CognitiveEnvelopeError('insufficient_evidence');
  if (envelope.reasoning.state !== 'available') throw new CognitiveEnvelopeError('reasoning_not_available');
  if (envelope.prediction.state !== 'generated') throw new CognitiveEnvelopeError('prediction_not_generated');
  if (envelope.recommendation.state !== 'generated') throw new CognitiveEnvelopeError('recommendation_not_generated');
}

export function normalizeCognitiveMessage({ topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
  if (topic !== OUTPUT_TOPIC) throw new CognitiveEnvelopeError('unsupported_topic');
  let envelope;
  try {
    envelope = assertCognitiveEnvelope(parseMqttPayload(payload));
  } catch (error) {
    throw new CognitiveEnvelopeError('invalid_contract', error);
  }
  assertSufficientEvidence(envelope);
  return buildCognitiveKnowledge({
    ...envelope,
    generatedAt: envelope.timestamp,
    sourceTopic: topic,
    originalPayload: envelope,
    provenance: {
      ...envelope.sourceMetadata,
      publisher: envelope.sourceMetadata.publisher || envelope.sourceMetadata.source || 'cpslai1-local-cognitive-service',
      outputTopic: topic,
      transport: { protocol: 'mqtt', qos, retained: Boolean(retain), receivedAt: new Date(receivedAt).toISOString() },
      contract: 'cps-lai-01-cognitive/contracts.js',
    },
    ingestedAt: receivedAt,
  }, new Date(receivedAt));
}
