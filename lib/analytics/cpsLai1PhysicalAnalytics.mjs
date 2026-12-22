const OEE_CALCULATION_STATE = 'OPERATIONAL_OEE_PROXY';
const OEE_EVIDENCE_STATUS = 'SENSOR_DERIVED_OPERATIONAL_OEE';
const OEE_WINDOW_BASIS = 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY';
const HEALTH_TYPE = 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH';
const HEALTH_SOURCE = 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE';
const HEALTH_METHOD = 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1';
const HEALTH_PRODUCER = 'CPS_LAI_01_NODE_RED_ADAPTER';

const finite = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const validDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' || /^\d{10,}$/.test(String(value)) ? Number(value) : NaN;
  const parsed = Number.isFinite(numeric) ? numeric : Date.parse(String(value));
  return Number.isFinite(parsed) && Number.isFinite(new Date(parsed).getTime())
    ? new Date(parsed).toISOString()
    : null;
};

const clampWindowSize = (value) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(10, Math.min(parsed, 1000)) : 120;
};

const boundedAppend = (items, item, max) => [...items, item].slice(-max);

const canonicalOee = (payload = {}) => {
  const block = payload?.oee && typeof payload.oee === 'object' ? payload.oee : payload;
  return {
    oee: finite(block?.current ?? block?.oee ?? block?.value),
    availability: finite(block?.availability),
    performance: finite(block?.performance),
    quality: finite(block?.quality),
  };
};

const measurementWindow = (payload = {}) => payload?.measurementWindow || {};

export function isQualifiedPhysicalOee(payload = {}) {
  const window = measurementWindow(payload);
  const metrics = canonicalOee(payload);
  return String(payload?.cpsId || '').toLowerCase() === 'cpslai1' &&
    payload?.calculationState === OEE_CALCULATION_STATE &&
    payload?.evidenceStatus === OEE_EVIDENCE_STATUS &&
    window?.basis === OEE_WINDOW_BASIS &&
    window?.plannedDemandRequired === false &&
    Object.values(metrics).every((value) => value !== null && value >= 0);
}

export function isQualifiedPhysicalHealth(payload = {}) {
  const scores = [payload?.health, payload?.current, payload?.score];
  const allNull = scores.every((value) => value === null);
  const allEqualFinite = scores.every((value) => finite(value) !== null) &&
    scores.every((value) => finite(value) === finite(scores[0]));
  return String(payload?.cpsId || '').toLowerCase() === 'cpslai1' &&
    payload?.healthType === HEALTH_TYPE &&
    payload?.source === HEALTH_SOURCE &&
    payload?.method === HEALTH_METHOD &&
    payload?.producerComponent === HEALTH_PRODUCER &&
    (allNull || allEqualFinite);
}

export function physicalOeeEvidenceId(payload = {}) {
  if (!isQualifiedPhysicalOee(payload)) return null;
  const production = payload?.production || {};
  const time = payload?.time || {};
  const window = measurementWindow(payload);
  // A changing window during inactivity is a preserved snapshot, not new
  // physical evidence. Keep active/other window transitions distinguishable.
  const activeWindowEvidence = window?.oeeClassification?.state === 'INACTIVE'
    ? null
    : window?.startedAt ?? null;
  return JSON.stringify([
    activeWindowEvidence,
    time?.plannedProductionTimeMs ?? null,
    time?.runTimeMs ?? null,
    production?.totalCount ?? null,
    production?.completedCycles ?? null,
    production?.incompleteCycles ?? null,
    production?.lastCycleTimeMs ?? null,
    production?.lastProductionTimestamp ?? null,
  ]);
}

const historicalOeeEvidenceId = (payload = {}) => {
  if (!isQualifiedPhysicalOee(payload)) return null;
  const production = payload?.production || {};
  const time = payload?.time || {};
  const window = measurementWindow(payload);
  const inactive = window?.oeeClassification?.state === 'INACTIVE';
  return JSON.stringify([
    inactive ? null : window?.startedAt ?? null,
    canonicalOee(payload),
    inactive ? null : time?.plannedProductionTimeMs ?? null,
    inactive ? null : time?.runTimeMs ?? null,
    production?.totalCount ?? null,
    production?.completedCycles ?? null,
    production?.incompleteCycles ?? null,
    production?.lastCycleTimeMs ?? null,
    production?.lastProductionTimestamp ?? null,
  ]);
};

