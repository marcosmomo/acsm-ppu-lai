const snapshotTimestamp = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
};

export const hasCognitiveRecommendation = (value) =>
  value !== undefined && value !== null && value !== '';

export const shouldAcceptCognitiveSnapshot = ({ incomingTimestamp, lastCognitiveTimestamp } = {}) => {
  const incoming = snapshotTimestamp(incomingTimestamp);
  const current = snapshotTimestamp(lastCognitiveTimestamp);
  if (incoming === null) return current === null;
  return current === null || incoming > current;
};

export const classifyCognitiveTimestamp = ({ incomingTimestamp, lastCognitiveTimestamp } = {}) => {
  const incoming = snapshotTimestamp(incomingTimestamp);
  const current = snapshotTimestamp(lastCognitiveTimestamp);
  if (incoming === null) return current === null ? 'current' : 'stale';
  if (current === null || incoming > current) return 'current';
  if (incoming < current) return 'stale';
  return 'same_timestamp';
};

export const buildCognitiveTemporalPatch = ({ existing = {}, incoming = {}, incomingTimestamp } = {}) => {
  const cognitiveLastUpdate = incomingTimestamp ?? incoming.lastUpdate ?? null;
  const recommendationReceived = hasCognitiveRecommendation(incoming.recommendation);
  return {
    ...incoming,
    recommendation: recommendationReceived
      ? structuredClone(incoming.recommendation)
      : structuredClone(existing.recommendation ?? null),
    cognitiveLastUpdate,
    recommendationLastUpdate: recommendationReceived
      ? cognitiveLastUpdate
      : existing.recommendationLastUpdate ?? null,
  };
};
