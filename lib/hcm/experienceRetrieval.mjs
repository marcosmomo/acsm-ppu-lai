const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 10;

const asArray = (value) => (Array.isArray(value) ? value : []);
const asObject = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const text = (value) => String(value ?? '').trim();
const normalizedText = (value) => text(value).toLowerCase();
const finiteNumber = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const validDate = (value) => {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
};
const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

export const hasCurrentExperienceContext = (context = {}) =>
  Boolean(
    text(context.operationalState) ||
    text(context.dominantLoss) ||
    finiteNumber(context.oee) !== null ||
    text(context.trend) ||
    text(context.learningPattern)
  );

export const normalizeExperienceCpsId = (value) =>
  normalizedText(value)
    .replace(/[^a-z0-9]/g, '')
    .replace(/([a-z])0+(\d)/g, '$1$2');

const getOriginalKnowledge = (item) => asObject(item?.originalKnowledge);

const getHistoricalContext = (episode, knowledgeItem) => {
  const original = getOriginalKnowledge(knowledgeItem);
  const localAssessment = asObject(original?.knowledge?.localAssessment);
  const learning = asObject(original.learning);
  const reasoning = asObject(original.reasoning);
  const prediction = asObject(original.prediction);
  const contextSnapshot = asObject(episode?.contextSnapshot);
  return {
    operationalState: firstPresent(
      reasoning.physicalOperationalState,
      prediction.expectedState,
      contextSnapshot.operationalState,
      contextSnapshot.physicalOperationalState,
      contextSnapshot.state
    ),
    dominantLoss: firstPresent(reasoning.dominantLoss, localAssessment.dominantLoss),
    oee: finiteNumber(firstPresent(
      original?.knowledge?.oee,
      localAssessment.oee,
      original?.observed?.rawMetrics?.oee?.oee,
      episode?.metrics?.oee,
      episode?.oee
    )),
    trend: firstPresent(
      learning.trend,
      learning?.metrics?.oee?.trend,
      prediction.trend,
      localAssessment.trend
    ),
    learningPattern: firstPresent(
      learning.learningPattern,
      learning.dominantPattern,
      localAssessment.learningPattern
    ),
    recommendation: firstPresent(
      original.recommendation?.text,
      original.recommendation,
      reasoning.recommendation,
      localAssessment.recommendation,
      episode?.recommendation
    ),
    evidence: firstPresent(
      reasoning.evidence,
      localAssessment.evidence,
      original.evidence,
      learning.evidence
    ),
  };
};

export const isGovernanceEpisode = (episode, events = []) => {
  const trigger = normalizedText(episode?.trigger);
  const contextType = normalizedText(
    firstPresent(episode?.contextSnapshot?.eventType, episode?.contextSnapshot?.type)
  );
  return trigger.includes('governance') ||
    contextType.includes('governance') ||
    asArray(events).some((event) => normalizedText(event?.eventType).startsWith('governance_'));
};

const metricScaleIsValid = (metrics) => {
  const values = ['oee', 'availability', 'performance', 'quality']
    .map((key) => finiteNumber(metrics?.[key]))
    .filter((value) => value !== null);
  return values.length > 0 && values.every((value) => value >= 0 && value <= 1);
};

const evaluateEffectivenessQuality = (effectiveness) => {
  if (!effectiveness) return { available: false, trustedForScoring: false, warnings: ['effectiveness_missing'] };
  const warnings = [];
  if (!metricScaleIsValid(effectiveness.beforeMetrics)) warnings.push('invalid_before_metric_scale');
  if (!metricScaleIsValid(effectiveness.afterMetrics)) warnings.push('invalid_after_metric_scale');
  if (!text(effectiveness.feedbackEventId)) warnings.push('feedback_reference_missing');
  return {
    available: true,
    trustedForScoring: warnings.length === 0,
    warnings,
  };
};

