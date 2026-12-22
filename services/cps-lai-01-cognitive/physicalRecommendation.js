import { createHash } from 'node:crypto';
import {
  assertPhysicalRecommendationEnvelope,
  CPS_ID,
  PHYSICAL_RECOMMENDATION_CONTRACT,
  PHYSICAL_RECOMMENDATION_TOPIC,
} from './contracts.js';

export const PHYSICAL_RECOMMENDATION_METHOD = 'DETERMINISTIC_EVIDENCE_RULES_V1';
export const PERSISTENT_DEVIATION_EVALUATIONS = 3;
export const MIN_EVALUATED_FORECASTS_FOR_MONITORING = 5;
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso = (value) => Number.isFinite(Date.parse(String(value || ''))) ? new Date(value).toISOString() : null;

function evidenceReferences(reasoning, prediction) {
  const references = [];
  for (const item of reasoning?.evidence?.references || []) {
    references.push({ source: 'PHYSICAL_REASONING', id: item.id || reasoning.reasoningId, timestamp: iso(item.timestamp || reasoning.timestamp) });
  }
  for (const item of prediction?.evidence?.references || []) {
    references.push({ source: 'PHYSICAL_PREDICTION', id: item.id, sequenceId: item.sequenceId || null, timestamp: iso(item.timestamp || null) });
  }
  return references.filter((item) => item.id);
}

export class PhysicalRecommendationEngine {
  constructor({ now = () => new Date().toISOString(), persistentDeviationEvaluations = PERSISTENT_DEVIATION_EVALUATIONS, minimumEvaluatedForecasts = MIN_EVALUATED_FORECASTS_FOR_MONITORING } = {}) {
    this.now = now;
    this.persistentDeviationEvaluations = persistentDeviationEvaluations;
    this.minimumEvaluatedForecasts = minimumEvaluatedForecasts;
    this.lastFingerprint = null;
    this.lastRecommendation = null;
    this.lastReasoningId = null;
    this.consecutiveDeviations = 0;
  }

