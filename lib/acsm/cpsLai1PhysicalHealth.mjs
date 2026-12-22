// The adapter emits a bounded 30 s heartbeat. A 45 s acceptance window allows
// transport jitter while still rejecting an old retained snapshot.
export const CPSLAI1_PHYSICAL_HEALTH_MAX_AGE_MS = 45_000;

const IDENTITY = Object.freeze({
  cpsId: 'cpslai1',
  healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
  producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER',
  source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE',
  method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
});

const AVAILABLE_STATES = new Set([
  'QUALIFIED_HEALTHY',
  'QUALIFIED_DEGRADED',
  'INACTIVE_HOLD',
]);
const UNAVAILABLE_STATES = new Set([
  'INSUFFICIENT_EVIDENCE',
  'COMMUNICATION_LOST',
]);

const timestampMs = (value) => {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
};

const sameNullableScore = (left, right) =>
  (left === null && right === null) ||
  (Number.isFinite(left) && Number.isFinite(right) && left === right);

export function validateCpsLai1PhysicalHealth(
  payload,
  { now = Date.now(), maxAgeMs = CPSLAI1_PHYSICAL_HEALTH_MAX_AGE_MS } = {}
) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: ['PAYLOAD_NOT_OBJECT'] };
  }

  for (const [field, expected] of Object.entries(IDENTITY)) {
    if (payload[field] !== expected) errors.push(`INVALID_${field.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`);
  }
  if (payload.schemaVersion !== '1.0') errors.push('UNSUPPORTED_SCHEMA_VERSION');

  const publishedAtMs = timestampMs(payload.timestamp);
  if (publishedAtMs === null) errors.push('INVALID_TIMESTAMP');
  else {
    const ageMs = now - publishedAtMs;
    if (ageMs < 0 || ageMs > maxAgeMs) errors.push('STALE_OR_FUTURE_TIMESTAMP');
  }

  const values = [payload.health, payload.current, payload.score];
  if (!sameNullableScore(values[0], values[1]) || !sameNullableScore(values[1], values[2])) {
    errors.push('INCONSISTENT_SCORE_FIELDS');
  }
  const score = payload.score;
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
    errors.push('INVALID_SCORE');
  }

  const state = String(payload.healthState || '');
  if (!AVAILABLE_STATES.has(state) && !UNAVAILABLE_STATES.has(state)) errors.push('INVALID_HEALTH_STATE');
  if (AVAILABLE_STATES.has(state) && score === null) errors.push('AVAILABLE_STATE_REQUIRES_SCORE');
  if (UNAVAILABLE_STATES.has(state) && score !== null) errors.push('UNAVAILABLE_STATE_REQUIRES_NULL_SCORE');
  if (state === 'COMMUNICATION_LOST' && payload.communication?.dataFresh !== false) {
    errors.push('COMMUNICATION_LOSS_REQUIRES_STALE_DATA');
  }
  if (AVAILABLE_STATES.has(state) && payload.communication?.dataFresh !== true) {
    errors.push('CURRENT_STATE_REQUIRES_FRESH_DATA');
  }

  if (!payload.criteria || typeof payload.criteria !== 'object') errors.push('MISSING_CRITERIA');
  if (!payload.evidence || typeof payload.evidence !== 'object') errors.push('MISSING_EVIDENCE');
  if (/SYNTHETIC|EMULAT|OPERATIONAL_STATE|PPU/i.test([
    payload.healthType,
    payload.producerComponent,
    payload.source,
    payload.method,
    payload.evidence?.evidenceStatus,
  ].join('|').replace('QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH', ''))) {
    errors.push('FORBIDDEN_NON_PHYSICAL_ORIGIN');
  }

  return errors.length
    ? { ok: false, errors }
    : {
        ok: true,
        value: {
          score,
          label: state,
          healthType: payload.healthType,
          producerComponent: payload.producerComponent,
          source: payload.source,
          method: payload.method,
          evaluationState: payload.evaluationState ?? null,
          communication: payload.communication,
          criteria: payload.criteria,
          evidence: payload.evidence,
          lastValidHealth: payload.lastValidHealth ?? null,
          calculatedAt: payload.calculatedAt ?? null,
          lastEvidenceAt: payload.lastEvidenceAt ?? null,
          lastValidAt: payload.lastValidAt ?? null,
          note: payload.note ?? null,
          lastUpdate: payload.timestamp,
        },
      };
}

export function isCpsLai1PhysicalHealthCurrent(payload, options) {
  return validateCpsLai1PhysicalHealth(payload, options).ok;
}
