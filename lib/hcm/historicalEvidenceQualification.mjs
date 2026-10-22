export const HISTORICAL_EVIDENCE_POLICY_VERSION = 'hcm-level1-b2a-v1';

export const EVIDENCE_CONDITION_STATUS = Object.freeze({
  SATISFIED: 'satisfied',
  FAILED: 'failed',
  UNVERIFIABLE: 'unverifiable',
  NOT_APPLICABLE: 'not_applicable',
});

export const HISTORICAL_EVIDENCE_REASON_CODES = Object.freeze({
  EXPERIENCE_IDENTITY_CONFIRMED: 'EXPERIENCE_IDENTITY_CONFIRMED',
  EXPERIENCE_IDENTITY_INVALID: 'EXPERIENCE_IDENTITY_INVALID',
  GOVERNANCE_EPISODE_EXCLUDED: 'GOVERNANCE_EPISODE_EXCLUDED',
  KNOWLEDGE_EPISODE_ASSOCIATION_CONFIRMED: 'KNOWLEDGE_EPISODE_ASSOCIATION_CONFIRMED',
  KNOWLEDGE_EPISODE_ASSOCIATION_INVALID: 'KNOWLEDGE_EPISODE_ASSOCIATION_INVALID',
  TEMPORAL_ORDER_CONFIRMED: 'TEMPORAL_ORDER_CONFIRMED',
  KNOWLEDGE_PRECEDES_EPISODE: 'KNOWLEDGE_PRECEDES_EPISODE',
  TEMPORAL_EVIDENCE_INCOMPLETE: 'TEMPORAL_EVIDENCE_INCOMPLETE',
  SEMANTIC_CONTEXT_COMPATIBLE: 'SEMANTIC_CONTEXT_COMPATIBLE',
  SEMANTIC_CONTEXT_DIVERGENT: 'SEMANTIC_CONTEXT_DIVERGENT',
  CURRENT_CONTEXT_MISSING: 'CURRENT_CONTEXT_MISSING',
  HISTORICAL_CONTEXT_MISSING: 'HISTORICAL_CONTEXT_MISSING',
  METRICS_COMPARABLE: 'METRICS_COMPARABLE',
  METRIC_SCALE_INVALID: 'METRIC_SCALE_INVALID',
  METRIC_UNIT_MISMATCH: 'METRIC_UNIT_MISMATCH',
  METRIC_SOURCE_MISMATCH: 'METRIC_SOURCE_MISMATCH',
  METRIC_CALCULATION_VERSION_MISMATCH: 'METRIC_CALCULATION_VERSION_MISMATCH',
  METRIC_PROVENANCE_MISSING: 'METRIC_PROVENANCE_MISSING',
  EVALUATION_WINDOWS_COMPARABLE: 'EVALUATION_WINDOWS_COMPARABLE',
  EVALUATION_WINDOWS_INVALID: 'EVALUATION_WINDOWS_INVALID',
  EVALUATION_WINDOWS_MISSING: 'EVALUATION_WINDOWS_MISSING',
  HUMAN_DECISION_AUTHENTICATED: 'HUMAN_DECISION_AUTHENTICATED',
  HUMAN_DECISION_UNAUTHENTICATED: 'HUMAN_DECISION_UNAUTHENTICATED',
  HUMAN_DECISION_MISSING: 'HUMAN_DECISION_MISSING',
  EXECUTION_INDEPENDENTLY_CONFIRMED: 'EXECUTION_INDEPENDENTLY_CONFIRMED',
  EXECUTION_EVIDENCE_INVALID: 'EXECUTION_EVIDENCE_INVALID',
  EXECUTION_EVIDENCE_MISSING: 'EXECUTION_EVIDENCE_MISSING',
  CONFOUNDERS_ASSESSED: 'CONFOUNDERS_ASSESSED',
  CONCURRENT_INTERVENTIONS_PRESENT: 'CONCURRENT_INTERVENTIONS_PRESENT',
  CONFOUNDER_ASSESSMENT_MISSING: 'CONFOUNDER_ASSESSMENT_MISSING',
  OBSERVED_RESULT_QUALIFIED: 'OBSERVED_RESULT_QUALIFIED',
  FEEDBACK_LINK_INVALID: 'FEEDBACK_LINK_INVALID',
  OBSERVED_RESULT_UNTRUSTED: 'OBSERVED_RESULT_UNTRUSTED',
  OBSERVED_RESULT_MISSING: 'OBSERVED_RESULT_MISSING',
  HUMAN_REVIEW_NOT_EVALUATED: 'HUMAN_REVIEW_NOT_EVALUATED',
});

