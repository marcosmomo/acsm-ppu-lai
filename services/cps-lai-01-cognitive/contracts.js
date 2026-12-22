export const CPS_ID = 'cpslai1';
export const MODEL_VERSION = 'cpslai1-cognitive-v1';
export const OUTPUT_TOPIC = 'acsm/cpslai1/learning';
export const PHYSICAL_LEARNING_CONTRACT = 'CPSLAI1_PHYSICAL_LEARNING_V1';
export const PHYSICAL_REASONING_CONTRACT = 'CPSLAI1_PHYSICAL_REASONING_V1';
export const PHYSICAL_REASONING_TOPIC = 'acsm/cpslai1/reasoning';
export const PHYSICAL_PREDICTION_CONTRACT = 'CPSLAI1_PHYSICAL_PREDICTION_V1';
export const PHYSICAL_PREDICTION_TOPIC = 'acsm/cpslai1/prediction';
export const PHYSICAL_RECOMMENDATION_CONTRACT = 'CPSLAI1_PHYSICAL_RECOMMENDATION_V1';
export const PHYSICAL_RECOMMENDATION_TOPIC = 'acsm/cpslai1/recommendation';

export const INPUT_TOPICS = Object.freeze([
  'cpslai1/oee',
  'cpslai1/status',
  'cpslai1/data',
  'cpslai1/intervention',
]);

export const PHYSICAL_LEARNING_INPUT_TOPICS = Object.freeze([
  'cpslai1/data', 'cpslai1/status', 'cpslai1/oee', 'cpslai1/health',
]);

export function assertPhysicalLearningEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Physical Learning envelope must be an object.');
  if (envelope.contractVersion !== PHYSICAL_LEARNING_CONTRACT || envelope.cpsId !== CPS_ID) throw new Error('Unsupported Physical Learning contract or CPS identity.');
  if (envelope.outputTopic !== OUTPUT_TOPIC || envelope.learningMethod !== 'INCREMENTAL_QUALIFIED_PHYSICAL_STATISTICS_V1') throw new Error('Physical Learning topic or method is invalid.');
  if (!['INSUFFICIENT_EVIDENCE', 'PRELIMINARY', 'LEARNING', 'READY'].includes(envelope.modelStatus)) throw new Error('Physical Learning maturity state is invalid.');
  if (envelope.updateState !== undefined && !['LEARNING', 'IDLE', 'OFFLINE'].includes(envelope.updateState)) throw new Error('Physical Learning update state is invalid.');
  for (const key of ['modelId', 'modelVersion', 'createdAt', 'updatedAt']) if (typeof envelope[key] !== 'string' || !envelope[key]) throw new Error(`Physical Learning requires ${key}.`);
  for (const key of ['trainingPeriod', 'learnedProfiles', 'provenance', 'reconstruction']) if (!envelope[key] || typeof envelope[key] !== 'object') throw new Error(`Physical Learning requires ${key}.`);
  for (const key of ['evidenceCount', 'uniqueEvaluationCount', 'productiveWindowCount', 'observedCycleCount']) {
    if (!Number.isInteger(envelope[key]) || envelope[key] < 0) throw new Error(`Physical Learning ${key} must be a nonnegative integer.`);
  }
  if (!Array.isArray(envelope.evidenceReferences) || !Array.isArray(envelope.methodologicalLimitations)) throw new Error('Physical Learning references and limitations must be arrays.');
  if (['reasoning', 'prediction', 'recommendation', 'anomalyScore', 'driftScore'].some((key) => key in envelope)) throw new Error('Physical Learning v1 cannot contain unimplemented cognitive outputs.');
  if (JSON.stringify(envelope).includes('cpslai1/cmd')) throw new Error('Physical Learning cannot contain a physical command topic.');
  return envelope;
}