// Public read-only identity helper for CPS-local consumers that must share the
// exact historical deduplication semantics without changing Analytics output.
export function qualifiedHistoricalOeeEvidenceId(payload = {}) {
  return historicalOeeEvidenceId(payload);
}

export function physicalHealthEvidenceId(payload = {}) {
  if (!isQualifiedPhysicalHealth(payload)) return null;
  if (payload?.healthState === 'INACTIVE_HOLD' || payload?.evaluationState === 'INACTIVE_HOLD') return null;
  const evaluationId = payload?.evidence?.lastEvaluationId;
  const calculatedAt = validDate(payload?.calculatedAt);
  if (!evaluationId && !calculatedAt) return null;
  return `${evaluationId || 'no-id'}|${calculatedAt || 'no-time'}`;
}

export function descriptiveStatistics(values = []) {
  const valid = values.map(finite).filter((value) => value !== null);
  if (!valid.length) {
    return { latest: null, min: null, max: null, mean: null, median: null, count: 0, range: null, absoluteVariation: null, dispersion: null };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const mean = valid.reduce((sum, value) => sum + value, 0) / valid.length;
  const variance = valid.length > 1
    ? valid.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (valid.length - 1)
    : null;
  return {
    latest: valid.at(-1),
    min: sorted[0],
    max: sorted.at(-1),
    mean,
    median,
    count: valid.length,
    range: sorted.at(-1) - sorted[0],
    absoluteVariation: valid.length > 1 ? valid.at(-1) - valid[0] : 0,
    dispersion: variance === null ? null : Math.sqrt(variance),
  };
}

export function createPhysicalAnalyticsState({ maxSamples = 120 } = {}) {
  return {
    maxSamples: clampWindowSize(maxSamples),
    oeeSamples: [],
    healthSamples: [],
    cycleSamples: [],
    qualifiedSequenceCycles: [],
    activityEvents: [],
    lastOeeEvidenceId: null,
    lastHealthEvidenceId: null,
    lastPhysicalSignature: null,
    previousCounters: null,
    previousCycleWindowId: null,
    counterResets: 0,
    skippedCycleDurations: 0,
  };
}

const sourceOeeEnvelope = ({ cps, analytics }) =>
  cps?.oee?.operationalEnvelope || analytics?.operationalEnvelope || analytics || null;

const sourceHealthEnvelope = ({ cps }) => {
  const health = cps?.health?.rawPayload || cps?.health?.payload || cps?.health;
  if (!health) return null;
  if (health?.cpsId) return health;
  return {
    ...health,
    cpsId: 'cpslai1',
    health: health?.score ?? null,
    current: health?.score ?? null,
    healthState: health?.healthState || health?.label || null,
  };
};

const productionSnapshot = ({ cps, analytics, oeeEnvelope }) => {
  const sources = [
    oeeEnvelope?.production,
    analytics?.production,
    cps?.production,
    cps?.operationalData,
  ];
  return sources.reduce((result, source) => {
    for (const [key, value] of Object.entries(source || {})) {
      if (value !== null && value !== undefined && value !== '') result[key] = value;
    }
    return result;
  }, {});
};

const sensorSnapshot = (cps = {}) => {
  const data = cps?.operationalData || {};
  return {
    PieceAtEntry: data?.PieceAtEntry ?? null,
    PieceAtMiddle: data?.PieceAtMiddle ?? null,
    PieceAtExit: data?.PieceAtExit ?? null,
    SlideRetracted: data?.SlideRetracted ?? null,
    SlideExtended: data?.SlideExtended ?? null,
  };
};

export function ingestPhysicalRealtimeSnapshot(previous, snapshot = {}, { historical = false } = {}) {
  const state = previous || createPhysicalAnalyticsState();
  const next = {
    ...state,
    oeeSamples: [...state.oeeSamples],
    healthSamples: [...state.healthSamples],
    cycleSamples: [...state.cycleSamples],
    activityEvents: [...state.activityEvents],
  };
  let changed = false;
  const oeeEnvelope = sourceOeeEnvelope(snapshot);
  const healthEnvelope = sourceHealthEnvelope(snapshot);
  const oeeId = historical ? historicalOeeEvidenceId(oeeEnvelope || {}) : physicalOeeEvidenceId(oeeEnvelope || {});
  const healthId = physicalHealthEvidenceId(healthEnvelope || {});

  if (oeeId && oeeId !== state.lastOeeEvidenceId) {
    const metrics = canonicalOee(oeeEnvelope);
    next.oeeSamples = boundedAppend(next.oeeSamples, {
      id: oeeId,
      timestamp: validDate(oeeEnvelope?.timestamp) || new Date().toISOString(),
      ...metrics,
      measurementWindow: oeeEnvelope?.measurementWindow || null,
      reference: oeeEnvelope?.reference || null,
      evidenceStatus: oeeEnvelope?.evidenceStatus,
    }, state.maxSamples);
    next.lastOeeEvidenceId = oeeId;
    changed = true;
  }

  if (healthId && healthId !== state.lastHealthEvidenceId) {
    next.healthSamples = boundedAppend(next.healthSamples, {
      id: healthId,
      timestamp: validDate(healthEnvelope?.calculatedAt) || validDate(healthEnvelope?.timestamp),
      score: finite(healthEnvelope?.score),
      healthState: healthEnvelope?.healthState || null,
      evaluationState: healthEnvelope?.evaluationState || null,
      coverage: finite(healthEnvelope?.criteria?.coverage?.ratio),
      criteria: healthEnvelope?.criteria || null,
    }, state.maxSamples);
    next.lastHealthEvidenceId = healthId;
    changed = true;
  }

  const production = productionSnapshot({ ...snapshot, oeeEnvelope });
  const counters = {
    totalCount: finite(production?.cumulativeTotalCountSinceReset ?? production?.totalCount),
    completedCycles: finite(production?.completedCycles),
    incompleteCycles: finite(production?.incompleteCycles),
  };
  const previousCounters = state.previousCounters;
  const currentWindowId = String(oeeEnvelope?.measurementWindow?.startedAt || '') || null;
  const windowChanged = Boolean(currentWindowId && state.previousCycleWindowId && currentWindowId !== state.previousCycleWindowId);
  const cumulativeCounterAvailable = finite(production?.cumulativeTotalCountSinceReset) !== null;
  const cumulativeReset = Boolean(previousCounters && cumulativeCounterAvailable &&
    counters.totalCount !== null && previousCounters.totalCount !== null && counters.totalCount < previousCounters.totalCount);
  const cycleCounterReset = Boolean(previousCounters && !windowChanged && (
    ['completedCycles', 'incompleteCycles'].some((key) =>
      counters[key] !== null && previousCounters[key] !== null && counters[key] < previousCounters[key]
    ) || (!cumulativeCounterAvailable && counters.totalCount !== null && previousCounters.totalCount !== null &&
      counters.totalCount < previousCounters.totalCount)
  ));
  if (cumulativeReset || cycleCounterReset) {
    next.counterResets += 1;
    next.previousCounters = counters;
    changed = true;
  } else if (Object.values(counters).some((value) => value !== null)) {
    const completedDelta = previousCounters && previousCounters.completedCycles !== null && counters.completedCycles !== null
      ? counters.completedCycles - previousCounters.completedCycles
      : 0;
    if (completedDelta > 0 && !windowChanged) {
      const duration = finite(production?.lastCycleTimeMs);
      if (duration !== null && duration > 0) {
        next.cycleSamples = boundedAppend(next.cycleSamples, {
          timestamp: validDate(production?.lastProductionTimestamp) || validDate(cpsTimestamp(snapshot?.cps)) || validDate(oeeEnvelope?.timestamp),
          cycleIdentity: validDate(production?.lastProductionTimestamp),
          durationMs: duration,
          completedCountDelta: completedDelta,
          individuallyObserved: completedDelta === 1,
          windowId: currentWindowId,
        }, state.maxSamples);
      } else {
        next.skippedCycleDurations += completedDelta;
      }
      changed = true;
    }
    next.previousCounters = counters;
  }
  if (currentWindowId) next.previousCycleWindowId = currentWindowId;

  const sensors = sensorSnapshot(snapshot?.cps);
  const hasPhysicalSnapshot = Object.values(sensors).some((value) => value !== null) ||
    Object.values(counters).some((value) => value !== null);
  if (hasPhysicalSnapshot) {
    const physicalSignature = JSON.stringify({ sensors, counters });
    if (state.lastPhysicalSignature !== null && physicalSignature !== state.lastPhysicalSignature) {
      next.activityEvents = boundedAppend(next.activityEvents, {
        timestamp: validDate(cpsTimestamp(snapshot?.cps)) || new Date().toISOString(),
        sensors,
        counters,
      }, state.maxSamples);
      changed = true;
    }
    next.lastPhysicalSignature = physicalSignature;
  }

  return { state: next, changed };
}

const cpsTimestamp = (cps) => cps?.operationalData?.lastUpdate ?? cps?.globalState?.lastUpdate ?? null;

export function summarizePhysicalAnalytics(state = createPhysicalAnalyticsState()) {
  return {
    indicators: {
      oee: descriptiveStatistics(state.oeeSamples.map((item) => item.oee)),
      availability: descriptiveStatistics(state.oeeSamples.map((item) => item.availability)),
      performance: descriptiveStatistics(state.oeeSamples.map((item) => item.performance)),
      quality: descriptiveStatistics(state.oeeSamples.map((item) => item.quality)),
      health: descriptiveStatistics(state.healthSamples.map((item) => item.score)),
    },
    cycles: descriptiveStatistics(state.cycleSamples.map((item) => item.durationMs)),
    qualifiedSequenceCycles: descriptiveStatistics((state.qualifiedSequenceCycles || []).map((item) => item.durationMs)),
    sampleCounts: {
      oee: state.oeeSamples.length,
      health: state.healthSamples.length,
      cycles: state.cycleSamples.length,
      qualifiedSequenceCycles: (state.qualifiedSequenceCycles || []).length,
      activityEvents: state.activityEvents.length,
    },
    sharedCycleIdentities: state.cycleSamples.filter((sample) => sample.cycleIdentity &&
      (state.qualifiedSequenceCycles || []).some((sequence) => sequence.cycleIdentity === sample.cycleIdentity)).length,
    counterResets: state.counterResets,
    skippedCycleDurations: state.skippedCycleDurations,
  };
}

export function qualifyHistoricalOperationalRecord(record = {}) {
  const rawPayload = record?.payload || {};
  const payload = { ...rawPayload, cpsId: rawPayload?.cpsId || record?.cpsId };
  const recordType = record?.recordType;
  if (String(record?.cpsId || '').toLowerCase() !== 'cpslai1') return false;
  if (rawPayload?.cpsId && String(rawPayload.cpsId).toLowerCase() !== 'cpslai1') return false;
  const provenanceText = JSON.stringify({
    source: payload?.source,
    producerComponent: payload?.producerComponent,
    calculationState: payload?.calculationState,
    evidenceStatus: payload?.evidenceStatus,
    provenance: record?.provenance,
  });
  if (/(SYNTHETIC|EMULAT|DEMO)/i.test(provenanceText)) return false;
  if (recordType === 'oee') {
    const topics = [record?.topic, record?.provenance?.sourceTopic, rawPayload?.topic]
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => value.trim().toLowerCase());
    return topics.includes('cpslai1/oee') &&
      topics.every((topic) => !topic.startsWith('cpslai1/') || topic === 'cpslai1/oee') &&
      isQualifiedPhysicalOee(payload);
  }
  if (recordType === 'health') return isQualifiedPhysicalHealth(payload);
  if (recordType === 'telemetry') {
    return payload?.source === 'OPC_UA' && payload?.evidence && typeof payload.evidence === 'object';
  }
  if (recordType === 'operational_state') {
    const source = String(record?.provenance?.source || payload?.source || '');
    return !/(SYNTHETIC|EMULAT|DEMO)/i.test(source) && payload?.operationalStateEvidence && typeof payload.operationalStateEvidence === 'object';
  }
  return false;
}

