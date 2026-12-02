import { createHash, randomUUID } from 'node:crypto';

const SECRET_KEYS = /^(authorization|cookie|set-cookie|token|accessToken|bearerToken|secret|password|apiKey)$/i;
const BEARER = /Bearer\s+[A-Za-z0-9._~+\/-]+=*/gi;

export function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key,
      SECRET_KEYS.test(key) ? '[REDACTED]' : /^contractRef$/i.test(key) ? sanitizeRef(item) : sanitize(item),
    ]));
  }
  return typeof value === 'string' ? value.replace(BEARER, 'Bearer [REDACTED]') : value;
}

export function sanitizeRef(value) {
  if (!value) return null;
  return `sha256:${createHash('sha256').update(String(value)).digest('hex').slice(0, 16)}`;
}

export function executionContext(prefix = 'd443a') {
  const executionId = `${prefix}-${randomUUID()}`;
  return { executionId, scenarioId: 'D4.43A', startedAt: new Date().toISOString() };
}

export function metric({ operation, component, startedAtMs, response, context, fields = {} }) {
  const endedAtMs = Date.now();
  const status = typeof response?.status === 'function' ? response.status() : response?.status ?? null;
  const success = typeof response?.ok === 'function' ? response.ok() : response?.ok ?? false;
  return sanitize({
    operation,
    component,
    timestamp: new Date(startedAtMs).toISOString(),
    elapsedMs: endedAtMs - startedAtMs,
    latencyMs: null,
    httpStatus: status,
    success,
    scenarioId: context.scenarioId,
    executionId: context.executionId,
    federationId: fields.federationId ?? null,
    assetId: fields.assetId ?? null,
    resourceId: fields.resourceId ?? null,
    contractRef: sanitizeRef(fields.contractRef),
    timingSource: fields.timingSource || 'client-wall-clock',
  });
}