export function assertPhysicalReasoningEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Physical Reasoning envelope must be an object.');
  if (envelope.contractVersion !== PHYSICAL_REASONING_CONTRACT || envelope.cpsId !== CPS_ID) throw new Error('Unsupported Physical Reasoning contract or CPS identity.');
  if (envelope.outputTopic !== PHYSICAL_REASONING_TOPIC) throw new Error('Physical Reasoning topic is invalid.');
  if (!['NORMAL', 'DEVIATION_DETECTED', 'INACTIVE', 'INSUFFICIENT_EVIDENCE', 'COMMUNICATION_LOST'].includes(envelope.reasoningState)) throw new Error('Physical Reasoning state is invalid.');
  for (const key of ['reasoningId', 'timestamp', 'evaluatedAt', 'modelVersion', 'modelStatus', 'interpretation']) {
    if (typeof envelope[key] !== 'string' || !envelope[key]) throw new Error(`Physical Reasoning requires ${key}.`);
  }
  for (const key of ['observedValues', 'referenceValues', 'evidence']) if (!envelope[key] || typeof envelope[key] !== 'object' || Array.isArray(envelope[key])) throw new Error(`Physical Reasoning requires ${key}.`);
  if (!Array.isArray(envelope.deviations) || !Array.isArray(envelope.limitations)) throw new Error('Physical Reasoning deviations and limitations must be arrays.');
  if (!Number.isInteger(envelope.evidenceCount) || envelope.evidenceCount < 1) throw new Error('Physical Reasoning evidenceCount must be positive.');
  if (['prediction', 'recommendation', 'diagnosis'].some((key) => key in envelope)) throw new Error('Physical Reasoning v1 cannot contain prediction, recommendation or diagnosis.');
  return envelope;
}

export function assertPhysicalPredictionEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Physical Prediction envelope must be an object.');
  if (envelope.contractVersion !== PHYSICAL_PREDICTION_CONTRACT || envelope.cpsId !== CPS_ID || envelope.outputTopic !== PHYSICAL_PREDICTION_TOPIC) throw new Error('Unsupported Physical Prediction contract, identity or topic.');
  if (!['PREDICTION_GENERATED', 'PREDICTION_EVALUATED', 'INACTIVE', 'COMMUNICATION_LOST', 'INSUFFICIENT_EVIDENCE'].includes(envelope.predictionState)) throw new Error('Physical Prediction state is invalid.');
  for (const key of ['predictionId', 'timestamp', 'evaluatedAt', 'modelVersion', 'modelStatus', 'method']) if (typeof envelope[key] !== 'string' || !envelope[key]) throw new Error(`Physical Prediction requires ${key}.`);
  for (const key of ['predictedValues', 'observedValues', 'errors', 'evidence', 'evaluationMetrics']) if (!envelope[key] || typeof envelope[key] !== 'object' || Array.isArray(envelope[key])) throw new Error(`Physical Prediction requires ${key}.`);
  if (!Array.isArray(envelope.limitations)) throw new Error('Physical Prediction limitations must be an array.');
  if (['recommendation', 'diagnosis', 'governableAction'].some((key) => key in envelope) || JSON.stringify(envelope).includes('cpslai1/cmd')) throw new Error('Physical Prediction v1 cannot contain recommendations, diagnoses or physical commands.');
  return envelope;
}

export function assertPhysicalRecommendationEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Physical Recommendation envelope must be an object.');
  if (envelope.contractVersion !== PHYSICAL_RECOMMENDATION_CONTRACT || envelope.cpsId !== CPS_ID || envelope.outputTopic !== PHYSICAL_RECOMMENDATION_TOPIC) throw new Error('Unsupported Physical Recommendation contract, identity or topic.');
  if (!['NO_ACTION_REQUIRED', 'RECOMMENDATION_GENERATED', 'HUMAN_REVIEW_REQUIRED', 'INACTIVE', 'INSUFFICIENT_EVIDENCE', 'COMMUNICATION_LOST'].includes(envelope.recommendationState)) throw new Error('Physical Recommendation state is invalid.');
  for (const key of ['recommendationId', 'timestamp', 'action', 'description', 'rationale', 'modelVersion']) if (typeof envelope[key] !== 'string' || !envelope[key]) throw new Error(`Physical Recommendation requires ${key}.`);
  if (!envelope.evidence || typeof envelope.evidence !== 'object' || !Array.isArray(envelope.evidence.references) || !Array.isArray(envelope.limitations)) throw new Error('Physical Recommendation evidence and limitations are invalid.');
  if (typeof envelope.requiresHumanReview !== 'boolean' || !Number.isInteger(envelope.evidenceCount) || envelope.evidenceCount < 0) throw new Error('Physical Recommendation review flag or evidence count is invalid.');
  if (JSON.stringify(envelope).includes('cpslai1/cmd') || ['governableAction', 'physicalCommand', 'expectedBenefit', 'confidence'].some((key) => key in envelope)) throw new Error('Physical Recommendation cannot authorize or issue physical actions or claim ungrounded benefits/confidence.');
  return envelope;
}