  evaluate({ model, reasoning, prediction }) {
    if (!reasoning && !prediction) return null;
    const reasoningId = reasoning?.reasoningId || null;
    const predictionId = prediction?.predictionId || null;
    const reasoningState = reasoning?.reasoningState || 'INSUFFICIENT_EVIDENCE';
    const predictionState = prediction?.predictionState || 'INSUFFICIENT_EVIDENCE';
    const activityState = reasoning?.activityState || prediction?.activityState || 'UNKNOWN';
    const communicationState = reasoning?.communicationState || prediction?.communicationState || 'UNKNOWN';
    const fingerprint = hash({ reasoningId, predictionId, reasoningState, predictionState, activityState, communicationState });
    if (fingerprint === this.lastFingerprint) return null;
    const newReasoningEvaluation = Boolean(reasoningId && reasoningId !== this.lastReasoningId);
    if (newReasoningEvaluation) {
      if (reasoningState === 'DEVIATION_DETECTED') this.consecutiveDeviations += 1;
      else this.consecutiveDeviations = 0;
      this.lastReasoningId = reasoningId;
    }

    const modelVersion = model?.modelVersion || reasoning?.modelVersion || prediction?.modelVersion || 'unavailable';
    let recommendationState;
    let action;
    let description;
    let rationale;
    let requiresHumanReview = false;
    let references = evidenceReferences(reasoning, prediction);
    let evidenceCount = 0;
    const limitations = [
      'Informational decision support only; this message does not authorize or execute physical actions.',
      'Statistical deviations are not fault diagnoses; no physical setpoints, expected benefits, or confidence percentages are inferred.',
      'Prediction-based monitoring uses only the same qualified physical sequence-duration target and is not compared with Reasoning cycle-duration metrics.',
      'AAS technical characteristics are not used unless separately supplied as validated, relevant evidence; actual product quality and mechanical integrity are not inferred.',
    ];

    if (reasoningState === 'COMMUNICATION_LOST' || predictionState === 'COMMUNICATION_LOST' || communicationState === 'COMMUNICATION_LOST' || communicationState === 'LOST') {
      recommendationState = 'COMMUNICATION_LOST';
      action = 'VERIFY_CONNECTIVITY';
      description = 'Verify the communication path between the CPS-LAI-01 adapter and the MQTT infrastructure.';
      rationale = 'The shared physical communication-freshness mechanism reports communication loss.';
      references = reasoning?.evidence?.references?.length ? references.filter((item) => item.source === 'PHYSICAL_REASONING') : references;
      evidenceCount = reasoning?.evidenceCount || 0;
    } else if (activityState === 'INACTIVE' && communicationState === 'CURRENT') {
      recommendationState = 'INACTIVE';
      action = 'NONE';
      description = 'No productive activity is currently indicated; no intervention is required.';
      rationale = 'Physical communication is current while the shared activity assessment indicates inactivity.';
      evidenceCount = reasoning?.evidenceCount || prediction?.evidence?.evidenceCount || 0;
    } else if (communicationState !== 'CURRENT' || !reasoning || reasoningState === 'INSUFFICIENT_EVIDENCE' || !model || model.modelStatus === 'INSUFFICIENT_EVIDENCE') {
      recommendationState = 'INSUFFICIENT_EVIDENCE';
      action = 'CONTINUE_ACQUISITION';
      description = 'Continue acquiring qualified physical evidence before considering operational guidance.';
      rationale = 'Current communication, productive context, or learned reference evidence is insufficient for a grounded recommendation.';
      evidenceCount = reasoning?.evidenceCount || prediction?.evidence?.evidenceCount || 0;
    } else if (reasoningState === 'DEVIATION_DETECTED') {
      requiresHumanReview = this.consecutiveDeviations >= this.persistentDeviationEvaluations;
      recommendationState = requiresHumanReview ? 'HUMAN_REVIEW_REQUIRED' : 'RECOMMENDATION_GENERATED';
      action = requiresHumanReview ? 'REQUEST_HUMAN_EVALUATION' : 'INVESTIGATE_OR_MONITOR_DEVIATION';
      description = requiresHumanReview
        ? 'A persistent qualified deviation warrants evaluation by a human specialist.'
        : 'Investigate or monitor the qualified statistical/operational deviation; this is not a fault diagnosis.';
      rationale = `${this.consecutiveDeviations} distinct consecutive qualified reasoning evaluations reported deviations; the experimental human-review rule is ${this.persistentDeviationEvaluations}.`;
      evidenceCount = reasoning?.evidenceCount || references.length;
      references = [
        ...references,
        ...(reasoning?.deviations || []).map((item, index) => ({ source: 'PHYSICAL_REASONING_DEVIATION', id: `${reasoningId || 'reasoning'}:${item.indicator || index}`, indicator: item.indicator || null, timestamp: iso(reasoning?.timestamp) })),
      ];
    } else {
      const forecastCount = Number(prediction?.evaluationMetrics?.evaluatedForecastCount || 0);
      const predictedDuration = Number(prediction?.predictedValues?.nextCompleteCycleDurationMs);
      const priorQualifiedDuration = Number(prediction?.observedValues?.latestQualifiedSequenceDurationMs ?? prediction?.observedValues?.latestCompleteCycleDurationMs);
      const targetCompatible = prediction?.target?.measure === 'QUALIFIED_PHYSICAL_SEQUENCE_DURATION';
      const supportedIncrease = targetCompatible && forecastCount >= this.minimumEvaluatedForecasts &&
        ['PREDICTION_GENERATED', 'PREDICTION_EVALUATED'].includes(predictionState) &&
        Number.isFinite(predictedDuration) && Number.isFinite(priorQualifiedDuration) && predictedDuration > priorQualifiedDuration;
      if (supportedIncrease) {
        recommendationState = 'RECOMMENDATION_GENERATED';
        action = 'MONITOR_NEXT_QUALIFIED_CYCLES';
        description = 'Monitor the next qualified physical cycles to determine whether the longer predicted sequence duration persists.';
        rationale = `The evaluated rolling-median forecast (${forecastCount} evaluated forecasts) exceeds the latest observed qualified sequence duration; this supports monitoring only, not corrective action.`;
        evidenceCount = prediction.evidence?.evidenceCount || references.length;
      } else {
        recommendationState = 'NO_ACTION_REQUIRED';
        action = 'MAINTAIN_OPERATIONAL_CONDITIONS';
        description = 'Current qualified physical evidence is compatible with the learned reference; maintain observed operational conditions.';
        rationale = 'Physical Reasoning reports NORMAL with current communication; no intervention is indicated.';
        evidenceCount = reasoning?.evidenceCount || references.length;
      }
    }

    const timestamp = iso(this.now()) || new Date().toISOString();
    const envelope = assertPhysicalRecommendationEnvelope({
      contractVersion: PHYSICAL_RECOMMENDATION_CONTRACT,
      schemaVersion: '1.0',
      method: PHYSICAL_RECOMMENDATION_METHOD,
      cpsId: CPS_ID,
      outputTopic: PHYSICAL_RECOMMENDATION_TOPIC,
      recommendationId: `prc1-${fingerprint.slice(0, 16)}`,
      timestamp,
      recommendationState,
      action,
      description,
      rationale,
      modelVersion,
      modelStatus: model?.modelStatus || reasoning?.modelStatus || prediction?.modelStatus || 'INSUFFICIENT_EVIDENCE',
      reasoningId,
      predictionId,
      activityState,
      communicationState,
      evidence: { references: [...new Map(references.map((item) => [`${item.source}:${item.id}`, item])).values()], reasoningState, predictionState },
      evidenceCount: Math.max(0, Number.isInteger(evidenceCount) ? evidenceCount : 0),
      requiresHumanReview,
      limitations,
    });
    this.lastFingerprint = fingerprint;
    this.lastRecommendation = envelope;
    return envelope;
  }
}
