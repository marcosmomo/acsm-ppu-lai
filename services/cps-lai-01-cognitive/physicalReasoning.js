import { createHash } from 'node:crypto';
import {
  isQualifiedPhysicalHealth,
  isQualifiedPhysicalOee,
  qualifyHistoricalOperationalRecord,
  qualifiedHistoricalOeeEvidenceId,
} from '../../lib/analytics/cpsLai1PhysicalAnalytics.mjs';
import {
  assertPhysicalReasoningEnvelope,
  CPS_ID,
  PHYSICAL_REASONING_CONTRACT,
  PHYSICAL_REASONING_TOPIC,
} from './contracts.js';

export const PHYSICAL_REASONING_METHOD = 'REFERENCE_PRIOR_QUALIFIED_STATISTICAL_COMPARISON_V1';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const finite = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const iso = (value) => Number.isFinite(Date.parse(String(value || ''))) ? new Date(value).toISOString() : null;
const topicType = (topic) => topic.endsWith('/oee') ? 'oee' : topic.endsWith('/health') ? 'health' : topic.endsWith('/data') ? 'telemetry' : 'operational_state';

function recordFor(topic, payload) {
  return { cpsId: CPS_ID, recordType: topicType(topic), topic, sourceTimestamp: iso(payload?.calculatedAt || payload?.timestamp), payload, provenance: { sourceTopic: topic } };
}

function activityState(payload) {
  const value = String(payload?.measurementWindow?.oeeClassification?.state || payload?.physicalActivity?.state || payload?.evidence?.activityState || payload?.operationalState || '').toUpperCase();
  if (['INACTIVE', 'INACTIVE_HOLD', 'STOPPED', 'INACTIVE_WINDOW_EXCEEDED'].includes(value)) return 'INACTIVE';
  if (['ACTIVE', 'CURRENT', 'RUNNING', 'RECENT'].includes(value)) return 'ACTIVE';
  return 'UNKNOWN';
}

function communicationState(payload) {
  if (payload?.communication?.dataFresh === false || payload?.communication?.available === false ||
      String(payload?.communication?.state || '').toUpperCase() === 'COMMUNICATION_LOST' ||
      String(payload?.healthState || '').toUpperCase() === 'COMMUNICATION_LOST') return 'LOST';
  if (payload?.communication?.dataFresh === true || payload?.communication?.available === true) return 'CURRENT';
  return 'UNKNOWN';
}

function evidenceIdentity(topic, payload) {
  if (topic.endsWith('/oee')) return `oee:${qualifiedHistoricalOeeEvidenceId(payload) || hash([payload?.measurementWindow?.startedAt, payload?.oee, payload?.production])}`;
  if (topic.endsWith('/health')) return `health:${hash([payload?.evidence?.lastEvaluationId, payload?.healthState, payload?.evaluationState, payload?.health, payload?.communication?.dataFresh, payload?.communication?.available, payload?.criteria])}`;
  if (topic.endsWith('/status')) return `status:${hash([payload?.operationalState, payload?.operationMode, payload?.physicalActivity?.lastActivityAt, payload?.communication?.dataFresh])}`;
  return `telemetry:${hash([payload?.PieceAtEntry, payload?.PieceAtMiddle, payload?.PieceAtExit, payload?.SlideRetracted, payload?.SlideExtended, payload?.physicalActivity?.lastActivityAt, payload?.communication?.dataFresh])}`;
}

function compare(indicator, observed, reference, { minimumReferenceSamples, zScoreThreshold }) {
  if (observed === null || !reference || Number(reference.count || 0) < minimumReferenceSamples || !Number.isFinite(reference.mean)) return null;
  const sd = finite(reference.standardDeviation);
  const value = { observed, count: reference.count, mean: reference.mean, median: reference.median, standardDeviation: sd, min: reference.min, max: reference.max };
  if (sd === null || sd <= 0) return { reference: value, deviation: null, evaluated: false };
  const zScore = (observed - reference.mean) / sd;
  return {
    reference: value,
    evaluated: true,
    deviation: Math.abs(zScore) >= zScoreThreshold ? {
      indicator, observed, referenceMean: reference.mean, referenceMedian: reference.median,
      standardDeviation: sd, zScore, threshold: zScoreThreshold,
      direction: zScore < 0 ? 'BELOW_REFERENCE' : 'ABOVE_REFERENCE',
      interpretation: 'Statistical deviation from the qualified learned reference; not a fault diagnosis.',
    } : null,
  };
}