const compareText = ({ key, current, historical, weight, matched, unmatched, unavailable }) => {
  const currentValue = normalizedText(current);
  const historicalValue = normalizedText(historical);
  if (!currentValue || !historicalValue) {
    unavailable.push(key);
    return 0;
  }
  if (currentValue === historicalValue) {
    matched.push(key);
    return weight;
  }
  unmatched.push(key);
  return 0;
};

export const evaluateExperienceSimilarity = (current = {}, historical = {}) => {
  const matchedCriteria = ['same_cps'];
  const unmatchedCriteria = [];
  const unavailableCriteria = [];
  if (!hasCurrentExperienceContext(current)) {
    return {
      status: 'awaiting_current_context',
      score: null,
      oeeDistance: null,
      matchedCriteria,
      unmatchedCriteria,
      unavailableCriteria: [
        'same_operational_state',
        'same_dominant_loss',
        'same_trend',
        'same_learning_pattern',
        'similar_oee',
      ],
    };
  }
  let score = 20;
  score += compareText({ key: 'same_operational_state', current: current.operationalState, historical: historical.operationalState, weight: 20, matched: matchedCriteria, unmatched: unmatchedCriteria, unavailable: unavailableCriteria });
  score += compareText({ key: 'same_dominant_loss', current: current.dominantLoss, historical: historical.dominantLoss, weight: 20, matched: matchedCriteria, unmatched: unmatchedCriteria, unavailable: unavailableCriteria });
  score += compareText({ key: 'same_trend', current: current.trend, historical: historical.trend, weight: 10, matched: matchedCriteria, unmatched: unmatchedCriteria, unavailable: unavailableCriteria });
  score += compareText({ key: 'same_learning_pattern', current: current.learningPattern, historical: historical.learningPattern, weight: 10, matched: matchedCriteria, unmatched: unmatchedCriteria, unavailable: unavailableCriteria });

  const currentOee = finiteNumber(current.oee);
  const historicalOee = finiteNumber(historical.oee);
  let oeeDistance = null;
  if (
    currentOee === null || historicalOee === null ||
    currentOee < 0 || currentOee > 1 || historicalOee < 0 || historicalOee > 1
  ) {
    unavailableCriteria.push('similar_oee');
  } else {
    oeeDistance = Math.abs(currentOee - historicalOee);
    const oeePoints = Math.max(0, 20 * (1 - oeeDistance / 0.15));
    score += oeePoints;
    (oeePoints > 0 ? matchedCriteria : unmatchedCriteria).push('similar_oee');
  }

  return {
    status: 'evaluated',
    score: Number(Math.min(100, score).toFixed(2)),
    oeeDistance: oeeDistance === null ? null : Number(oeeDistance.toFixed(4)),
    matchedCriteria,
    unmatchedCriteria,
    unavailableCriteria,
  };
};

const qualityFor = ({ historical, decisions, feedback, effectiveness }) => {
  const available = [];
  const missing = [];
  const check = (condition, key) => (condition ? available : missing).push(key);
  check(Boolean(normalizedText(historical.operationalState)), 'operational_state');
  check(Boolean(normalizedText(historical.dominantLoss)), 'dominant_loss');
  check(historical.oee !== null && historical.oee >= 0 && historical.oee <= 1, 'valid_oee');
  check(Boolean(normalizedText(historical.trend)), 'trend');
  check(Boolean(historical.evidence && (typeof historical.evidence !== 'object' || Object.keys(historical.evidence).length || historical.evidence.length)), 'cognitive_evidence');
  check(decisions.length > 0, 'human_decision');
  check(feedback.length > 0, 'feedback');
  const effectivenessQuality = evaluateEffectivenessQuality(effectiveness);
  check(effectivenessQuality.trustedForScoring, 'valid_effectiveness');
  return {
    score: Math.round((available.length / 8) * 100),
    available,
    missing,
    warnings: effectivenessQuality.warnings,
  };
};

