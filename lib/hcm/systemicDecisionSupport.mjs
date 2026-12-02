import { decisionRecommendationText } from './decisionSupportRecommendations.mjs';
import { evaluateExperienceSimilarity, normalizeExperienceCpsId } from './experienceRetrieval.mjs';
import { SYSTEMIC_HCM_CPS_IDS } from './systemicKnowledge.mjs';

const DEFAULT_CPS_ID = 'cpslai1';
const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 10;
const asArray = (value) => Array.isArray(value) ? value : [];
const asObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const first = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const clone = (value) => value === undefined ? null : structuredClone(value);
const normalized = (value) => String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');

const tokens = (value) => new Set(normalized(value).split(/\s+/).filter((token) => token.length > 2));
const textSimilarity = (left, right) => {
  const leftText = normalized(left);
  const rightText = normalized(right);
  if (!leftText || !rightText) return null;
  if (leftText === rightText || leftText.includes(rightText) || rightText.includes(leftText)) return 1;
  const leftTokens = tokens(leftText);
  const rightTokens = tokens(rightText);
  const union = new Set([...leftTokens, ...rightTokens]);
  if (!union.size) return 0;
  return [...leftTokens].filter((token) => rightTokens.has(token)).length / union.size;
};

const primitiveText = (value) => {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  const source = asObject(value);
  return String(first(source.text, source.recommendation, source.summary, source.action, source.value, '')).trim();
};

const historicalRecommendationText = (value) => {
  const candidate = String(decisionRecommendationText(value) || primitiveText(value) || '').trim();
  const normalizedCandidate = normalized(candidate);
  if (!candidate || ['undefined', 'null', 'nan', 'not available', '[object object]'].includes(normalizedCandidate)) return '';
  return candidate;
};

const persistedText = (value, depth = 0) => {
  if (value === null || value === undefined || depth > 3) return '';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map((entry) => persistedText(entry, depth + 1)).filter(Boolean).join(' ');
  return Object.values(value).map((entry) => persistedText(entry, depth + 1)).filter(Boolean).join(' ');
};

const cognitiveContext = (projection = {}) => {
  const cognitive = asObject(projection.cognitive);
  const learning = asObject(cognitive.learning);
  const reasoning = asObject(cognitive.reasoning);
  const prediction = asObject(cognitive.prediction);
  const recommendation = cognitive.recommendation;
  return {
    operationalState: first(reasoning.operationalState, reasoning.physicalOperationalState, prediction.expectedState, learning.state),
    dominantLoss: first(reasoning.dominantLoss, learning.dominantLoss),
    oee: first(reasoning.oee, prediction.oee, prediction.predictedOEE, learning.oee),
    trend: first(learning.trend, prediction.trend),
    learningPattern: first(learning.learningPattern, learning.dominantPattern, learning.pattern),
    recommendation: historicalRecommendationText(recommendation),
  };
};

const decisionTexts = (projection = {}) => asArray(projection?.human?.decisions)
  .map((decision) => primitiveText(first(decision?.action, decision?.decision, decision?.recommendation, decision)))
  .filter(Boolean);

const provenanceFor = (projection = {}) => {
  const candidates = [
    projection?.provenance?.classification,
    ...asArray(projection.evidenceReferences).flatMap((reference) => [
      reference?.classification,
      reference?.before?.classification,
      reference?.after?.classification,
    ]),
    ...(asArray(projection?.human?.observations).length || asArray(projection?.human?.decisions).length || asArray(projection?.human?.feedback).length
      ? ['HUMAN']
      : []),
  ];
  const allowed = ['SYNTHETIC', 'INFERRED', 'HUMAN', 'PHYSICAL'];
  const classifications = [...new Set(candidates.map((value) => String(value || '').toUpperCase()).filter((value) => allowed.includes(value)))];
  return classifications.length ? classifications : ['PROVENANCE UNKNOWN'];
};

const effectivenessFor = (projection = {}) => {
  if (!projection.effectiveness) return null;
  const effectiveness = clone(projection.effectiveness);
  return {
    ...effectiveness,
    causalClaim: false,
    physicalSuccessProven: false,
    interpretation: String(effectiveness?.result || '').toLowerCase() === 'effective'
      ? 'Historical classification only; it does not prove physical success.'
      : 'Historical classification only; no causal or physical-success claim.',
  };
};

export const buildSystemicRetrievalContext = (projection = {}, overrides = {}) => {
  const historical = cognitiveContext(projection);
  return {
    cpsId: normalizeExperienceCpsId(overrides.cpsId || projection?.identity?.cpsId || DEFAULT_CPS_ID),
    operationalState: first(overrides.operationalState, historical.operationalState),
    dominantLoss: first(overrides.dominantLoss, historical.dominantLoss),
    oee: first(overrides.oee, historical.oee),
    trend: first(overrides.trend, historical.trend),
    learningPattern: first(overrides.learningPattern, historical.learningPattern),
    recommendation: first(overrides.recommendation, historical.recommendation),
    decision: first(overrides.decision, decisionTexts(projection).at(-1)),
    search: overrides.search,
  };
};