export class PhysicalReasoningEngine {
  constructor({ minimumReferenceSamples = 5, zScoreThreshold = 2, communicationTimeoutMs = 5000, now = () => new Date().toISOString() } = {}) {
    this.minimumReferenceSamples = minimumReferenceSamples;
    this.zScoreThreshold = zScoreThreshold;
    this.communicationTimeoutMs = communicationTimeoutMs;
    this.now = now;
    this.seenEvidence = new Set();
    this.lastEvidence = null;
    this.lastCommunicationEvidence = null;
    this.lastResult = null;
  }

  #resolveCommunication(payload) {
    const explicit = communicationState(payload);
    const now = Date.parse(this.now());
    const sourceAt = Date.parse(payload?.timestamp || payload?.publishedAt || payload?.calculatedAt || '');
    const timestampCurrent = Number.isFinite(now) && Number.isFinite(sourceAt) && sourceAt <= now && now - sourceAt <= this.communicationTimeoutMs;
    if (explicit === 'LOST') {
      this.lastCommunicationEvidence = { state: 'LOST', receivedAt: now };
      return 'LOST';
    }
    if (explicit !== 'UNKNOWN' && timestampCurrent) {
      this.lastCommunicationEvidence = { state: explicit, receivedAt: now };
      return explicit;
    }
    const prior = this.lastCommunicationEvidence;
    if (prior?.state === 'LOST') return 'LOST';
    if (prior?.state === 'CURRENT' && Number.isFinite(now) && now - prior.receivedAt <= this.communicationTimeoutMs) return 'CURRENT';
    return 'UNKNOWN';
  }

  evaluate(topic, payload, referenceModel, { comparisonsEnabled = true } = {}) {
    const record = recordFor(topic, payload);
    if (!record.sourceTimestamp || !qualifyHistoricalOperationalRecord(record)) return null;
    const identity = evidenceIdentity(topic, payload);
    const communication = this.#resolveCommunication(payload);
    if (this.seenEvidence.has(identity)) {
      const receivedAt = Date.parse(this.now());
      const sourceAt = Date.parse(record.sourceTimestamp);
      const current = Number.isFinite(receivedAt) && Number.isFinite(sourceAt) &&
        sourceAt <= receivedAt && receivedAt - sourceAt <= this.communicationTimeoutMs;
      if (current && communicationState(payload) !== 'LOST' && this.lastEvidence) {
        this.lastEvidence.receivedAt = receivedAt;
      }
      return null;
    }
    this.seenEvidence.add(identity);
    if (this.seenEvidence.size > 50000) this.seenEvidence.delete(this.seenEvidence.values().next().value);
    this.lastEvidence = { identity, topic, timestamp: record.sourceTimestamp, receivedAt: Date.parse(this.now()) };
    return this.#build(topic, payload, referenceModel, this.lastEvidence, comparisonsEnabled, communication);
  }

  observeCommunication(topic, payload, referenceModel) {
    if (!topic.endsWith('/status')) return null;
    const previous = this.lastCommunicationEvidence?.state || 'UNKNOWN';
    const communication = this.#resolveCommunication(payload);
    if (communication === 'LOST' || communication !== 'CURRENT') return null;
    this.lastCommunicationEvidence.topic = topic;
    this.lastCommunicationEvidence.timestamp = iso(payload?.timestamp || payload?.publishedAt || payload?.calculatedAt);
    this.lastCommunicationEvidence.payload = payload;
    const state = activityState(payload) === 'INACTIVE' ? 'INACTIVE' : 'INSUFFICIENT_EVIDENCE';
    if (previous !== 'LOST' && this.lastResult?.reasoningState !== 'COMMUNICATION_LOST') return null;
    const timestamp = iso(payload?.timestamp || payload?.publishedAt || payload?.calculatedAt);
    if (!timestamp) return null;
    const evidence = {
      identity: `communication-recovery:${hash([topic, timestamp, state])}`,
      topic, timestamp, receivedAt: Date.parse(this.now()),
    };
    return this.#build(topic, payload, referenceModel, evidence, false, 'CURRENT');
  }

  evaluateFreshness(referenceModel) {
    const latest = this.lastCommunicationEvidence?.state === 'CURRENT' ? this.lastCommunicationEvidence : this.lastEvidence;
    if (!latest || !Number.isFinite(latest.receivedAt)) return null;
    const ageMs = Date.parse(this.now()) - latest.receivedAt;
    if (ageMs <= this.communicationTimeoutMs || this.lastResult?.reasoningState === 'COMMUNICATION_LOST') return null;
    this.lastCommunicationEvidence = { state: 'LOST', receivedAt: Date.parse(this.now()) };
    const source = this.lastEvidence || latest;
    return this.#build(source.topic, { timestamp: source.timestamp, communication: { dataFresh: false, dataAgeMs: ageMs } }, referenceModel, { ...source, identity: `${source.identity || `communication:${source.timestamp}`}:communication-lost` }, Boolean(this.lastEvidence), 'LOST');
  }

  #build(topic, payload, referenceModel, evidence, comparisonsEnabled = true, communicationOverride = null) {
    const profiles = referenceModel?.learnedProfiles || {};
    const performance = profiles.operationalPerformance?.perWindowMetrics || {};
    const observedValues = {};
    const referenceValues = {};
    const deviations = [];
    let evaluatedIndicators = 0;
    const add = (indicator, observed, reference) => {
      if (observed === null) return;
      observedValues[indicator] = observed;
      const result = compare(indicator, observed, reference, this);
      if (!result) return;
      referenceValues[indicator] = result.reference;
      if (result.evaluated) evaluatedIndicators += 1;
      if (result.deviation) deviations.push(result.deviation);
    };
    const oee = payload?.oee || {};
    if (comparisonsEnabled && isQualifiedPhysicalOee(payload)) {
      add('oee', finite(oee.current), performance.oee);
      add('availability', finite(oee.availability), performance.availability);
      add('performance', finite(oee.performance), performance.performance);
      add('quality', finite(oee.quality), performance.quality);
      add('cycleDurationMs', finite(payload?.production?.lastCycleTimeMs), profiles.productionCycles?.durationMs);
    }
    if (comparisonsEnabled && isQualifiedPhysicalHealth(payload)) add('health', finite(payload?.health ?? payload?.current ?? payload?.score), profiles.qualifiedPhysicalSequences?.healthScores);
    const nonConforming = Array.isArray(payload?.criteria?.nonConforming) ? payload.criteria.nonConforming : [];
    if (comparisonsEnabled && nonConforming.length) deviations.push({ indicator: 'sequenceConformity', observed: 'NON_CONFORMING', criteria: nonConforming.map((item) => item?.id || item).filter(Boolean), interpretation: 'Qualified operational criterion was non-conforming; not a mechanical fault diagnosis.' });

    const activity = activityState(payload);
    const communication = communicationOverride || communicationState(payload);
    let reasoningState;
    if (communication === 'LOST') {
      deviations.length = 0;
      reasoningState = 'COMMUNICATION_LOST';
    } else if (activity === 'INACTIVE') {
      deviations.length = 0;
      reasoningState = 'INACTIVE';
    }
    else if (!referenceModel || referenceModel.modelStatus === 'INSUFFICIENT_EVIDENCE' || evaluatedIndicators === 0) reasoningState = 'INSUFFICIENT_EVIDENCE';
    else reasoningState = deviations.length ? 'DEVIATION_DETECTED' : 'NORMAL';
    const interpretation = {
      NORMAL: 'Current qualified physical evidence is statistically compatible with the learned reference.',
      DEVIATION_DETECTED: 'A statistical or operational deviation was observed; this is not a fault diagnosis.',
      INACTIVE: 'No productive reasoning is emitted while qualified evidence indicates physical inactivity.',
      INSUFFICIENT_EVIDENCE: 'Current or historical qualified evidence is insufficient for a grounded comparison.',
      COMMUNICATION_LOST: 'Current physical evidence is unavailable according to the established communication-freshness criterion.',
    }[reasoningState];
    const evaluatedAt = this.now();
    const envelope = assertPhysicalReasoningEnvelope({
      contractVersion: PHYSICAL_REASONING_CONTRACT, schemaVersion: '1.0', cpsId: CPS_ID,
      outputTopic: PHYSICAL_REASONING_TOPIC, reasoningMethod: PHYSICAL_REASONING_METHOD,
      reasoningId: `pr1-${hash([referenceModel?.modelVersion, evidence.identity, reasoningState, deviations]).slice(0, 16)}`,
      reasoningState, timestamp: evidence.timestamp, evaluatedAt,
      modelVersion: referenceModel?.modelVersion || 'unavailable', modelStatus: referenceModel?.modelStatus || 'INSUFFICIENT_EVIDENCE',
      observedValues, referenceValues, deviations,
      evidence: { references: [{ id: evidence.identity, topic, timestamp: evidence.timestamp }], qualified: true, referencePrecedesObservation: true },
      evidenceCount: 1, activityState: activity, communicationState: communication,
      interpretation,
      limitations: [
        'Experimental statistical reasoning; deviations are not fault diagnoses.',
        'Health represents qualified criteria conformity, not complete mechanical integrity.',
        'Quality may be experimentally assumed and is not validated product quality.',
        `Statistical comparison requires at least ${this.minimumReferenceSamples} reference samples and |z| >= ${this.zScoreThreshold}.`,
      ],
      parameters: { minimumReferenceSamples: this.minimumReferenceSamples, zScoreThreshold: this.zScoreThreshold, communicationTimeoutMs: this.communicationTimeoutMs },
    });
    this.lastResult = envelope;
    return envelope;
  }
}
