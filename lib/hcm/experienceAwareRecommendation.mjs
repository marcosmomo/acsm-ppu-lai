import { hasCurrentExperienceContext } from './experienceRetrieval.mjs';

const MINIMUM_SIMILARITY_SCORE = 50;
const MINIMUM_EVIDENCE_QUALITY_SCORE = 75;

const asArray = (value) => (Array.isArray(value) ? value : []);
const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();
const clone = (value) => value === undefined ? null : structuredClone(value);

const isOperationalExperience = (experience) => {
  const governanceMarker = [
    experience?.type,
    experience?.trigger,
    experience?.origin?.type,
    experience?.origin?.domain,
  ].some((value) => normalized(value).includes('governance'));
  return Boolean(
    experience?.episodeId &&
    experience?.knowledgeId &&
    normalized(experience?.origin?.source) === 'level1' &&
    experience?.eligibility?.eligible !== false &&
    experience?.governance !== true &&
    experience?.status !== 'open' &&
    !governanceMarker
  );
};

const isSimilar = (experience) =>
  experience?.similarity?.status === 'evaluated' &&
  Number.isFinite(Number(experience?.similarity?.score)) &&
  Number(experience.similarity.score) >= MINIMUM_SIMILARITY_SCORE;

const hasTrustedOutcome = (experience) =>
  experience?.effectiveness?.trustedForScoring === true &&
  experience?.effectiveness?.causalClaim !== true &&
  asArray(experience?.effectiveness?.warnings).length === 0 &&
  Number(experience?.evidenceQuality?.score) >= MINIMUM_EVIDENCE_QUALITY_SCORE;

const provenanceFor = (experience) => ({
  episodeId: experience.episodeId,
  knowledgeId: experience.knowledgeId,
  cpsId: experience.origin?.cpsId ?? null,
  source: experience.origin?.source ?? null,
  episodeStartedAt: experience.origin?.episodeStartedAt ?? null,
  knowledgeTimestamp: experience.origin?.knowledgeTimestamp ?? null,
  similarityStatus: experience.similarity?.status ?? null,
  similarityScore: experience.similarity?.score ?? null,
  evidenceQualityScore: experience.evidenceQuality?.score ?? null,
  evidenceWarnings: clone(experience.evidenceQuality?.warnings ?? []),
});

const outcomeFor = (experience) => {
  if (!experience?.effectiveness) return null;
  const trusted = hasTrustedOutcome(experience);
  return {
    recordedClassification: experience.effectiveness.result ?? null,
    observedOutcomeSummary: trusted ? experience.effectiveness.experienceLearned ?? null : null,
    recordedNarrativeExcluded: !trusted && Boolean(experience.effectiveness.experienceLearned),
    trustedForRecommendationInfluence: trusted,
    causalClaim: false,
    warnings: clone(experience.effectiveness.warnings ?? []),
  };
};

export const buildExperienceAwareRecommendation = ({
  cpsId,
  currentContext = {},
  originalRecommendation = null,
  experiences = [],
} = {}) => {
  const preservedRecommendation = clone(originalRecommendation);
  const operationalExperiences = asArray(experiences).filter(isOperationalExperience);
  const currentContextAvailable = hasCurrentExperienceContext({ ...currentContext, cpsId });
  const similarExperiences = operationalExperiences.filter(isSimilar);
  const primary = similarExperiences[0] ?? operationalExperiences[0] ?? null;
  const trustedExperiences = similarExperiences.filter(hasTrustedOutcome);
  const limitations = [
    'Historical similarity is contextual and is not proof of effectiveness or causality.',
    'Phase B.1 does not modify the original Recommendation and does not execute actions.',
  ];

  let historicalInfluenceStatus;
  let experienceAwareExplanation;
  if (!currentContextAvailable) {
    historicalInfluenceStatus = 'awaiting_current_context';
    experienceAwareExplanation = 'Awaiting current CPS cognitive context';
  } else if (!operationalExperiences.length) {
    historicalInfluenceStatus = 'no_eligible_historical_experience';
    experienceAwareExplanation = 'No eligible historical experience available';
  } else if (!similarExperiences.length) {
    historicalInfluenceStatus = 'no_similar_historical_experience';
    experienceAwareExplanation = 'No eligible historical experience available';
    limitations.push(`Retrieved operational episodes did not reach the ${MINIMUM_SIMILARITY_SCORE}/100 contextual similarity threshold.`);
  } else if (!trustedExperiences.length) {
    historicalInfluenceStatus = 'context_only_insufficient_evidence';
    experienceAwareExplanation = 'Historical context available — insufficient evidence for recommendation influence';
    limitations.push('Historical outcomes with missing or invalid metrics are excluded from recommendation influence.');
  } else {
    historicalInfluenceStatus = 'context_only_validated_evidence';
    experienceAwareExplanation = 'Historical context is sufficiently documented for review, but remains informational in Phase B.1.';
  }

  if (primary?.effectiveness?.result === 'effective') {
    limitations.push(
      primary.effectiveness.trustedForScoring
        ? 'The recorded effective classification does not establish that the historical action caused the observed outcome.'
        : 'The recorded effective classification has untrusted metrics and cannot support an improvement or causal claim.'
    );
  }

  return {
    cpsId: text(cpsId) || null,
    originalRecommendation: preservedRecommendation,
    historicalContextAvailable: operationalExperiences.length > 0,
    matchedExperienceIds: similarExperiences.map((experience) => experience.episodeId),
    similarityScore: primary?.similarity?.score ?? null,
    evidenceQuality: primary ? clone(primary.evidenceQuality) : null,
    historicalRecommendation: primary?.historicalRecommendation ?? null,
    observedOutcome: outcomeFor(primary),
    outcomeEvidenceTrusted: primary ? hasTrustedOutcome(primary) : false,
    historicalInfluenceStatus,
    experienceAwareExplanation,
    limitations,
    provenance: operationalExperiences.map(provenanceFor),
    actionExecuted: false,
    recommendationModified: false,
  };
};

export const EXPERIENCE_AWARE_THRESHOLDS = Object.freeze({
  minimumSimilarityScore: MINIMUM_SIMILARITY_SCORE,
  minimumEvidenceQualityScore: MINIMUM_EVIDENCE_QUALITY_SCORE,
});
