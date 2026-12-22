const CPSLAI1 = 'cpslai1';
const OEE_WINDOW_BASIS = 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY';
const OEE_EVIDENCE_STATUS = 'SENSOR_DERIVED_OPERATIONAL_OEE';
const MAX_PHYSICAL_EVIDENCE_AGE_MS = 5000;

const VALIDATED_ACTIVITY_FIELDS = [
  'PieceAtEntry',
  'PieceAtMiddle',
  'PieceAtExit',
  'SlideRetracted',
  'SlideExtended',
];

const timestampMs = (value) => {
  if (value === null || value === undefined || value === '') return NaN;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Date.parse(value);
};

export function formatPhysicalTimestamp(value) {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = Number(value);
  const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-BR');
}

export function deriveCpsLai1PhysicalProductionActivity({ oee, health, nowMs = Date.now() } = {}) {
  const envelope = oee?.operationalEnvelope;
  const healthCommunicationLost = health?.healthState === 'COMMUNICATION_LOST' ||
    health?.communication?.dataFresh === false;

  if (!envelope) return healthCommunicationLost ? 'UNAVAILABLE' : 'UNKNOWN';

  const sourceTimestamp = timestampMs(envelope.timestamp ?? oee?.timestamp ?? oee?.lastUpdate);
  const sourceAgeMs = nowMs - sourceTimestamp;
  if (!Number.isFinite(sourceTimestamp) || sourceAgeMs < 0 || sourceAgeMs > MAX_PHYSICAL_EVIDENCE_AGE_MS) {
    return 'UNAVAILABLE';
  }

  const healthTimestamp = timestampMs(health?.lastUpdate ?? health?.timestamp);
  if (healthCommunicationLost && (!Number.isFinite(healthTimestamp) || healthTimestamp >= sourceTimestamp)) {
    return 'UNAVAILABLE';
  }

  const classification = envelope?.measurementWindow?.oeeClassification;
  const activityFields = classification?.validatedActivityFields;
  const qualifiedSource = String(envelope?.cpsId || '').toLowerCase() === CPSLAI1 &&
    envelope?.evidenceStatus === OEE_EVIDENCE_STATUS &&
    envelope?.measurementWindow?.basis === OEE_WINDOW_BASIS &&
    Array.isArray(activityFields) &&
    VALIDATED_ACTIVITY_FIELDS.every((field) => activityFields.includes(field)) &&
    classification?.candidateSignalsUsed === false &&
    classification?.lifecyclePhaseUsed === false &&
    classification?.operationModeUsed === false;

  if (!qualifiedSource) return 'UNKNOWN';
  if (classification?.evidenceReady === true && classification?.state === 'ACTIVE') return 'ACTIVE';
  if (classification?.evidenceReady === true && classification?.state === 'INACTIVE') return 'INACTIVE';
  if (healthCommunicationLost) return 'UNAVAILABLE';
  return 'UNKNOWN';
}

const firstAvailable = (...values) => values.find((value) =>
  value !== null && value !== undefined && value !== ''
);

export function selectCpsLai1ProductionMetrics(cps = {}) {
  const envelopeProduction = cps?.oee?.operationalEnvelope?.production || {};
  const production = cps?.production || {};
  const operationalData = cps?.operationalData || {};
  return {
    totalCount: firstAvailable(
      production.cumulativeTotalCountSinceReset,
      envelopeProduction.cumulativeTotalCountSinceReset,
      operationalData.cumulativeTotalCountSinceReset,
      operationalData.totalCount,
      production.totalCount,
      envelopeProduction.totalCount,
    ) ?? null,
    completedCycles: firstAvailable(
      operationalData.completedCycles,
      production.completedCycles,
      envelopeProduction.completedCycles,
    ) ?? null,
    incompleteCycles: firstAvailable(
      operationalData.incompleteCycles,
      production.incompleteCycles,
      envelopeProduction.incompleteCycles,
    ) ?? null,
    lastCycleTimeMs: firstAvailable(
      operationalData.lastCycleTimeMs,
      production.lastCycleTimeMs,
      envelopeProduction.lastCycleTimeMs,
    ) ?? null,
    averageCycleTimeMs: firstAvailable(
      operationalData.averageCycleTimeMs,
      production.averageCycleTimeMs,
      envelopeProduction.averageCycleTimeMs,
    ) ?? null,
    firstProductionTimestamp: firstAvailable(
      operationalData.firstProductionTimestamp,
      production.firstProductionTimestamp,
      envelopeProduction.firstProductionTimestamp,
    ) ?? null,
    lastProductionTimestamp: firstAvailable(
      operationalData.lastProductionTimestamp,
      production.lastProductionTimestamp,
      envelopeProduction.lastProductionTimestamp,
    ) ?? null,
    snapshotTimestamp: firstAvailable(
      cps?.oee?.operationalEnvelope?.timestamp,
      cps?.oee?.lastUpdate,
      operationalData.lastUpdate,
    ) ?? null,
  };
}

export function observeCpsLai1CounterReset(previous = {}, currentCount) {
  const current = Number(currentCount);
  if (!Number.isFinite(current) || current < 0) return previous;
  const previousCount = Number(previous.previousCount);
  const hasPrevious = Number.isFinite(previousCount) && previousCount >= 0;
  return {
    previousCount: current,
    resetCount: Math.max(0, Number(previous.resetCount) || 0) + (hasPrevious && current < previousCount ? 1 : 0),
  };
}