const S = EVIDENCE_CONDITION_STATUS;
const asArray = (value) => (Array.isArray(value) ? value : []);
const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();
const timestamp = (value) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const finite = (value) => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value));
const condition = (id, status, reasonCodes, details, essential = true) => ({
  id,
  status,
  essential,
  reasonCodes: asArray(reasonCodes),
  details: details ?? null,
});

const metricScaleValid = (metrics) => {
  const values = ['oee', 'availability', 'performance', 'quality']
    .filter((key) => finite(metrics?.[key]))
    .map((key) => Number(metrics[key]));
  return values.length > 0 && values.every((value) => value >= 0 && value <= 1);
};

const identityCondition = ({ experience, episode }) => {
  const governance = experience?.governance === true ||
    normalized(experience?.type).includes('governance') ||
    normalized(experience?.trigger).includes('governance') ||
    normalized(episode?.trigger).includes('governance') ||
    normalized(episode?.contextSnapshot?.eventType).includes('governance');
  if (governance) return condition('experience_identity', S.FAILED, ['GOVERNANCE_EPISODE_EXCLUDED']);
  const valid = Boolean(experience?.episodeId && experience?.knowledgeId && normalized(experience?.origin?.source) === 'level1');
  return valid
    ? condition('experience_identity', S.SATISFIED, ['EXPERIENCE_IDENTITY_CONFIRMED'])
    : condition('experience_identity', S.FAILED, ['EXPERIENCE_IDENTITY_INVALID']);
};

const associationCondition = ({ experience, knowledgeItem }) => {
  if (!knowledgeItem) return condition('knowledge_episode_association', S.UNVERIFIABLE, ['KNOWLEDGE_EPISODE_ASSOCIATION_INVALID'], 'Associated Level 1 knowledge record was not supplied.');
  const valid = knowledgeItem.episodeId === experience?.episodeId &&
    knowledgeItem.knowledgeId === experience?.knowledgeId &&
    normalized(knowledgeItem.source) === 'level1';
  return valid
    ? condition('knowledge_episode_association', S.SATISFIED, ['KNOWLEDGE_EPISODE_ASSOCIATION_CONFIRMED'])
    : condition('knowledge_episode_association', S.FAILED, ['KNOWLEDGE_EPISODE_ASSOCIATION_INVALID']);
};

const temporalCondition = ({ experience, episode, knowledgeItem, decisionEvidence, executionEvidence, feedbackEvidence, effectivenessEvidence }) => {
  const times = {
    episodeStart: timestamp(episode?.startedAt ?? experience?.origin?.episodeStartedAt),
    knowledge: timestamp(knowledgeItem?.timestamp ?? knowledgeItem?.createdAt ?? experience?.origin?.knowledgeTimestamp),
    decision: timestamp(decisionEvidence?.decidedAt ?? decisionEvidence?.timestamp),
    execution: timestamp(executionEvidence?.timestamp),
    feedback: timestamp(feedbackEvidence?.timestamp),
    result: timestamp(effectivenessEvidence?.timestamp),
  };
  if (times.episodeStart !== null && times.knowledge !== null && times.knowledge < times.episodeStart) {
    return condition('temporal_integrity', S.FAILED, ['KNOWLEDGE_PRECEDES_EPISODE'], times);
  }
  if (Object.values(times).some((value) => value === null)) {
    return condition('temporal_integrity', S.UNVERIFIABLE, ['TEMPORAL_EVIDENCE_INCOMPLETE'], times);
  }
  const ordered = times.episodeStart <= times.knowledge && times.knowledge <= times.decision &&
    times.decision <= times.execution && times.execution <= times.feedback && times.feedback <= times.result;
  return ordered
    ? condition('temporal_integrity', S.SATISFIED, ['TEMPORAL_ORDER_CONFIRMED'], times)
    : condition('temporal_integrity', S.FAILED, ['TEMPORAL_EVIDENCE_INCOMPLETE'], times);
};