const clone = (value) => value === undefined ? undefined : structuredClone(value);
const finite = (value) => value === null || value === undefined || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const fraction = (value) => {
  const number = finite(value);
  return number !== null && number >= 0 && number <= 1 ? number : null;
};

export function parseMqttPayload(input) {
  if (Buffer.isBuffer(input)) input = input.toString('utf8');
  if (typeof input === 'string') return JSON.parse(input);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('MQTT payload must be a JSON object.');
  }
  return clone(input);
}

export function normalizeOeePayload(input) {
  const payload = parseMqttPayload(input);
  if (String(payload.cpsId || '').toLowerCase() !== CPS_ID) {
    throw new Error('OEE payload must belong to cpslai1.');
  }
  const block = payload.oee && typeof payload.oee === 'object' ? payload.oee : payload;
  const metrics = {
    availability: fraction(block.availability),
    performance: fraction(block.performance),
    quality: fraction(block.quality),
    oee: fraction(block.current ?? block.oee ?? block.value),
  };
  const calculationState = String(payload.calculationState || '').toUpperCase();
  const indicatorsUnavailable = calculationState === 'PARTIAL';
  if (!indicatorsUnavailable && Object.values(metrics).some((value) => value === null)) {
    throw new Error('OEE payload requires finite Availability, Performance, Quality and OEE fractions.');
  }
  const timestamp = payload.timestamp || payload.ts;
  if (!Number.isFinite(Date.parse(String(timestamp)))) throw new Error('OEE payload requires a valid timestamp.');
  return {
    timestamp: new Date(timestamp).toISOString(),
    timestampMs: Date.parse(timestamp),
    metrics,
    indicatorsUnavailable,
    cycleTimeMs: finite(payload.production?.lastCycleTimeMs ?? payload.production?.averageCycleTimeMs),
    production: clone(payload.production ?? null),
    counters: {
      totalCount: finite(payload.production?.totalCount),
      completedCycles: finite(payload.production?.completedCycles),
      runTimeMs: finite(payload.time?.runTimeMs),
      plannedProductionTimeMs: finite(payload.time?.plannedProductionTimeMs),
    },
    sessionKey: payload.windowId ?? payload.metricSessionId ?? payload.production?.firstProductionTimestamp ?? null,
    provenance: {
      calculationState: clone(payload.calculationState ?? null),
      evidenceStatus: clone(payload.evidenceStatus ?? null),
      source: clone(payload.source ?? null),
      reference: clone(payload.reference ?? null),
      performance: clone(payload.performance ?? null),
      quality: clone(payload.quality ?? null),
      evidence: clone(payload.evidence ?? null),
      note: clone(payload.note ?? null),
      originalTimestamp: clone(timestamp),
    },
    raw: payload,
  };
}

export function assertCognitiveEnvelope(envelope) {
  if (envelope?.cpsId !== CPS_ID) throw new Error('Cognitive envelope must identify cpslai1.');
  if (envelope?.modelVersion !== MODEL_VERSION) throw new Error('Unexpected cognitive model version.');
  if (!Number.isFinite(Date.parse(String(envelope?.timestamp)))) throw new Error('Cognitive envelope requires a timestamp.');
  for (const key of ['learning', 'reasoning', 'prediction', 'recommendation', 'evidence', 'evidenceWindow', 'sourceMetadata', 'functionalImpact']) {
    if (!envelope[key] || typeof envelope[key] !== 'object') throw new Error(`Cognitive envelope requires ${key}.`);
  }
  if (envelope.outputTopic !== OUTPUT_TOPIC) throw new Error('Cognitive envelope has an unsupported output topic.');
  if (typeof envelope.reasoning.recommendation !== 'string') throw new Error('reasoning.recommendation must be text.');
  if (typeof envelope.recommendation.recommendedAction !== 'string') throw new Error('recommendation.recommendedAction must be text.');
  if (typeof envelope.recommendation.rationale !== 'string') throw new Error('recommendation.rationale must be text.');
  if (!Array.isArray(envelope.recommendation.evidence)) throw new Error('recommendation.evidence must be an array.');
  if (typeof envelope.recommendation.execution !== 'string') throw new Error('recommendation.execution must be text.');
  if ('governableAction' in envelope || 'governableAction' in envelope.recommendation) throw new Error('Lifecycle recommendations must not declare governableAction.');
  if (JSON.stringify(envelope).includes('cpslai1/cmd')) throw new Error('Cognitive envelope must not contain a physical command topic.');
  return envelope;
}

export const copyMetadata = clone;