export const retrieveSystemicDecisionSupport = ({ records = [], currentContext = {}, currentEpisodeId = '', currentKnowledgeId = '', scopeCpsIds = SYSTEMIC_HCM_CPS_IDS, limit = DEFAULT_LIMIT } = {}) => {
  const cpsId = normalizeExperienceCpsId(currentContext.cpsId);
  const explicitSearch = normalized(currentContext.search);
  if (cpsId && !SYSTEMIC_HCM_CPS_IDS.includes(cpsId)) return { status: 'NO_MATCHING_EXPERIENCE', experiences: [], recommendations: [] };
  if (!cpsId && !explicitSearch) return { status: 'NO_MATCHING_EXPERIENCE', experiences: [], recommendations: [] };
  const allowedScope = asArray(scopeCpsIds).map(normalizeExperienceCpsId).filter((candidate) => SYSTEMIC_HCM_CPS_IDS.includes(candidate));
  const boundedLimit = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || DEFAULT_LIMIT));
  const currentRecommendation = first(currentContext.recommendation, currentContext.search);
  const currentDecision = first(currentContext.decision, currentContext.search);

  const experiences = asArray(records)
    .filter((record) => allowedScope.includes(normalizeExperienceCpsId(record?.identity?.cpsId)))
    .filter((record) => explicitSearch || !currentEpisodeId || record?.identity?.episodeId !== currentEpisodeId)
    .filter((record) => explicitSearch || !currentKnowledgeId || record?.identity?.knowledgeId !== currentKnowledgeId)
    .map((record) => {
      const projection = asObject(record.projection);
      const recordCpsId = normalizeExperienceCpsId(record?.identity?.cpsId);
      const historical = cognitiveContext(projection);
      const decisions = decisionTexts(projection);
      const searchableFields = {
        learning: persistedText(projection?.cognitive?.learning),
        reasoning: persistedText(projection?.cognitive?.reasoning),
        recommendation: persistedText(projection?.cognitive?.recommendation),
        decisionHistory: persistedText(projection?.human?.decisions),
      };
      const searchSimilarities = Object.fromEntries(Object.entries(searchableFields).map(([key, value]) => [
        key,
        explicitSearch ? (textSimilarity(explicitSearch, value) ?? 0) : 0,
      ]));
      const searchMatches = Object.entries(searchSimilarities)
        .filter(([, similarity]) => similarity >= 0.5)
        .map(([key]) => `search_${key}`);
      const rawBase = evaluateExperienceSimilarity(currentContext, historical);
      const sameCps = Boolean(cpsId) && recordCpsId === cpsId;
      const base = sameCps ? rawBase : {
        ...rawBase,
        score: rawBase.score === null ? null : Math.max(0, rawBase.score - 20),
        matchedCriteria: asArray(rawBase.matchedCriteria).filter((criterion) => criterion !== 'same_cps'),
        unmatchedCriteria: [...new Set([...asArray(rawBase.unmatchedCriteria), 'same_cps'])],
      };
      const recommendationSimilarity = textSimilarity(currentRecommendation, historical.recommendation);
      const decisionSimilarity = decisions.reduce((best, decision) => Math.max(best, textSimilarity(currentDecision, decision) ?? 0), 0);
      const recommendationMatched = recommendationSimilarity !== null && recommendationSimilarity >= 0.5;
      const decisionMatched = Boolean(currentDecision) && decisionSimilarity >= 0.5;
      const contextualMatches = asArray(base.matchedCriteria).filter((criterion) => criterion !== 'same_cps');
      const matchedCriteria = [
        ...base.matchedCriteria,
        ...(recommendationMatched ? ['similar_recommendation'] : []),
        ...(decisionMatched ? ['similar_decision_history'] : []),
        ...searchMatches,
      ];
      const unavailableCriteria = [
        ...base.unavailableCriteria,
        ...(currentRecommendation && historical.recommendation ? [] : ['similar_recommendation']),
        ...(currentDecision && decisions.length ? [] : ['similar_decision_history']),
      ];
      const score = Number(Math.min(100,
        (base.score ?? 0) * 0.7 +
        (recommendationSimilarity === null ? 0 : recommendationSimilarity * 15) +
        decisionSimilarity * 15 +
        Math.max(...Object.values(searchSimilarities), 0) * 30
      ).toFixed(2));
      const eligible = explicitSearch
        ? searchMatches.length > 0
        : contextualMatches.length > 0 || recommendationMatched || decisionMatched;
      return {
        eligible,
        episodeId: record.identity?.episodeId || null,
        knowledgeId: record.identity?.knowledgeId || null,
        cpsId: recordCpsId || null,
        revision: record.revision || 1,
        provenance: provenanceFor(projection),
        historicalContext: historical,
        historicalRecommendation: historical.recommendation || null,
        decisionHistory: clone(projection?.human?.decisions || []),
        similarity: {
          status: 'evaluated',
          score,
          matchedCriteria,
          unmatchedCriteria: base.unmatchedCriteria,
          unavailableCriteria: [...new Set(unavailableCriteria)],
          justification: matchedCriteria.length
            ? `Matched persisted criteria: ${matchedCriteria.join(', ')}.`
            : 'No persisted similarity criterion matched.',
        },
        effectiveness: effectivenessFor(projection),
      };
    })
    .filter((experience) => experience.eligible)
    .sort((left, right) => right.similarity.score - left.similarity.score || right.revision - left.revision)
    .slice(0, boundedLimit)
    .map(({ eligible, ...experience }) => experience);

  const recommendations = [];
  const seen = new Set();
  for (const experience of experiences) {
    const recommendation = experience.historicalRecommendation;
    const key = normalized(recommendation);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    recommendations.push({
      recommendation,
      cpsId: experience.cpsId,
      episodeId: experience.episodeId,
      knowledgeId: experience.knowledgeId,
      revision: experience.revision,
      provenance: experience.provenance,
      historicalEvidenceOnly: true,
      actionExecuted: false,
    });
  }

  return {
    status: experiences.length ? 'MATCHING_EXPERIENCES_FOUND' : 'NO_MATCHING_EXPERIENCE',
    experiences,
    recommendations,
    safeguards: {
      readOnly: true,
      humanEvaluationRequired: true,
      actionExecuted: false,
      ppuAuthorizationGranted: false,
      externalPublicationEnabled: false,
    },
  };
};
