const asArray = (value) => (Array.isArray(value) ? value : []);
const clone = (value) => value === undefined ? null : structuredClone(value);

const parseValue = (value) => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return value; }
};

export const decisionRecommendationText = (value) => {
  const parsed = parseValue(value);
  if (typeof parsed === 'string') return parsed.trim();
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
  return String(parsed.text ?? parsed.recommendation ?? '').trim();
};

const candidateFor = (value, provenance, fallbackJustification) => {
  const parsed = parseValue(value);
  const text = decisionRecommendationText(parsed);
  if (!text) return null;
  return {
    recommendation: clone(parsed),
    text,
    provenance: clone(provenance),
    justification: String(parsed?.justification ?? parsed?.rationale ?? fallbackJustification ?? '').trim() || null,
  };
};

export const buildDecisionSupportRecommendations = ({
  cpsId,
  originalRecommendation = null,
  originalTimestamp = null,
  cognitiveAlternatives = [],
  experiences = [],
  qualifications = [],
  experienceAwareRecommendation = null,
  currentContextAvailable = false,
} = {}) => {
  const primaryText = decisionRecommendationText(originalRecommendation);
  const seen = new Set(primaryText ? [primaryText.toLowerCase()] : []);
  const alternatives = [];
  const add = (candidate) => {
    if (!candidate || alternatives.length >= 2) return;
    const key = candidate.text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    alternatives.push(candidate);
  };

  if (currentContextAvailable) {
    asArray(cognitiveAlternatives).forEach((alternative, index) => add(candidateFor(
      alternative,
      { source: 'cognitive_layer', alternativeIndex: index },
      'Explicit alternative supplied by the current Cognitive Layer.'
    )));

    asArray(experiences).forEach((experience) => {
      const qualification = asArray(qualifications).find((item) => item.episodeId === experience.episodeId);
      if (qualification?.eligibilityClassification !== 'EVIDENCE_SUPPORTED') return;
      add(candidateFor(
        experience.historicalRecommendation,
        { source: 'hcm_level1', episodeId: experience.episodeId, knowledgeId: experience.knowledgeId },
        qualification.justification
      ));
    });
  }

  const historicalEvidence = asArray(experiences).map((experience) => {
    const qualification = asArray(qualifications).find((item) => item.episodeId === experience.episodeId) ?? null;
    return {
      episodeId: experience.episodeId ?? null,
      knowledgeId: experience.knowledgeId ?? null,
      historicalRecommendation: clone(experience.historicalRecommendation),
      similarity: clone(experience.similarity ?? null),
      retrievalEvidenceQuality: clone(experience.evidenceQuality ?? null),
      eligibilityClassification: qualification?.eligibilityClassification ?? 'CONTEXT_ONLY',
      qualificationEvidenceQuality: clone(qualification?.evidenceQuality ?? null),
      reasonCodes: clone(qualification?.reasonCodes ?? []),
      limitations: clone(qualification?.uncertainties ?? []),
      provenance: clone(qualification?.provenance ?? experience.origin ?? null),
    };
  });

  return {
    cpsId: String(cpsId ?? '').trim() || null,
    primaryRecommendation: {
      recommendation: clone(originalRecommendation),
      text: primaryText || null,
      provenance: { source: 'cognitive_layer', timestamp: originalTimestamp ?? null },
    },
    currentContextAvailable: Boolean(currentContextAvailable),
    alternatives,
    alternativesStatus: alternatives.length
      ? 'EVIDENCE_SUPPORTED_ALTERNATIVES_AVAILABLE'
      : 'NO_ADDITIONAL_EVIDENCE_SUPPORTED_ALTERNATIVES',
    historicalEvidence,
    experienceAwareRecommendation: clone(experienceAwareRecommendation),
    governance: {
      decisionSupportOnly: true,
      humanEvaluationRequired: true,
      actionExecuted: false,
      ppuAuthorizationGranted: false,
    },
  };
};
