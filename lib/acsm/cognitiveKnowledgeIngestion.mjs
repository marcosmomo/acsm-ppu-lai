import { normalizeCpsId } from './config.js';
import { classifyCognitiveTimestamp, shouldAcceptCognitiveSnapshot } from '../analytics/cognitiveTemporalState.mjs';
import { buildCpsLai1CognitiveProvenance } from '../hcm/cognitiveProvenance.mjs';

export const SUPPORTED_COGNITIVE_CPS_IDS = Object.freeze(['cpslai1', 'cpslai2', 'cpslai3']);
const supportedCpsIds = new Set(SUPPORTED_COGNITIVE_CPS_IDS);
const normalizeTopic = (value) => String(value || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();

const buildStatisticsFromTimeSeriesFeatures = (timeSeriesFeatures) => {
  const summaries = timeSeriesFeatures?.summaries && typeof timeSeriesFeatures.summaries === 'object'
    ? timeSeriesFeatures.summaries : null;
  if (!summaries) return null;
  const stats = {};
  const addMetric = (metricKey, outputKey) => {
    const source = summaries?.[metricKey];
    if (!source || typeof source !== 'object') return;
    const meanValue = source?.mean ?? null;
    const medianValue = source?.median ?? null;
    if (meanValue !== null) {
      stats[`${outputKey}Mean`] = meanValue;
      stats[`${outputKey}_mean`] = meanValue;
    }
    if (medianValue !== null) {
      stats[`${outputKey}Median`] = medianValue;
      stats[`${outputKey}_median`] = medianValue;
    }
  };
  addMetric('oee', 'oee');
  addMetric('availability', 'availability');
  addMetric('performance', 'performance');
  addMetric('quality', 'quality');
  addMetric('temperature', 'temperature');
  addMetric('cycleTimeMs', 'cycle');
  if (summaries.current) addMetric('current', 'current');
  if (summaries.gasPressure) addMetric('gasPressure', 'gasPressure');
  if (summaries.rpm) addMetric('rpm', 'rpm');
  if (summaries.torque) addMetric('torque', 'torque');
  return Object.keys(stats).length ? stats : null;
};

export const normalizeLocalIntelligencePayload = (payload, topic) => {
  const raw = payload && typeof payload === 'object' ? payload : {};
  const source = raw?.payload && typeof raw.payload === 'object' ? raw.payload : raw;
  const segments = normalizeTopic(topic).split('/');
  const topicBase = segments[0] || '';
  const cpsId = normalizeCpsId(source?.cpsId || source?.baseTopic || raw?.cpsId || topicBase);
  if (!cpsId) return null;
  const learning = source?.learning || source?.analytics?.learning || null;
  const reasoning = source?.reasoning || source?.analytics?.reasoning || null;
  const timeSeriesFeatures = source?.timeSeriesFeatures || source?.analytics?.timeSeriesFeatures || null;
  const statistics = source?.statistics || buildStatisticsFromTimeSeriesFeatures(timeSeriesFeatures);
  const evidence = source?.evidence || source?.analytics?.evidence || learning?.basis ||
    learning?.evidence || timeSeriesFeatures?.quickSignals || null;
  const recommendation = source?.recommendation || reasoning?.recommendation ||
    learning?.recommendation || source?.acsmHints?.recommendedAction || null;
  const prediction = source?.prediction || source?.forecast ||
    (Array.isArray(source?.acsmHints?.forecastOEE) ? { forecastOEE: source.acsmHints.forecastOEE } : null);
  return {
    ...source,
    cpsId,
    cpsName: source?.cpsName || raw?.cpsName || cpsId,
    baseTopic: source?.baseTopic || topicBase,
    learning,
    reasoning,
    statistics,
    evidence,
    timeSeriesFeatures,
    prediction,
    recommendation,
    lastUpdate: source?.generatedAt || source?.timestamp || source?.ts || Date.now(),
  };
};

export const validateCognitiveEnvelope = (normalized, topic) => {
  if (!normalized || typeof normalized !== 'object') return { valid: false, reason: 'invalid_payload' };
  const segments = normalizeTopic(topic).split('/');
  const topicCpsId = normalizeCpsId(segments[0] === 'acsm' ? segments[1] : segments[0]);
  const validTopic = segments.at(-1) === 'learning' &&
    (segments.length === 2 || (segments.length === 3 && segments[0] === 'acsm'));
  if (!validTopic) return { valid: false, reason: 'unsupported_topic' };
  if (!supportedCpsIds.has(normalized.cpsId) || topicCpsId !== normalized.cpsId) {
    return { valid: false, reason: 'cps_identity_mismatch' };
  }
  const timestamp = normalized.timestamp ?? normalized.generatedAt ?? normalized.ts ?? normalized.lastUpdate;
  if (!Number.isFinite(typeof timestamp === 'number' ? timestamp : Date.parse(String(timestamp)))) {
    return { valid: false, reason: 'invalid_timestamp' };
  }
  return { valid: true, cpsId: normalized.cpsId, timestamp };
};

export { classifyCognitiveTimestamp, shouldAcceptCognitiveSnapshot };

export const cognitiveKnowledgeSource = (normalized) =>
  normalized?.reasoning ? 'reasoning' : normalized?.learning ? 'learning' : 'cps';

export const buildCognitiveHcmPayload = ({ normalized, topic, baselineEvidence = null, now = () => new Date() } = {}) => {
  const timestamp = normalized?.timestamp || normalized?.lastUpdate || now().toISOString();
  return {
    cpsId: normalized.cpsId,
    source: cognitiveKnowledgeSource(normalized),
    timestamp,
    originalKnowledge: {
      schemaVersion: normalized?.schemaVersion ?? null,
      cpsId: normalized.cpsId,
      timestamp: normalized?.timestamp || normalized?.lastUpdate || null,
      modelVersion: normalized?.modelVersion ?? null,
      outputTopic: normalized?.outputTopic ?? topic,
      learning: normalized?.learning || null,
      reasoning: normalized?.reasoning || null,
      prediction: normalized?.prediction || null,
      evidence: baselineEvidence || normalized?.evidence || null,
      evidenceWindow: normalized?.evidenceWindow || normalized?.window || null,
      sourceMetadata: normalized?.sourceMetadata || null,
      functionalImpact: normalized?.functionalImpact || null,
      recommendation: normalized?.recommendation || normalized?.reasoning?.recommendation ||
        normalized?.learning?.recommendation || null,
      pattern: normalized?.learning?.pattern || normalized?.learning?.learned || normalized?.learningPattern || null,
      dominantLoss: normalized?.reasoning?.dominantLoss || normalized?.reasoning?.dominantLossNow || null,
      probableCause: normalized?.reasoning?.probableCause || null,
      forecast: normalized?.forecast || normalized?.prediction || null,
      anomaly: normalized?.anomaly || null,
      drift: normalized?.learning?.driftScore ?? normalized?.driftScore ?? null,
      governableAction: normalized?.governableAction || normalized?.reasoning?.governableAction ||
        normalized?.learning?.governableAction || null,
      variation: normalized?.variation ?? normalized?.reasoning?.variation ?? normalized?.learning?.variation ?? null,
      requestedValue: normalized?.requestedValue ?? normalized?.reasoning?.requestedValue ??
        normalized?.learning?.requestedValue ?? null,
      unit: normalized?.unit || normalized?.reasoning?.unit || normalized?.learning?.unit || null,
      provenance: normalized?.provenance || (normalized.cpsId === 'cpslai1'
        ? buildCpsLai1CognitiveProvenance(normalized) : normalized?.sourceMetadata || null),
    },
  };
};