const semanticCondition = ({ experience, currentContext }) => {
  const historical = experience?.historicalContext ?? {};
  if (!currentContext || !Object.keys(currentContext).some((key) => key !== 'cpsId' && currentContext[key] !== null && currentContext[key] !== undefined && currentContext[key] !== '')) {
    return condition('semantic_context_compatibility', S.UNVERIFIABLE, ['CURRENT_CONTEXT_MISSING']);
  }
  const pairs = [
    ['cpsId', currentContext.cpsId, experience?.origin?.cpsId],
    ['operationalState', currentContext.operationalState, historical.operationalState],
    ['dominantLoss', currentContext.dominantLoss, historical.dominantLoss],
  ];
  if (pairs.some(([, current]) => !text(current))) {
    return condition('semantic_context_compatibility', S.UNVERIFIABLE, ['CURRENT_CONTEXT_MISSING'], { comparedFields: pairs });
  }
  if (pairs.some(([, , prior]) => !text(prior))) {
    return condition('semantic_context_compatibility', S.UNVERIFIABLE, ['HISTORICAL_CONTEXT_MISSING'], { comparedFields: pairs });
  }
  const divergent = pairs.filter(([, current, prior]) => normalized(current) !== normalized(prior)).map(([key]) => key);
  return divergent.length
    ? condition('semantic_context_compatibility', S.FAILED, ['SEMANTIC_CONTEXT_DIVERGENT'], { divergentFields: divergent })
    : condition('semantic_context_compatibility', S.SATISFIED, ['SEMANTIC_CONTEXT_COMPATIBLE'], { comparedFields: pairs.map(([key]) => key) });
};

const metricsCondition = ({ effectivenessEvidence, metricProvenance }) => {
  if (!effectivenessEvidence?.beforeMetrics || !effectivenessEvidence?.afterMetrics) {
    return condition('metric_comparability', S.UNVERIFIABLE, ['METRIC_PROVENANCE_MISSING']);
  }
  if (!metricScaleValid(effectivenessEvidence.beforeMetrics) || !metricScaleValid(effectivenessEvidence.afterMetrics)) {
    return condition('metric_comparability', S.FAILED, ['METRIC_SCALE_INVALID']);
  }
  const before = metricProvenance?.before;
  const after = metricProvenance?.after;
  if (!before?.unit || !after?.unit || !before?.source || !after?.source || !before?.calculationVersion || !after?.calculationVersion) {
    return condition('metric_comparability', S.UNVERIFIABLE, ['METRIC_PROVENANCE_MISSING']);
  }
  const failures = [];
  if (normalized(before.unit) !== normalized(after.unit)) failures.push('METRIC_UNIT_MISMATCH');
  if (normalized(before.source) !== normalized(after.source)) failures.push('METRIC_SOURCE_MISMATCH');
  if (text(before.calculationVersion) !== text(after.calculationVersion)) failures.push('METRIC_CALCULATION_VERSION_MISMATCH');
  return failures.length
    ? condition('metric_comparability', S.FAILED, failures)
    : condition('metric_comparability', S.SATISFIED, ['METRICS_COMPARABLE'], { unit: before.unit, source: before.source, calculationVersion: before.calculationVersion });
};

const windowsCondition = ({ evaluationWindows, executionEvidence }) => {
  const before = evaluationWindows?.before;
  const after = evaluationWindows?.after;
  const times = { beforeFrom: timestamp(before?.from), beforeTo: timestamp(before?.to), execution: timestamp(executionEvidence?.timestamp), afterFrom: timestamp(after?.from), afterTo: timestamp(after?.to) };
  if (Object.values(times).some((value) => value === null) || !finite(before?.sampleCount) || !finite(after?.sampleCount)) {
    return condition('evaluation_window_comparability', S.UNVERIFIABLE, ['EVALUATION_WINDOWS_MISSING'], times);
  }
  const valid = before.complete === true && after.complete === true && Number(before.sampleCount) > 0 && Number(after.sampleCount) > 0 &&
    times.beforeFrom < times.beforeTo && times.beforeTo <= times.execution && times.execution <= times.afterFrom && times.afterFrom < times.afterTo;
  return valid
    ? condition('evaluation_window_comparability', S.SATISFIED, ['EVALUATION_WINDOWS_COMPARABLE'], times)
    : condition('evaluation_window_comparability', S.FAILED, ['EVALUATION_WINDOWS_INVALID'], times);
};

