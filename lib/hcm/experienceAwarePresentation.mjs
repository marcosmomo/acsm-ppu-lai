const present = (value) => value !== undefined && value !== null && value !== '';

export const recommendationText = (recommendation, fallback = 'No current Recommendation available.') => {
  if (!present(recommendation)) return fallback;
  if (typeof recommendation === 'object' && !Array.isArray(recommendation)) {
    const candidate = recommendation.text ?? recommendation.recommendation ?? recommendation.recommendedAction;
    return present(candidate) ? recommendationText(candidate, fallback) : fallback;
  }
  if (typeof recommendation !== 'string') return String(recommendation);
  const value = recommendation.trim();
  if (!value) return fallback;
  if ((value.startsWith('{') && value.endsWith('}')) || (value.startsWith('"') && value.endsWith('"'))) {
    try {
      return recommendationText(JSON.parse(value), fallback);
    } catch {
      return value;
    }
  }
  return value;
};

export const beginExperienceAwareRequest = () => ({ loading: true, error: '', result: null });
export const resolveExperienceAwareRequest = (result) => ({ loading: false, error: '', result });
export const rejectExperienceAwareRequest = (error) => ({
  loading: false,
  error: error?.message || 'Request failed.',
  result: null,
});

export const isCurrentExperienceAwareRequest = (requestId, activeRequestId) => requestId === activeRequestId;
