const asArray = (value) => (Array.isArray(value) ? value : []);

const normalizeCpsId = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/([a-z])0+(\d)/g, '$1$2');

const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

export const findCpsEpisode = (episodes, cpsId) => {
  const normalized = normalizeCpsId(cpsId);
  if (!normalized) return null;
  return (
    asArray(episodes).find((episode) =>
      [
        episode?.targetCps,
        episode?.cpsId,
        episode?.contextSnapshot?.cpsId,
        episode?.contextSnapshot?.targetCps,
      ].some((candidate) => normalizeCpsId(candidate) === normalized)
    ) || null
  );
};

export const buildCognitiveTrace = ({ knowledgeItems, episode } = {}) => {
  const associatedKnowledge = asArray(episode?.knowledgeItems).at(-1) || null;
  const knowledgeItem = associatedKnowledge || asArray(knowledgeItems)[0] || null;
  const original = knowledgeItem?.originalKnowledge || {};
  const localAssessment = original?.knowledge?.localAssessment || {};
  const latestDecision = asArray(episode?.decisions).at(-1) || null;
  const latestFeedback =
    asArray(episode?.events)
      .filter((event) => String(event?.eventType || '').toLowerCase() === 'feedback')
      .at(-1)?.content || null;
  const latestHumanObservation =
    asArray(episode?.events)
      .filter((event) => String(event?.eventType || '').toLowerCase() === 'human_observation')
      .at(-1)?.content || null;
  const latestEffectiveness = asArray(episode?.effectiveness).at(-1) || null;
  const predictionEvent = asArray(episode?.events)
    .filter((event) => String(event?.eventType || '').toLowerCase() === 'prediction')
    .at(-1) || null;
  const latestPrediction =
    predictionEvent?.content || original.prediction || original.forecast || null;
  const health = firstPresent(
    episode?.health,
    episode?.contextSnapshot?.health,
    original?.observed?.health,
    original?.health
  );
  const provenance = firstPresent(
    original?.metadata?.provenance,
    original?.provenance,
    predictionEvent?.content?.provenance,
    health?.provenance,
    latestDecision?.provenance
  );
  const knowledgeOrigin = knowledgeItem
    ? `${associatedKnowledge ? 'Associated Level 1 knowledge' : 'UNASSOCIATED CONTEXT'} · ${knowledgeItem.knowledgeId || 'unknown knowledge'} · ${knowledgeItem.timestamp || knowledgeItem.createdAt || 'persisted'}`
    : '';
  const knowledgeAssociation = knowledgeItem
    ? (associatedKnowledge ? 'ASSOCIATED' : 'UNASSOCIATED_CONTEXT')
    : null;
  const episodeOrigin = episode?.episodeId ? `HCM episode · ${episode.episodeId}` : '';

  return [
    { label: 'Provenance', value: provenance, origin: provenance ? firstPresent(episodeOrigin, knowledgeOrigin) : '' },
    {
      label: 'Health',
      value: health,
      origin: health ? (episode?.health || episode?.contextSnapshot?.health ? episodeOrigin : knowledgeOrigin) : '',
    },
    { label: 'Learning', value: original.learning, origin: knowledgeOrigin, association: knowledgeAssociation },
    { label: 'Reasoning', value: original.reasoning, origin: knowledgeOrigin, association: knowledgeAssociation },
    {
      label: 'Prediction',
      value: latestPrediction,
      origin: latestPrediction ? (predictionEvent ? episodeOrigin : knowledgeOrigin) : '',
      association: predictionEvent ? null : knowledgeAssociation,
    },
    {
      label: 'Recommendation',
      value: firstPresent(
        original.recommendation,
        original.reasoning?.recommendation,
        localAssessment.recommendation,
        episode?.recommendation
      ),
      origin: firstPresent(
        original.recommendation,
        original.reasoning?.recommendation,
        localAssessment.recommendation
      )
        ? knowledgeOrigin
        : episodeOrigin,
      association: firstPresent(
        original.recommendation,
        original.reasoning?.recommendation,
        localAssessment.recommendation
      ) ? knowledgeAssociation : null,
    },
    { label: 'Decision', value: latestDecision, origin: latestDecision ? episodeOrigin : '' },
    { label: 'Human Observation', value: latestHumanObservation, origin: latestHumanObservation ? episodeOrigin : '' },
    { label: 'Feedback', value: latestFeedback, origin: latestFeedback ? episodeOrigin : '' },
    {
      label: 'Effectiveness',
      value: latestEffectiveness,
      origin: latestEffectiveness ? episodeOrigin : '',
    },
  ];
};