const decisionCondition = ({ decisionEvidence, experience }) => {
  if (!decisionEvidence) return condition('human_decision_provenance', S.UNVERIFIABLE, ['HUMAN_DECISION_MISSING']);
  const valid = decisionEvidence.episodeId === experience?.episodeId && decisionEvidence.decisionType === 'human' &&
    decisionEvidence.identitySource === 'SERVER_SESSION' && text(decisionEvidence.authenticationId) &&
    text(decisionEvidence.decidedBy) && text(decisionEvidence.action) && text(decisionEvidence.rationale);
  return valid
    ? condition('human_decision_provenance', S.SATISFIED, ['HUMAN_DECISION_AUTHENTICATED'])
    : condition('human_decision_provenance', S.FAILED, ['HUMAN_DECISION_UNAUTHENTICATED']);
};

const executionCondition = ({ executionEvidence, decisionEvidence, experience }) => {
  if (!executionEvidence) return condition('independent_execution_evidence', S.UNVERIFIABLE, ['EXECUTION_EVIDENCE_MISSING']);
  const valid = text(executionEvidence.executionId) && executionEvidence.episodeId === experience?.episodeId &&
    executionEvidence.decisionId === decisionEvidence?.decisionId && normalized(executionEvidence.status) === 'confirmed' &&
    text(executionEvidence.source) && timestamp(executionEvidence.timestamp) !== null && text(executionEvidence.action);
  return valid
    ? condition('independent_execution_evidence', S.SATISFIED, ['EXECUTION_INDEPENDENTLY_CONFIRMED'])
    : condition('independent_execution_evidence', S.FAILED, ['EXECUTION_EVIDENCE_INVALID']);
};

const confounderCondition = ({ confounderAssessment }) => {
  if (!confounderAssessment || normalized(confounderAssessment.status) !== 'assessed') {
    return condition('confounder_assessment', S.UNVERIFIABLE, ['CONFOUNDER_ASSESSMENT_MISSING']);
  }
  const concurrent = asArray(confounderAssessment.concurrentInterventions);
  return concurrent.length
    ? condition('confounder_assessment', S.FAILED, ['CONCURRENT_INTERVENTIONS_PRESENT'], { concurrentInterventions: concurrent })
    : condition('confounder_assessment', S.SATISFIED, ['CONFOUNDERS_ASSESSED'], { factors: asArray(confounderAssessment.factors) });
};

const outcomeCondition = ({ effectivenessEvidence, feedbackEvidence, executionEvidence, metricCondition }) => {
  if (!effectivenessEvidence) return condition('observed_result_quality', S.UNVERIFIABLE, ['OBSERVED_RESULT_MISSING']);
  if (!feedbackEvidence?.eventId || effectivenessEvidence.feedbackEventId !== feedbackEvidence.eventId) {
    return condition('observed_result_quality', S.FAILED, ['FEEDBACK_LINK_INVALID']);
  }
  if (
    metricCondition.status !== S.SATISFIED ||
    !executionEvidence ||
    !text(effectivenessEvidence.result) ||
    effectivenessEvidence.trustedForScoring === false ||
    asArray(effectivenessEvidence.warnings).length > 0
  ) {
    return condition('observed_result_quality', S.FAILED, ['OBSERVED_RESULT_UNTRUSTED']);
  }
  return condition('observed_result_quality', S.SATISFIED, ['OBSERVED_RESULT_QUALIFIED']);
};