export function buildQualifiedHistoricalAnalytics(records = [], options = {}) {
  const state = createPhysicalAnalyticsState(options);
  const sorted = records
    .filter(qualifyHistoricalOperationalRecord)
    .sort((a, b) => {
      const left = validDate(a?.sourceTimestamp || a?.payload?.timestamp || a?.payload?.calculatedAt);
      const right = validDate(b?.sourceTimestamp || b?.payload?.timestamp || b?.payload?.calculatedAt);
      return (left ? Date.parse(left) : Number.POSITIVE_INFINITY) - (right ? Date.parse(right) : Number.POSITIVE_INFINITY);
    });
  let current = state;
  for (const record of sorted) {
    const rawPayload = record.payload || {};
    const payload = {
      ...rawPayload,
      cpsId: rawPayload?.cpsId || record?.cpsId,
      timestamp: rawPayload?.timestamp || record?.sourceTimestamp,
    };
    const cps = record.recordType === 'health'
      ? { health: { rawPayload: payload } }
      : record.recordType === 'telemetry'
        ? { operationalData: { ...payload, ...(payload.production || {}), lastUpdate: record.sourceTimestamp } }
        : { operationalData: { lastUpdate: record.sourceTimestamp } };
    const analytics = record.recordType === 'oee' ? payload : {};
    current = ingestPhysicalRealtimeSnapshot(current, { cps, analytics }, { historical: true }).state;
  }
  const sequenceCycles = new Map();
  for (const record of sorted) {
    if (record.recordType !== 'health') continue;
    const payload = record.payload || {};
    if (payload.healthState === 'INACTIVE_HOLD' || payload.evaluationState === 'INACTIVE_HOLD') continue;
    const criteria = Array.isArray(payload?.criteria?.evaluated)
      ? payload.criteria.evaluated
      : Object.values(payload?.criteria?.evaluated || {});
    for (const criterion of criteria) {
      if (criterion?.id !== 'QUALIFIED_PRODUCTIVE_SEQUENCE' || criterion?.state !== 'CONFORMING') continue;
      const entryAt = validDate(criterion.entryAt);
      const middleAt = validDate(criterion.middleAt);
      const exitAt = validDate(criterion.exitAt);
      const durationMs = finite(criterion.cycleTimeMs);
      const checks = criterion?.temporalChecks || {};
      if (!entryAt || !middleAt || !exitAt || durationMs === null || durationMs <= 0 ||
        Date.parse(entryAt) >= Date.parse(middleAt) || Date.parse(middleAt) >= Date.parse(exitAt) ||
        checks.timestampsValid !== true || checks.positiveDuration !== true || checks.ordered !== true) continue;
      const id = `${entryAt}|${middleAt}|${exitAt}`;
      if (!sequenceCycles.has(id)) {
        sequenceCycles.set(id, {
          id,
          timestamp: exitAt,
          entryAt,
          middleAt,
          exitAt,
          durationMs,
          cycleIdentity: exitAt,
          lastEvaluationId: payload?.evidence?.lastEvaluationId || null,
        });
      }
    }
  }
  current.qualifiedSequenceCycles = [...sequenceCycles.values()].sort((a, b) => Date.parse(a.exitAt) - Date.parse(b.exitAt)).slice(-current.maxSamples);
  const acceptedCounts = sorted.reduce((counts, record) => {
    counts[record.recordType] = (counts[record.recordType] || 0) + 1;
    return counts;
  }, {});
  return { state: current, summary: summarizePhysicalAnalytics(current), acceptedRecords: sorted.length, acceptedCounts };
}

export const CPS_LAI_01_PHYSICAL_ANALYTICS_CONTRACT = Object.freeze({
  OEE_CALCULATION_STATE,
  OEE_EVIDENCE_STATUS,
  OEE_WINDOW_BASIS,
  HEALTH_TYPE,
  HEALTH_SOURCE,
  HEALTH_METHOD,
  HEALTH_PRODUCER,
});