export const retrieveLevel1Experiences = ({
  episodes = [],
  events = [],
  decisions = [],
  effectiveness = [],
  knowledgeItems = [],
  currentContext = {},
  currentEpisodeId = '',
  before,
  limit = DEFAULT_LIMIT,
} = {}) => {
  const cpsId = normalizeExperienceCpsId(currentContext.cpsId);
  if (!cpsId) return [];
  const cutoff = validDate(before) ?? Date.now();
  const boundedLimit = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || DEFAULT_LIMIT));

  return asArray(episodes)
    .filter((episode) => normalizeExperienceCpsId(episode?.targetCps ?? episode?.cpsId) === cpsId)
    .filter((episode) => episode?.episodeId !== currentEpisodeId)
    .filter((episode) => episode?.status === 'closed')
    .filter((episode) => {
      const startedAt = validDate(episode?.startedAt);
      return startedAt !== null && startedAt < cutoff;
    })
    .filter((episode) => !isGovernanceEpisode(
      episode,
      asArray(events).filter((event) => event?.episodeId === episode?.episodeId)
    ))
    .map((episode) => {
      const episodeKnowledge = asArray(knowledgeItems)
        .filter((item) => item?.episodeId === episode.episodeId)
        .filter((item) => normalizeExperienceCpsId(item?.cpsId) === cpsId)
        .filter((item) => normalizedText(item?.source) === 'level1')
        .filter((item) => validDate(item?.timestamp ?? item?.createdAt) < cutoff)
        .sort((a, b) => (validDate(b?.timestamp) ?? 0) - (validDate(a?.timestamp) ?? 0));
      if (!episodeKnowledge.length) return null;
      const knowledgeItem = episodeKnowledge[0];
      const historical = getHistoricalContext(episode, knowledgeItem);
      const episodeDecisions = asArray(decisions).filter((item) => item?.episodeId === episode.episodeId);
      const episodeFeedback = asArray(events).filter(
        (event) => event?.episodeId === episode.episodeId && normalizedText(event?.eventType) === 'feedback'
      );
      const episodeEffectiveness = asArray(effectiveness).find((item) => item?.episodeId === episode.episodeId) || null;
      return {
        episodeId: episode.episodeId,
        knowledgeId: knowledgeItem.knowledgeId,
        origin: {
          cpsId,
          source: knowledgeItem.source,
          episodeStartedAt: episode.startedAt,
          knowledgeTimestamp: knowledgeItem.timestamp ?? knowledgeItem.createdAt,
        },
        historicalContext: {
          operationalState: historical.operationalState || null,
          dominantLoss: historical.dominantLoss || null,
          oee: historical.oee,
          trend: historical.trend || null,
          learningPattern: historical.learningPattern || null,
        },
        historicalRecommendation: typeof historical.recommendation === 'string' ? historical.recommendation : null,
        similarity: evaluateExperienceSimilarity(currentContext, historical),
        evidenceQuality: qualityFor({
          historical,
          decisions: episodeDecisions,
          feedback: episodeFeedback,
          effectiveness: episodeEffectiveness,
        }),
        humanDecision: episodeDecisions.at(-1) || null,
        feedback: episodeFeedback.at(-1)?.content || null,
        effectiveness: episodeEffectiveness ? {
          result: episodeEffectiveness.result,
          beforeMetrics: episodeEffectiveness.beforeMetrics,
          afterMetrics: episodeEffectiveness.afterMetrics,
          oeeGain: episodeEffectiveness.oeeGain ?? episodeEffectiveness.globalOEEGain,
          experienceLearned: episodeEffectiveness.experienceLearned,
          causalClaim: false,
          ...evaluateEffectivenessQuality(episodeEffectiveness),
        } : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) =>
      (b.similarity.score ?? 0) - (a.similarity.score ?? 0) ||
      b.evidenceQuality.score - a.evidenceQuality.score ||
      (validDate(b.origin.episodeStartedAt) ?? 0) - (validDate(a.origin.episodeStartedAt) ?? 0) ||
      a.episodeId.localeCompare(b.episodeId)
    )
    .slice(0, boundedLimit);
};
