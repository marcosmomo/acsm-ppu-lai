const present = (value) => value !== undefined && value !== null && value !== '';

export const selectLearningEvidence = (analytics = {}) => {
  const learning = analytics?.learning || {};
  const candidates = [
    ['Learning evidence', learning.evidence],
    ['Learning basis', learning.basis],
    ['Cognitive envelope evidence', analytics.evidence],
    ['Cognitive evidence window', analytics.evidenceWindow],
  ];
  const match = candidates.find(([, value]) => present(value));
  return match ? { origin: match[0], value: match[1] } : null;
};

export const formatStructuredEvidence = (value, limit = 8) => {
  if (!present(value)) return 'Not provided';
  if (typeof value !== 'object') return String(value);
  const entries = [];
  const visit = (current, path = '') => {
    if (entries.length >= limit || !present(current)) return;
    if (Array.isArray(current)) {
      current.slice(0, 3).forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (typeof current === 'object') {
      Object.entries(current).forEach(([key, item]) => visit(item, path ? `${path}.${key}` : key));
      return;
    }
    entries.push(`${path}: ${String(current)}`);
  };
  visit(value);
  return entries.length ? entries.join(' | ') : 'Not provided';
};

export const selectRecommendationPresentation = (analytics = {}) => {
  const source = analytics?.recommendation;
  const contract = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  const text =
    (typeof source === 'string' ? source : null) ||
    contract.text ||
    contract.recommendation ||
    analytics?.reasoning?.recommendation ||
    analytics?.learning?.recommendation ||
    null;

  return {
    text,
    // Only fields which explicitly denote an action in the recommendation contract qualify.
    action: contract.recommendedAction ?? contract.action ?? null,
    rationale: contract.rationale ?? null,
    evidence: contract.evidence ?? null,
    requiresGovernance: contract.requiresGovernance,
    execution: contract.execution ?? null,
  };
};
