import { createHash } from 'node:crypto';
import {
  buildQualifiedHistoricalAnalytics,
  isQualifiedPhysicalOee,
} from '../../lib/analytics/cpsLai1PhysicalAnalytics.mjs';
import {
  assertPhysicalPredictionEnvelope,
  CPS_ID,
  PHYSICAL_PREDICTION_CONTRACT,
  PHYSICAL_PREDICTION_TOPIC,
} from './contracts.js';

export const PHYSICAL_PREDICTION_METHOD = 'ROLLING_MEDIAN_OF_QUALIFIED_PHYSICAL_SEQUENCE_DURATIONS_V1';
export const PHYSICAL_PREDICTION_TARGET = 'QUALIFIED_PHYSICAL_SEQUENCE_DURATION';
export const PHYSICAL_SEQUENCE_EXIT_MATCH_TOLERANCE_MS = 2;
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const finite = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const iso = (value) => Number.isFinite(Date.parse(String(value || ''))) ? new Date(value).toISOString() : null;
const quantile = (sorted, p) => {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position); const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
};
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

function qualifiedCycles(records) {
  const analytics = buildQualifiedHistoricalAnalytics(records, { maxSamples: 1000 });
  const oeeCycles = analytics.state.cycleSamples
    .filter((sample) => sample.individuallyObserved === true && sample.completedCountDelta === 1 && sample.durationMs > 0 && sample.cycleIdentity)
    .map((sample) => ({ ...sample, timestamp: iso(sample.cycleIdentity), identityMs: Date.parse(iso(sample.cycleIdentity)) }))
    .filter((sample) => sample.timestamp && Number.isFinite(sample.identityMs));
  const sequences = analytics.state.qualifiedSequenceCycles || [];
  const usedSequences = new Set();
  const matched = [];
  for (const cycle of oeeCycles) {
    const candidates = sequences
      .filter((sequence) => !usedSequences.has(sequence.id))
      .map((sequence) => ({ sequence, deltaMs: Math.abs(Date.parse(sequence.exitAt) - cycle.identityMs) }))
      .filter((candidate) => Number.isFinite(candidate.deltaMs) && candidate.deltaMs <= PHYSICAL_SEQUENCE_EXIT_MATCH_TOLERANCE_MS)
      .sort((left, right) => left.deltaMs - right.deltaMs);
    if (!candidates.length || (candidates[1] && candidates[1].deltaMs === candidates[0].deltaMs)) continue;
    const { sequence, deltaMs } = candidates[0];
    usedSequences.add(sequence.id);
    matched.push({
      durationMs: sequence.durationMs,
      timestamp: iso(sequence.exitAt),
      evidenceId: `sequence:${sequence.id}`,
      sequenceId: sequence.id,
      matchedOeeCycleIdentity: cycle.timestamp,
      exitIdentitySkewMs: deltaMs,
    });
  }
  return matched
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

export class PhysicalPredictionEngine {
  constructor({ minimumCycleSamples = 5, windowSize = 10, now = () => new Date().toISOString() } = {}) {
    this.minimumCycleSamples = minimumCycleSamples;
    this.windowSize = windowSize;
    this.now = now;
    this.pending = null;
    this.evaluated = [];
    this.latestEvaluation = null;
    this.seenCycles = new Set();
    this.historyCycles = [];
  }

  seedHistory(records = []) {
    this.historyCycles = qualifiedCycles(records).slice(-this.windowSize);
    for (const cycle of this.historyCycles) this.seenCycles.add(cycle.evidenceId);
    return this.historyCycles.length;
  }

  initialState(model, reasoningResult, communicationTimeoutMs = 5000) {
    if (reasoningResult?.reasoningState !== 'INACTIVE' ||
        reasoningResult?.activityState !== 'INACTIVE' ||
        reasoningResult?.communicationState !== 'CURRENT') return null;
    const sourceAt = Date.parse(reasoningResult.timestamp || '');
    const now = Date.parse(this.now());
    if (!Number.isFinite(sourceAt) || !Number.isFinite(now) || sourceAt > now || now - sourceAt > communicationTimeoutMs) return null;
    return this.#state('INACTIVE', reasoningResult.timestamp, model, {
      activity: 'INACTIVE', communication: 'CURRENT', cycles: this.historyCycles,
    });
  }

  observe({ payload, modelBefore, modelAfter, recordsBefore, record, activityState, communicationState }) {
    if (!isQualifiedPhysicalOee(payload)) return null;
    const activity = String(activityState || payload.measurementWindow?.oeeClassification?.state || 'UNKNOWN').toUpperCase();
    const communicationRaw = String(communicationState || 'UNKNOWN').toUpperCase();
    const communication = communicationRaw === 'LOST' ? 'COMMUNICATION_LOST' : communicationRaw;
    const timestamp = iso(payload.timestamp || payload.calculatedAt);
    if (!timestamp) return null;
    const cyclesAfter = qualifiedCycles([...(recordsBefore || []), record]);
    this.historyCycles = cyclesAfter.slice(-this.windowSize);
    if (communication === 'COMMUNICATION_LOST') { this.pending = null; return this.#state('COMMUNICATION_LOST', timestamp, modelBefore, { activity, communication, cycles: this.historyCycles }); }
    const newlyQualifiedCycles = cyclesAfter.filter((cycle) => !this.seenCycles.has(cycle.evidenceId));
    for (const cycle of newlyQualifiedCycles) {
      this.seenCycles.add(cycle.evidenceId);
      if (this.seenCycles.size > 50000) this.seenCycles.delete(this.seenCycles.values().next().value);
      if (this.pending && Date.parse(cycle.timestamp) > Date.parse(this.pending.issuedAt)) {
        const absoluteErrorMs = Math.abs(cycle.durationMs - this.pending.predictedMs);
        const baselineErrorMs = Math.abs(cycle.durationMs - this.pending.persistenceMs);
        this.latestEvaluation = {
          predictionId: this.pending.predictionId,
          predictedMs: this.pending.predictedMs,
          observedMs: cycle.durationMs,
          absoluteErrorMs,
          persistencePredictedMs: this.pending.persistenceMs,
          persistenceAbsoluteErrorMs: baselineErrorMs,
          observedAt: cycle.timestamp,
          observedSequenceId: cycle.sequenceId,
          matchedOeeCycleIdentity: cycle.matchedOeeCycleIdentity,
          exitIdentitySkewMs: cycle.exitIdentitySkewMs,
          modelVersionAtIssue: this.pending.modelVersion,
        };
        this.evaluated.push({ absoluteErrorMs, squaredErrorMs: absoluteErrorMs ** 2, baselineAbsoluteErrorMs: baselineErrorMs, baselineSquaredErrorMs: baselineErrorMs ** 2 });
        this.pending = null;
      }
    }
    if (activity === 'INACTIVE' || activity === 'INACTIVE_HOLD') { this.pending = null; return this.#state('INACTIVE', timestamp, modelBefore, { activity: 'INACTIVE', communication, cycles: this.historyCycles }); }
    if (activity !== 'ACTIVE' || communication !== 'CURRENT') { this.pending = null; return this.#state('INSUFFICIENT_EVIDENCE', timestamp, modelBefore, { activity, communication, reason: 'Current productive activity and communication evidence are required.', cycles: this.historyCycles }); }

    if (this.pending) return null;
    const priorCycles = cyclesAfter.filter((cycle) => Date.parse(cycle.timestamp) <= Date.parse(timestamp)).slice(-this.windowSize);
    const priorDurations = priorCycles.map((cycle) => cycle.durationMs);
    if (priorDurations.length < this.minimumCycleSamples) return this.#state('INSUFFICIENT_EVIDENCE', timestamp, modelAfter, { activity, communication, observedCycles: priorDurations.length, reason: 'The configured minimum of qualified completed cycles has not been met.', cycles: priorCycles });

    const predictedMs = median(priorDurations);
    const medianAbsoluteDeviationMs = median(priorDurations.map((value) => Math.abs(value - predictedMs)));
    const ordered = [...priorDurations].sort((a, b) => a - b);
    const issuedAt = this.now();
    const forecast = {
      predictionId: `pp1-${hash([modelAfter?.modelVersion, priorCycles.at(-1).evidenceId, issuedAt]).slice(0, 16)}`,
      issuedAt,
      predictedMs,
      persistenceMs: priorDurations.at(-1),
      sourceCycleEvidenceId: priorCycles.at(-1).evidenceId,
      sourceSequenceId: priorCycles.at(-1).sequenceId,
      sourceCycleTimestamp: priorCycles.at(-1).timestamp,
      sampleCount: priorDurations.length,
      modelVersion: modelAfter?.modelVersion,
    };
    this.pending = forecast;
    return this.#envelope('PREDICTION_GENERATED', timestamp, modelAfter, {
      activity, communication,
      predictionId: forecast.predictionId,
      predictedValues: { nextCompleteCycleDurationMs: predictedMs },
      observedValues: {
        latestCompleteCycleDurationMs: priorCycles.at(-1).durationMs,
        latestQualifiedSequenceDurationMs: priorCycles.at(-1).durationMs,
        ...(this.latestEvaluation ? { evaluatedForecastCycleDurationMs: this.latestEvaluation.observedMs } : {}),
      },
      errors: this.latestEvaluation ? {
        predictionId: this.latestEvaluation.predictionId,
        absoluteErrorMs: this.latestEvaluation.absoluteErrorMs,
        persistenceBaselineAbsoluteErrorMs: this.latestEvaluation.persistenceAbsoluteErrorMs,
      } : { absoluteErrorMs: null, persistenceBaselineAbsoluteErrorMs: null },
      evidence: {
        qualified: true,
        references: priorCycles.map(({ evidenceId, timestamp: at, sequenceId, matchedOeeCycleIdentity, exitIdentitySkewMs }) => ({ id: evidenceId, timestamp: at, sequenceId, matchedOeeCycleIdentity, exitIdentitySkewMs })),
        sourceCycleEvidenceId: priorCycles.at(-1).evidenceId,
        sourceSequenceId: priorCycles.at(-1).sequenceId,
        matchedOeeCycleIdentity: priorCycles.at(-1).matchedOeeCycleIdentity,
        referencePrecedesTarget: true,
      },
      dispersion: { medianAbsoluteDeviationMs, q10Ms: quantile(ordered, 0.1), q90Ms: quantile(ordered, 0.9), observedRangeMs: ordered.at(-1) - ordered[0] },
      evaluationMetrics: this.#metrics(),
      horizon: 'Next newly completed productive cycle; no fixed wall-clock horizon.',
      sampleCount: priorDurations.length,
      issuedAt,
      modelVersionAtIssue: modelAfter?.modelVersion,
      latestEvaluation: this.latestEvaluation,
    });
  }

  #state(state, timestamp, model, { activity = 'UNKNOWN', communication = 'UNKNOWN', reason = null, observedCycles = 0, cycles = this.historyCycles } = {}) {
    const windowCycles = cycles.slice(-this.windowSize);
    return this.#envelope(state, timestamp, model, {
      activity, communication, reason, observedCycles,
      predictionId: `pp1-${hash([model?.modelVersion, state, timestamp]).slice(0, 16)}`,
      predictedValues: {}, observedValues: {}, errors: {},
      evidence: { qualified: true, references: windowCycles.map(({ evidenceId, timestamp: at }) => ({ id: evidenceId, timestamp: at })), referencePrecedesTarget: true },
      dispersion: null, evaluationMetrics: this.#metrics(),
      horizon: 'Next newly completed productive cycle.', sampleCount: windowCycles.length,
    });
  }

  markCommunicationLost(model) {
    this.pending = null;
    return this.#state('COMMUNICATION_LOST', this.now(), model, { activity: 'UNKNOWN', communication: 'COMMUNICATION_LOST', reason: 'The established communication freshness timeout elapsed.', cycles: this.historyCycles });
  }

  markCommunicationRecovered(model, reasoningResult) {
    const inactive = reasoningResult?.reasoningState === 'INACTIVE';
    return this.#state(inactive ? 'INACTIVE' : 'INSUFFICIENT_EVIDENCE', reasoningResult.timestamp || this.now(), model, {
      activity: inactive ? 'INACTIVE' : 'UNKNOWN', communication: 'CURRENT',
      reason: inactive ? null : 'Communication recovered; a new qualified productive observation is required before forecasting.',
      cycles: this.historyCycles,
    });
  }

  #metrics() {
    const values = this.evaluated;
    const mean = (items) => items.length ? items.reduce((sum, value) => sum + value, 0) / items.length : null;
    return {
      evaluatedForecastCount: values.length,
      maeMs: mean(values.map((item) => item.absoluteErrorMs)),
      rmseMs: values.length ? Math.sqrt(mean(values.map((item) => item.squaredErrorMs))) : null,
      persistenceMaeMs: mean(values.map((item) => item.baselineAbsoluteErrorMs)),
      persistenceRmseMs: values.length ? Math.sqrt(mean(values.map((item) => item.baselineSquaredErrorMs))) : null,
      persistenceBaseline: 'Latest previously observed qualified cycle duration.',
      methodology: PHYSICAL_PREDICTION_METHOD,
    };
  }

  #envelope(state, timestamp, model, details) {
    const evaluatedAt = this.now();
    return assertPhysicalPredictionEnvelope({
      contractVersion: PHYSICAL_PREDICTION_CONTRACT, schemaVersion: '1.0', cpsId: CPS_ID,
      outputTopic: PHYSICAL_PREDICTION_TOPIC,
      predictionState: state,
      predictionId: details.predictionId,
      timestamp, evaluatedAt, issuedAt: details.issuedAt || evaluatedAt,
      modelVersion: model?.modelVersion || 'unavailable', modelStatus: model?.modelStatus || 'INSUFFICIENT_EVIDENCE',
      method: PHYSICAL_PREDICTION_METHOD,
      target: { measure: PHYSICAL_PREDICTION_TARGET, description: 'Elapsed time from qualified physical PieceAtEntry through PieceAtMiddle to PieceAtExit.' },
      horizon: details.horizon,
      predictedValues: details.predictedValues, observedValues: details.observedValues,
      errors: details.errors, dispersion: details.dispersion,
      latestEvaluation: details.latestEvaluation || null,
      evidence: { ...details.evidence, evidenceCount: details.sampleCount },
      evaluationMetrics: details.evaluationMetrics,
      activityState: details.activity, communicationState: details.communication,
      reason: details.reason || null,
      limitations: [
        'Cycle-duration forecasts use qualified completed-cycle evidence only; high dispersion is reported as a historical interval, not a guaranteed bound.',
        'Predictive reference, forecast and evaluation observations use only qualified physical sequence durations matched to an individually observed OEE cycle exit; unmatched OEE durations are not used.',
        'OEE and Performance forecasts are withheld until the MQTT evidence has a defined non-overlapping target horizon and enough independent productive-window outcomes.',
        'Mechanical failure and actual product quality are not predicted.',
        'Forecast evaluation metrics are in-memory and reset when this service restarts; Learning checkpoint data is unchanged.',
      ],
      parameters: {
        minimumCycleSamples: this.minimumCycleSamples,
        rollingWindowSize: this.windowSize,
        exitIdentityMatchToleranceMs: PHYSICAL_SEQUENCE_EXIT_MATCH_TOLERANCE_MS,
      },
    });
  }
}
