const CPS_ID = 'CPSLAI1';

const INFORMATIONAL_ACTIONS = new Set([
  'MAINTAIN_OPERATIONAL_CONDITIONS',
  'INVESTIGATE_OR_MONITOR_DEVIATION',
  'REQUEST_HUMAN_EVALUATION',
  'MONITOR_NEXT_QUALIFIED_CYCLES',
  'NONE',
  'CONTINUE_ACQUISITION',
  'VERIFY_CONNECTIVITY',
]);

const normalized = (value) => String(value || '').trim().toUpperCase();
const validTimestamp = (value) => Number.isFinite(Date.parse(String(value || '')));

/**
 * Read-only governance projection for the physical recommendation panel.
 * It deliberately never creates a governed action or authorizes execution.
 */
export function evaluatePhysicalRecommendationGovernance({
  recommendation,
  profile,
  ppuCycleState,
} = {}) {
  const base = {
    governanceStatus: 'NOT_EVALUATED',
    applicablePolicy: 'Not available',
    governanceDecision: 'No operational authorization',
    humanReviewRequirement: recommendation?.requiresHumanReview ? 'Required' : 'Not required',
    decisionRationale: 'No governance assessment is available.',
    recommendationReference: recommendation?.recommendationId || 'Not available',
    decisionTimestamp: validTimestamp(recommendation?.timestamp) ? recommendation.timestamp : null,
    actionAuthorization: 'NOT_AUTHORIZED',
    executionStatus: 'NOT_EXECUTED',
  };

  if (!recommendation) return base;
  if (normalized(recommendation.cpsId) !== CPS_ID) {
    return { ...base, governanceStatus: 'IDENTITY_MISMATCH', decisionRationale: 'The recommendation CPS identity does not match CPS-LAI-01.' };
  }

  const communication = normalized(recommendation.communicationState);
  if (communication !== 'CURRENT') {
    return {
      ...base,
      governanceStatus: communication === 'LOST' || communication === 'COMMUNICATION_LOST' ? 'COMMUNICATION_LOST' : 'INSUFFICIENT_CONTEXT',
      decisionRationale: communication === 'LOST' || communication === 'COMMUNICATION_LOST'
        ? 'Communication is not current; no operational action may be considered.'
        : 'Current communication could not be established from the supplied physical evidence.',
    };
  }

  const cycle = normalized(ppuCycleState || profile?.plugCycleStatus);
  if (cycle !== 'ACTIVE') {
    return {
      ...base,
      governanceStatus: cycle ? 'PPU_CYCLE_NOT_ACTIVE' : 'PPU_CYCLE_UNKNOWN',
      decisionRationale: 'The existing Plug cycle is not confirmed active. Plug approval is lifecycle state only and does not authorize an operational action.',
    };
  }

  const profileCps = normalized(profile?.cpsId);
  if (!profile || (profileCps && profileCps !== CPS_ID) || normalized(profile?.status) !== 'APPROVED') {
    return {
      ...base,
      governanceStatus: profile ? 'GOVERNANCE_PROFILE_NOT_APPROVED' : 'GOVERNANCE_PROFILE_UNAVAILABLE',
      decisionRationale: 'An approved, CPS-matched governance profile is required to evaluate this recommendation.',
    };
  }

  const policyValue = normalized(profile?.policies?.recommendation);
  const policyName = `${profile.profileId || 'CPS-LAI-01 profile'} · recommendation`;
  const policyLabel = policyValue ? `${policyName} (${policyValue})` : 'No matching recommendation policy';
  const state = normalized(recommendation.recommendationState);
  const action = normalized(recommendation.action);

  if (state === 'COMMUNICATION_LOST') {
    return { ...base, governanceStatus: 'COMMUNICATION_LOST', applicablePolicy: policyLabel, decisionRationale: 'Communication-loss guidance is informational; no operational action is authorized.' };
  }
  if (state === 'INACTIVE') {
    return { ...base, governanceStatus: 'INACTIVE', applicablePolicy: policyLabel, governanceDecision: 'No action required', decisionRationale: 'The recommendation reports no production activity while communication is current; no intervention is needed.' };
  }
  if (state === 'INSUFFICIENT_EVIDENCE') {
    return { ...base, governanceStatus: 'INSUFFICIENT_EVIDENCE', applicablePolicy: policyLabel, decisionRationale: 'The evidence is insufficient for a governance assessment or operational authorization.' };
  }
  const qualifiedEvidenceCount = Number(recommendation.evidenceCount);
  const evidenceReferences = recommendation?.evidence?.references;
  if (!Number.isFinite(qualifiedEvidenceCount) || qualifiedEvidenceCount < 1 || !Array.isArray(evidenceReferences) || evidenceReferences.length === 0) {
    return { ...base, governanceStatus: 'INSUFFICIENT_EVIDENCE', applicablePolicy: policyLabel, decisionRationale: 'No qualified evidence count and traceable evidence reference are both available; governance will not infer authorization.' };
  }
  if (!INFORMATIONAL_ACTIONS.has(action)) {
    return { ...base, governanceStatus: 'NO_SEMANTIC_POLICY_MATCH', applicablePolicy: policyLabel, decisionRationale: 'No existing policy semantically matches this suggested action; it remains informational and unauthorized.' };
  }
  if (!policyValue) {
    return { ...base, governanceStatus: 'NO_APPLICABLE_POLICY', applicablePolicy: policyLabel, decisionRationale: 'No recommendation policy exists in the active profile. No automatic authorization is inferred.' };
  }
  if (policyValue !== 'ALLOW') {
    return { ...base, governanceStatus: 'POLICY_DOES_NOT_ALLOW', applicablePolicy: policyLabel, decisionRationale: `The existing recommendation policy is ${policyValue}, not ALLOW. No operational action is authorized.` };
  }
  if (recommendation.requiresHumanReview === true || state === 'HUMAN_REVIEW_REQUIRED') {
    return {
      ...base,
      governanceStatus: 'HUMAN_REVIEW_REQUIRED',
      applicablePolicy: policyLabel,
      governanceDecision: 'Human review required; no operational authorization',
      humanReviewRequirement: 'Required before any operational decision',
      decisionRationale: 'The recommendation requires human evaluation. The existing governed-action approval path needs a concrete policy-matched action and is not invoked for this informational recommendation.',
    };
  }

  return {
    ...base,
    governanceStatus: 'INFORMATIONAL_ONLY',
    applicablePolicy: policyLabel,
    governanceDecision: 'Allow informational guidance only',
    decisionRationale: 'The active profile permits recommendation information only. This is not authorization to perform an operational action.',
  };
}
