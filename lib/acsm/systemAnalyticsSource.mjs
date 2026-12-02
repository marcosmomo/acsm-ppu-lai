export const SYSTEM_ANALYTICS_SOURCES = Object.freeze({ FRONTEND: 'frontend', BACKEND: 'backend' });

export const resolveSystemAnalyticsSource = (env = process.env) => {
  const source = String(env.ACSM_SYSTEM_ANALYTICS_SOURCE || 'frontend').trim().toLowerCase();
  if (!Object.values(SYSTEM_ANALYTICS_SOURCES).includes(source)) {
    throw new Error('ACSM_SYSTEM_ANALYTICS_SOURCE must be either frontend or backend.');
  }
  return source;
};

export const evaluateBackendSystemAnalytics = (payload, {
  now = Date.now(), maxAgeMs = 30_000,
} = {}) => {
  const result = payload?.analytics && typeof payload.analytics === 'object' ? payload.analytics : null;
  const calculatedAt = Date.parse(String(payload?.calculatedAt || ''));
  if (!result) return { usable: false, reason: 'missing_analytics', analytics: null };
  if (!Number.isFinite(calculatedAt)) return { usable: false, reason: 'invalid_timestamp', analytics: null };
  if (now - calculatedAt > maxAgeMs) return { usable: false, reason: 'stale_analytics', analytics: null };
  if (Number(result.cpsCount || 0) <= 0) return { usable: false, reason: 'no_eligible_population', analytics: null };
  return { usable: true, reason: null, analytics: structuredClone(result), calculatedAt };
};
