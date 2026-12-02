import { N2_POLICY } from './cognitive-integration.mjs';

export const INTER_CPS_CONTEXT_VERSION = '1.0.0';
export const INTER_CPS_CONTEXT_STATUSES = Object.freeze([
  'SYNTHETIC_RELATION_MATCH',
  'INSUFFICIENT_INFORMATION',
  'REJECTED',
  'BLOCKED_NON_SYNTHETIC_INPUT',
]);

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' ? value.trim() : '';
const timestamp = (value) => {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
};
const criterion = (code, status, detail) => ({ code, status, detail });

/**
 * Synthetic-only contract experiment. Does not call or mutate the real N2 evaluator,
 * persistence, HCM, CPS, or network services.
 */
export function evaluateSyntheticInterCpsContext(context, { maxTemporalGapMs } = {}) {
  if (!object(context) || context.dataClassification !== 'SYNTHETIC' || context.provenance?.synthetic !== true) {
    return {
      status: 'BLOCKED_NON_SYNTHETIC_INPUT',
      syntheticOnly: true,
      physicalValidationStatus: 'NOT_ESTABLISHED',
      criteria: [criterion('SYNTHETIC_ONLY_GUARD', 'FAIL', 'This isolated evaluator accepts only explicitly synthetic fixtures.')],
    };
  }

  const criteria = [];
  const sourceObservation = context.observations?.source;
  const targetObservation = context.observations?.target;
  const refs = Array.isArray(context.evidenceReferences) ? context.evidenceReferences : [];
  const metrics = context.knowledge?.metrics;
  const versionsMatch = context.contractVersion === INTER_CPS_CONTEXT_VERSION;
  criteria.push(criterion('CONTRACT_VERSION', versionsMatch ? 'PASS' : 'FAIL', 'Contract version must match 1.0.0.'));

  const sourceIdentityMatch = context.sourceCps === N2_POLICY.provider && context.sourceStation === 'Joining Station';
  criteria.push(criterion('SOURCE_IDENTITY', sourceIdentityMatch ? 'PASS' : 'FAIL', 'Source CPS/station must match the declared CPS-LAI-02 identity.'));
  const targetIdentityMatch = context.targetCps === N2_POLICY.consumer && context.targetStation === N2_POLICY.consumerStation;
  criteria.push(criterion('TARGET_IDENTITY', targetIdentityMatch ? 'PASS' : 'FAIL', 'Target CPS/station must match the declared CPS-LAI-03 identity.'));

  const producerMatch = context.provenance?.producerCps === context.sourceCps &&
    text(context.provenance?.producerOrigin) === `${N2_POLICY.provider}-local-cognitive-service`;
  criteria.push(criterion('PRODUCER_ORIGIN', producerMatch ? 'PASS' : 'FAIL', 'Producer identity and origin must agree with sourceCps.'));
  const syntheticProvenance = context.provenance?.synthetic === true && context.provenance?.sourceClassification === 'SYNTHETIC';
  criteria.push(criterion('SYNTHETIC_PROVENANCE', syntheticProvenance ? 'PASS' : 'FAIL', 'Fixture provenance and source classification must both remain explicitly synthetic.'));
  criteria.push(criterion('KNOWLEDGE_TYPE', context.knowledgeType === 'COGNITIVE_OEE_SUMMARY' ? 'PASS' : 'FAIL', 'Only the proposed cognitive OEE summary type is covered by this fixture evaluator.'));
  criteria.push(criterion('PHYSICAL_VALIDATION_STATUS', context.physicalValidationStatus === 'PENDING_LAI_CONFIRMATION' ? 'PASS' : 'FAIL', 'Synthetic fixtures cannot claim physical validation.'));

  const sourcePiece = text(sourceObservation?.workpieceId);
  const targetPiece = text(targetObservation?.workpieceId);
  const declaredPiece = text(context.workpieceId);
  const workpieceState = !sourcePiece || !targetPiece || !declaredPiece ? 'MISSING'
    : sourcePiece === targetPiece && targetPiece === declaredPiece ? 'PASS' : 'FAIL';
  criteria.push(criterion('WORKPIECE_CORRELATION', workpieceState, 'Top-level and paired observation workpiece IDs must match exactly.'));

  const sourceOperation = text(sourceObservation?.operationId);
  const topOperation = text(context.operationId);
  const targetOperation = text(targetObservation?.operationId);
  const related = context.relatedOperation;
  const operationState = !sourceOperation || !topOperation || !targetOperation || !text(related?.targetOperationId)
    ? 'MISSING'
    : sourceOperation === topOperation && targetOperation === text(related.targetOperationId) &&
      related.relationshipType === 'upstream_context_for' ? 'PASS' : 'FAIL';
  criteria.push(criterion('OPERATION_RELATION', operationState, 'Source operation and declared target operation must match their observations.'));

  const originAt = timestamp(context.timestamps?.originAt);
  const sourceAt = timestamp(context.timestamps?.sourceObservedAt);
  const targetAt = timestamp(context.timestamps?.targetObservedAt);
  const timeOrder = originAt === null || sourceAt === null || targetAt === null ? 'MISSING'
    : originAt <= sourceAt && sourceAt <= targetAt ? 'PASS' : 'FAIL';
  criteria.push(criterion('TEMPORAL_SEQUENCE', timeOrder, 'Expected originAt <= sourceObservedAt <= targetObservedAt.'));
  const gap = sourceAt !== null && targetAt !== null ? targetAt - sourceAt : null;
  const windowState = gap === null || !Number.isFinite(maxTemporalGapMs) ? 'MISSING'
    : gap >= 0 && gap <= maxTemporalGapMs ? 'PASS' : 'FAIL';
  criteria.push(criterion('TEMPORAL_WINDOW', windowState, 'Source-to-target interval must fit the explicit test policy window.'));

  const relevanceState = related?.relevancePurpose === 'sorting_classification_context' ? 'PASS' : 'MISSING';
  criteria.push(criterion('EXPLICIT_RELEVANCE', relevanceState, 'The producer must explicitly declare the context purpose; this remains a claim, not proof.'));

  const sharedMetrics = object(metrics) ? N2_POLICY.sharedMetricNames.filter((name) =>
    typeof metrics[name] === 'number' && Number.isFinite(metrics[name]) && metrics[name] >= 0 && metrics[name] <= 1) : [];
  const cognitiveReady = context.knowledge?.learningReady === true &&
    context.knowledge?.reasoningState === 'available' && context.knowledge?.predictionState === 'generated' &&
    context.knowledge?.recommendationState === 'generated' && sharedMetrics.length === N2_POLICY.sharedMetricNames.length;
  criteria.push(criterion('COGNITIVE_EVIDENCE', cognitiveReady ? 'PASS' : 'MISSING', 'Requires ready cognition, available/generated envelope states, and all finite shared OEE metrics.'));

  const sourceReference = text(sourceObservation?.evidenceReference);
  const targetReference = text(targetObservation?.evidenceReference);
  const evidenceState = sourceReference && targetReference &&
    refs.some((ref) => ref.role === 'source' && ref.reference === sourceReference && ref.classification === 'SYNTHETIC') &&
    refs.some((ref) => ref.role === 'target' && ref.reference === targetReference && ref.classification === 'SYNTHETIC')
    ? 'PASS' : 'MISSING';
  criteria.push(criterion('EVIDENCE_REFERENCES', evidenceState, 'Both observations need matching explicitly synthetic evidence references.'));

  const semanticReferenceState = text(context.semanticReference) ? 'PASS' : 'PENDING';
  criteria.push(criterion('SEMANTIC_REFERENCE', semanticReferenceState, 'No ECLASS IRDI or other semantic identifier is inferred; null remains pending.'));

  const failed = criteria.some((item) => item.status === 'FAIL');
  const missing = criteria.some((item) => item.status === 'MISSING');
  const status = failed ? 'REJECTED' : missing ? 'INSUFFICIENT_INFORMATION' : 'SYNTHETIC_RELATION_MATCH';
  return {
    status,
    syntheticOnly: true,
    physicalValidationStatus: 'NOT_ESTABLISHED',
    declaredRelation: {
      sourceCps: context.sourceCps,
      targetCps: context.targetCps,
      workpieceMatched: workpieceState === 'PASS',
      operationRelationMatched: operationState === 'PASS',
      sharedMetricNames: sharedMetrics,
      semanticReference: context.semanticReference ?? null,
    },
    criteria,
    limitations: [
      'A synthetic contract match does not establish physical station routing or validate the declared operation relation.',
      'The temporal gap is a fixture policy parameter and has not been calibrated at the LAI.',
      'A null semanticReference means no confirmed semantic mapping or ECLASS IRDI is available.',
      'This module does not call or modify the real N2 evaluator and does not write to HCM, databases, CPS, or controllers.',
    ],
  };
}