export const qualifyHistoricalEvidence = (input = {}) => {
  const experience = input.experience ?? {};
  const decisionEvidence = input.decisionEvidence ?? experience.humanDecision ?? null;
  const effectivenessEvidence = input.effectivenessEvidence ?? experience.effectiveness ?? null;
  const conditions = [
    identityCondition({ experience, episode: input.episode }),
    associationCondition({ experience, knowledgeItem: input.knowledgeItem }),
    temporalCondition({ ...input, experience, decisionEvidence, effectivenessEvidence }),
    semanticCondition({ experience, currentContext: input.currentContext }),
  ];
  const metricResult = metricsCondition({ effectivenessEvidence, metricProvenance: input.metricProvenance });
  conditions.push(
    metricResult,
    windowsCondition({ evaluationWindows: input.evaluationWindows, executionEvidence: input.executionEvidence }),
    decisionCondition({ decisionEvidence, experience }),
    executionCondition({ executionEvidence: input.executionEvidence, decisionEvidence, experience }),
    confounderCondition({ confounderAssessment: input.confounderAssessment }),
    outcomeCondition({ effectivenessEvidence, feedbackEvidence: input.feedbackEvidence, executionEvidence: input.executionEvidence, metricCondition: metricResult })
  );

  const essentialSatisfied = conditions.filter((item) => item.essential).every((item) => item.status === S.SATISFIED);
  const eligibilityClassification = essentialSatisfied ? 'EVIDENCE_SUPPORTED' : 'CONTEXT_ONLY';
  const byStatus = (status) => conditions.filter((item) => item.status === status).map((item) => item.id);
  const reasonCodes = [...new Set(conditions.flatMap((item) => item.reasonCodes))];
  const uncertainties = conditions
    .filter((item) => item.status === S.UNVERIFIABLE)
    .map((item) => `${item.id}: evidence is unavailable or cannot be verified.`);

  return {
    episodeId: experience.episodeId ?? null,
    knowledgeId: experience.knowledgeId ?? null,
    eligibilityClassification,
    conditions,
    satisfiedConditions: byStatus(S.SATISFIED),
    failedConditions: byStatus(S.FAILED),
    unverifiableConditions: byStatus(S.UNVERIFIABLE),
    notApplicableConditions: byStatus(S.NOT_APPLICABLE),
    evidenceQuality: {
      status: essentialSatisfied ? 'qualified' : 'insufficient',
      conditionCount: conditions.length,
      satisfiedCount: byStatus(S.SATISFIED).length,
      failedCount: byStatus(S.FAILED).length,
      unverifiableCount: byStatus(S.UNVERIFIABLE).length,
      numericScore: null,
    },
    provenance: {
      experience: structuredClone(experience.origin ?? {}),
      episodeId: experience.episodeId ?? null,
      knowledgeId: experience.knowledgeId ?? null,
      decisionId: decisionEvidence?.decisionId ?? null,
      executionId: input.executionEvidence?.executionId ?? null,
      feedbackEventId: input.feedbackEvidence?.eventId ?? null,
      effectivenessId: effectivenessEvidence?.effectivenessId ?? null,
      metricProvenance: structuredClone(input.metricProvenance ?? null),
    },
    reasonCodes,
    allowedUses: eligibilityClassification === 'EVIDENCE_SUPPORTED'
      ? ['historical_context', 'explicit_suggestion_prioritization', 'human_review_input']
      : ['historical_context'],
    prohibitedUses: ['automatic_recommendation_replacement', 'causal_claim', 'automatic_authorization', 'automatic_execution'],
    justification: eligibilityClassification === 'EVIDENCE_SUPPORTED'
      ? 'All essential evidence predicates are satisfied; historical support remains non-causal and advisory.'
      : 'One or more essential predicates failed or could not be verified; the experience is contextual only.',
    uncertainties,
    evaluationPolicyVersion: HISTORICAL_EVIDENCE_POLICY_VERSION,
    humanReviewStatus: 'NOT_EVALUATED',
    humanReviewReasonCode: 'HUMAN_REVIEW_NOT_EVALUATED',
    proposedRecommendationAdjustment: 'NONE',
    recommendationModified: false,
    executionAuthorized: false,
    actionExecuted: false,
  };
};
