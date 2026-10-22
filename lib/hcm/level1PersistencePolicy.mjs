export const LEVEL1_MIN_PERSISTENCE_INTERVAL_MS = 30_000;

const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

const categoricalValue = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'object') return value;
  return {
    detected: firstPresent(value.detected, value.isAnomaly, value.active),
    state: firstPresent(value.state, value.status),
    type: firstPresent(value.type, value.category, value.kind),
    text: firstPresent(value.text, value.recommendation, value.recommendedAction, value.action),
  };
};

export const buildLevel1CategoricalSignature = ({ analytics = {}, knowledge = {} } = {}) =>
  JSON.stringify({
    operationalState: firstPresent(
      analytics.operationalState,
      analytics.operationMode,
      analytics.state,
      analytics.status?.operationalState,
      analytics.status?.operationMode
    ),
    cognitivePattern: firstPresent(
      knowledge.learningPattern,
      analytics.learning?.dominantPattern,
      analytics.learning?.pattern,
      analytics.learning?.state
    ),
    anomaly: categoricalValue(firstPresent(analytics.anomaly, analytics.learning?.anomaly)),
    risk: firstPresent(
      knowledge.riskLevel,
      analytics.riskLevel,
      analytics.reasoning?.riskLevel,
      analytics.prediction?.riskLevel
    ),
    recommendation: categoricalValue(firstPresent(
      knowledge.recommendation,
      analytics.recommendation,
      analytics.reasoning?.recommendation,
      analytics.learning?.recommendation
    )),
  });

export const evaluateLevel1Persistence = ({
  semanticSignature,
  categoricalSignature,
  lastSemanticSignature = '',
  lastCategoricalSignature = '',
  lastPersistedAt = 0,
  now = Date.now(),
  minimumIntervalMs = LEVEL1_MIN_PERSISTENCE_INTERVAL_MS,
} = {}) => {
  if (!semanticSignature) return { persist: false, reason: 'missing_evidence', delayMs: null };

  const categoricalChanged = Boolean(
    lastCategoricalSignature && categoricalSignature !== lastCategoricalSignature
  );
  if (categoricalChanged) {
    return { persist: true, reason: 'categorical_change', delayMs: 0 };
  }
  if (
    lastSemanticSignature === semanticSignature &&
    (!lastCategoricalSignature || lastCategoricalSignature === categoricalSignature)
  ) {
    return { persist: false, reason: 'semantic_duplicate', delayMs: null };
  }
  if (!lastPersistedAt) return { persist: true, reason: 'initial_sample', delayMs: 0 };

  const elapsedMs = Math.max(0, now - lastPersistedAt);
  if (elapsedMs >= minimumIntervalMs) {
    return { persist: true, reason: 'numeric_window_elapsed', delayMs: 0 };
  }
  return {
    persist: false,
    reason: 'numeric_window_pending',
    delayMs: minimumIntervalMs - elapsedMs,
  };
};
