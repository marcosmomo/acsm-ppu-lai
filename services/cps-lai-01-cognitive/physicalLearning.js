import { createHash } from 'node:crypto';
import {
  buildQualifiedHistoricalAnalytics,
  isQualifiedPhysicalHealth,
  isQualifiedPhysicalOee,
  qualifiedHistoricalOeeEvidenceId,
  qualifyHistoricalOperationalRecord,
} from '../../lib/analytics/cpsLai1PhysicalAnalytics.mjs';
import { assertPhysicalLearningEnvelope, CPS_ID, PHYSICAL_LEARNING_CONTRACT } from './contracts.js';

export const PHYSICAL_LEARNING_METHOD = 'INCREMENTAL_QUALIFIED_PHYSICAL_STATISTICS_V1';
const OUTPUT_TOPIC = 'acsm/cpslai1/learning';
const REFERENCE_LIMIT = 24;
const MEDIAN_SAMPLE_LIMIT = 2000;

const iso = (value) => {
  const parsed = typeof value === 'number' ? value : Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const finite = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const sortedCriteria = (payload) => Array.isArray(payload?.criteria?.evaluated)
  ? payload.criteria.evaluated
  : Object.values(payload?.criteria?.evaluated || {});

function recordIdentity(record) {
  const payload = record?.payload || {};
  if (record?.recordType === 'oee') return `oee:${qualifiedHistoricalOeeEvidenceId(payload) || record?.recordId || hash(payload)}`;
  if (record?.recordType === 'health') return `health:${payload?.evidence?.lastEvaluationId || hash([
    payload.healthState, payload.evaluationState, payload.health, payload.communication?.state,
  ])}`;
  if (record?.recordType === 'telemetry') return `telemetry:${hash({
    source: payload.source,
    sensors: Object.fromEntries(['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit', 'SlideRetracted', 'SlideExtended'].map((key) => [key, payload[key] ?? null])),
    communication: payload.communication?.available ?? null,
  })}`;
  if (record?.recordType === 'operational_state') return `status:${hash({
    mode: payload.operationMode || payload.operationalMode,
    evidenceStatus: payload.operationModeEvidence?.status || payload.operationalStateEvidence?.status || payload.evidenceStatus || null,
  })}`;
  return record?.recordId || record?.dedupeKey || hash([record?.recordType, record?.topic, record?.payload]);
}

function physicalRecord(topic, payload, timestamp) {
  const recordType = topic.endsWith('/oee') ? 'oee'
    : topic.endsWith('/health') ? 'health'
      : topic.endsWith('/data') ? 'telemetry' : 'operational_state';
  return {
    cpsId: CPS_ID, recordType, topic,
    sourceTimestamp: iso(timestamp || payload?.timestamp || payload?.calculatedAt),
    payload: { ...payload, cpsId: payload?.cpsId || CPS_ID },
    provenance: { sourceTopic: topic },
  };
}

function stats(values, { exactValues = values, medianWindow = 'all retained values' } = {}) {
  const data = values.filter(Number.isFinite);
  let count = 0; let mean = 0; let m2 = 0; let min = null; let max = null;
  for (const value of data) {
    count += 1;
    const delta = value - mean;
    mean += delta / count;
    m2 += delta * (value - mean);
    min = min === null ? value : Math.min(min, value);
    max = max === null ? value : Math.max(max, value);
  }
  const numericExactValues = exactValues.filter(Number.isFinite);
  const ordered = numericExactValues.slice(-MEDIAN_SAMPLE_LIMIT).sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  const median = !ordered.length ? null : ordered.length % 2
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
  const variance = count > 1 ? m2 / (count - 1) : null;
  return {
    count, min, max, mean: count ? mean : null, median, variance,
    standardDeviation: variance === null ? null : Math.sqrt(variance),
    medianMethod: numericExactValues.length <= MEDIAN_SAMPLE_LIMIT ? 'EXACT_RETAINED_VALUES' : 'EXACT_RECENT_BOUNDED_WINDOW',
    medianSampleCount: ordered.length, medianWindow,
  };
}

function addRecent(list, item) {
  return [...list, item].slice(-REFERENCE_LIMIT);
}

export class PhysicalLearningModel {
  constructor({ createdAt = new Date().toISOString(), maxRecords = 50000, now = () => new Date().toISOString() } = {}) {
    this.now = now;
    this.createdAt = iso(createdAt) || this.#now();
    this.updatedAt = null;
    this.maxRecords = maxRecords;
    this.records = new Map();
    this.model = null;
    this.lastContentHash = null;
    this.lastTimestamp = null;
    this.lastOeeEvidenceId = null;
    this.oeeEvidenceIds = new Set();
    this.oeeSequence = 0;
    this.reconstruction = { requestedFrom: null, requestedTo: null, actualFrom: null, actualTo: null, complete: true, recordLimit: maxRecords };
  }

  reconstruct(records, reconstruction = {}) {
    this.records.clear();
    this.lastContentHash = null;
    this.lastOeeEvidenceId = null;
    this.oeeEvidenceIds.clear();
    this.oeeSequence = 0;
    this.lastTimestamp = null;
    this.updatedAt = null;
    this.model = null;
    this.reconstruction = { ...this.reconstruction, ...reconstruction };
    const sorted = [...records].sort((a, b) => Date.parse(a.sourceTimestamp || a.payload?.timestamp || a.payload?.calculatedAt || 0) - Date.parse(b.sourceTimestamp || b.payload?.timestamp || b.payload?.calculatedAt || 0));
    for (const record of sorted.slice(-this.maxRecords)) this.#acceptRecord(record);
    this.lastTimestamp = this.#eventRecords().at(-1)?.sourceTimestamp || this.lastTimestamp;
    return this.envelope({ updateState: 'IDLE' });
  }

  reconcile(records = [], reconstruction = null) {
    let acceptedCount = 0;
    const sorted = [...records].sort((a, b) => Date.parse(a.sourceTimestamp || a.payload?.timestamp || a.payload?.calculatedAt || 0) - Date.parse(b.sourceTimestamp || b.payload?.timestamp || b.payload?.calculatedAt || 0));
    for (const record of sorted) if (this.#acceptRecord(record)) acceptedCount += 1;
    if (reconstruction) this.reconstruction = { ...this.reconstruction, ...reconstruction };
    this.envelope({ updateState: acceptedCount ? 'LEARNING' : 'IDLE' });
    return { acceptedCount, envelope: this.model };
  }

  restoreCheckpointState(state) {
    if (!state || state.modelId !== 'cpslai1-physical-learning-v1' ||
      state.learningMethod !== PHYSICAL_LEARNING_METHOD || !Array.isArray(state.records) ||
      state.records.length > this.maxRecords || !Number.isFinite(Date.parse(state.createdAt || '')) ||
      !Number.isFinite(Date.parse(state.updatedAt || ''))) {
      throw new Error('Checkpoint state is incompatible with Physical Learning v1.');
    }
    this.createdAt = iso(state.createdAt);
    this.updatedAt = iso(state.updatedAt);
    this.records.clear();
    this.oeeEvidenceIds.clear();
    this.oeeSequence = 0;
    this.lastContentHash = null;
    this.lastTimestamp = null;
    this.model = null;
    this.reconstruction = { ...this.reconstruction, ...(state.reconstruction || {}) };
    const sorted = [...state.records].sort((a, b) => Date.parse(a.sourceTimestamp || 0) - Date.parse(b.sourceTimestamp || 0));
    let acceptedCount = 0;
    for (const record of sorted) if (this.#acceptRecord(record)) acceptedCount += 1;
    if (acceptedCount !== state.records.length) {
      throw new Error('Checkpoint contains unqualified or duplicate evidence records.');
    }
    this.lastTimestamp = iso(state.lastTimestamp) || this.lastTimestamp;
    this.lastContentHash = typeof state.contentHash === 'string' ? state.contentHash : null;
    const envelope = this.envelope({ updateState: 'IDLE' });
    return { envelope, versionPreserved: envelope.modelVersion === state.modelVersion };
  }

  toCheckpointState() {
    const envelope = this.envelope({ updateState: 'IDLE' });
    return {
      modelId: envelope.modelId,
      learningMethod: PHYSICAL_LEARNING_METHOD,
      modelVersion: envelope.modelVersion,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt || this.createdAt,
      lastTimestamp: this.lastTimestamp,
      maxRecords: this.maxRecords,
      contentHash: this.lastContentHash,
      reconstruction: structuredClone(this.reconstruction),
      records: this.#eventRecords().map((record) => structuredClone(record)),
      publishedModel: structuredClone(envelope),
    };
  }

  ingest(topic, payload, timestamp = null) {
    if (!['cpslai1/oee', 'cpslai1/health', 'cpslai1/data', 'cpslai1/status'].includes(topic)) return { changed: false, envelope: this.model };
    const previousVersion = this.envelope({ updateState: 'IDLE' })?.modelVersion;
    const record = physicalRecord(topic, payload, timestamp);
    const accepted = this.#acceptRecord(record);
    const envelope = this.envelope({ updateState: 'IDLE' });
    const changed = envelope.modelVersion !== previousVersion;
    envelope.updateState = changed ? 'LEARNING' : 'IDLE';
    return { changed, accepted, envelope };
  }

  #acceptRecord(record) {
    if (!record.sourceTimestamp || !qualifyHistoricalOperationalRecord(record)) return false;
    const id = recordIdentity(record);
    let storageId = id;
    if (record.recordType === 'oee') {
      if (this.oeeEvidenceIds.has(id)) return false;
      this.oeeEvidenceIds.add(id);
      this.lastOeeEvidenceId = id;
      this.oeeSequence += 1;
      storageId = `oee-event:${this.oeeSequence}:${id}`;
      record = { ...record, _physicalLearningEvaluationId: id, _physicalLearningEventId: storageId };
    }
    if (this.records.has(storageId)) return false;
    this.records.set(storageId, record);
    while (this.records.size > this.maxRecords) {
      const oldest = this.records.entries().next().value;
      if (!oldest) break;
      const [oldestId, oldestRecord] = oldest;
      this.records.delete(oldestId);
      if (oldestRecord.recordType === 'oee') {
        this.oeeEvidenceIds.delete(oldestRecord._physicalLearningEvaluationId || recordIdentity(oldestRecord));
      }
    }
    this.lastTimestamp = record.sourceTimestamp;
    this.model = null;
    return true;
  }

  #eventRecords() {
    return [...this.records.values()].sort((a, b) => Date.parse(a.sourceTimestamp) - Date.parse(b.sourceTimestamp));
  }

  envelope({ updateState = 'IDLE' } = {}) {
    if (!this.model) this.model = this.#buildModel(updateState);
    else this.model.updateState = updateState;
    return this.model;
  }

  #buildModel(updateState) {
    const records = this.#eventRecords();
    const analytics = buildQualifiedHistoricalAnalytics(records, { maxSamples: Math.min(this.maxRecords, 1000) });
    const oeeEvaluations = new Map();
    const windowValues = new Map();
    const healthEvaluations = new Map();
    const sequences = new Map();
    const context = { activeTransitions: 0, inactiveTransitions: 0, productionResumptions: 0, latestCommunicationAvailability: 'UNKNOWN', observedModes: [], counterResets: 0, counterJumpDurationsSkipped: 0, windowChanges: 0 };
    let previousActivity = null;
    let previousCounters = null;
    let previousWindow = null;
    let trainingFrom = null;
    let trainingTo = null;
    for (const record of records) {
      const payload = record.payload || {};
      const at = iso(record.sourceTimestamp);
      if (record.recordType === 'oee' && isQualifiedPhysicalOee(payload)) {
        const classification = payload.measurementWindow?.oeeClassification?.state;
        const windowId = payload.measurementWindow?.startedAt || null;
        if (classification === 'INACTIVE') {
          if (previousActivity !== 'INACTIVE') context.inactiveTransitions += 1;
          previousActivity = 'INACTIVE';
          continue;
        }
        if (classification === 'ACTIVE') {
          if (previousActivity !== 'ACTIVE') context.activeTransitions += 1;
          if (previousActivity === 'INACTIVE') context.productionResumptions += 1;
          previousActivity = 'ACTIVE';
        }
        const id = record._physicalLearningEvaluationId || qualifiedHistoricalOeeEvidenceId(payload);
        const eventId = record._physicalLearningEventId || id;
        if (id) {
          oeeEvaluations.set(eventId, { id, eventId, at, windowId, metrics: {
            oee: finite(payload.oee?.current), availability: finite(payload.oee?.availability),
            performance: finite(payload.oee?.performance), quality: finite(payload.oee?.quality),
          } });
          if (windowId && classification === 'ACTIVE') windowValues.set(windowId, oeeEvaluations.get(eventId));
        }
        const completed = finite(payload.production?.completedCycles);
        const duration = finite(payload.production?.lastCycleTimeMs);
        const cycleIdentity = iso(payload.production?.lastProductionTimestamp);
        if (previousWindow && windowId && previousWindow !== windowId) {
          context.windowChanges += 1;
          previousCounters = null;
        }
        if (previousCounters && completed !== null && previousCounters.completed !== null) {
          const delta = completed - previousCounters.completed;
          if (delta < 0) { context.counterResets += 1; }
          else if (delta > 1) context.counterJumpDurationsSkipped += delta;
          else if (delta === 1 && duration > 0 && cycleIdentity) {
            // Counter delta plus explicit last-cycle duration is the observed cycle evidence.
          }
        }
        if (completed !== null) previousCounters = { completed };
        if (windowId) previousWindow = windowId;
      } else if (record.recordType === 'health' && isQualifiedPhysicalHealth(payload)) {
        if (payload.healthState === 'INACTIVE_HOLD' || payload.evaluationState === 'INACTIVE_HOLD') continue;
        if (payload.communication?.available === true || payload.communication?.state === 'AVAILABLE') context.latestCommunicationAvailability = 'AVAILABLE';
        if (payload.communication?.available === false || payload.communication?.state === 'COMMUNICATION_LOST' || payload.healthState === 'COMMUNICATION_LOST') context.latestCommunicationAvailability = 'UNAVAILABLE';
        const evalId = payload.evidence?.lastEvaluationId || payload.calculatedAt;
        const evaluatedCriteria = sortedCriteria(payload);
        if (evalId && finite(payload.health) !== null && evaluatedCriteria.length) {
          const criteriaCounts = { evaluated: evaluatedCriteria.length, conforming: 0, nonConforming: 0, notEvaluated: 0 };
          for (const criterion of evaluatedCriteria) {
            if (criterion.state === 'CONFORMING') criteriaCounts.conforming += 1;
            else if (criterion.state === 'NON_CONFORMING') criteriaCounts.nonConforming += 1;
            else criteriaCounts.notEvaluated += 1;
          }
          healthEvaluations.set(String(evalId), { id: String(evalId), at: iso(payload.calculatedAt) || at, score: finite(payload.health), coverage: finite(payload.criteria?.coverage?.ratio), criteriaCounts });
        }
        for (const criterion of evaluatedCriteria) {
          if (criterion?.id !== 'QUALIFIED_PRODUCTIVE_SEQUENCE' || criterion?.state !== 'CONFORMING') continue;
          const entryAt = iso(criterion.entryAt); const middleAt = iso(criterion.middleAt); const exitAt = iso(criterion.exitAt);
          const cycleTimeMs = finite(criterion.cycleTimeMs); const checks = criterion.temporalChecks || {};
          if (!entryAt || !middleAt || !exitAt || !(Date.parse(entryAt) < Date.parse(middleAt) && Date.parse(middleAt) < Date.parse(exitAt)) || !(cycleTimeMs > 0) || checks.timestampsValid !== true || checks.positiveDuration !== true || checks.ordered !== true) continue;
          const id = `${entryAt}|${middleAt}|${exitAt}`;
          sequences.set(id, { id, entryAt, middleAt, exitAt, cycleTimeMs, evaluationId: payload.evidence?.lastEvaluationId || null, coverage: finite(payload.criteria?.coverage?.ratio) });
        }
      } else if (record.recordType === 'telemetry') {
        const comm = payload.communication?.available;
        if (comm === true) context.latestCommunicationAvailability = 'AVAILABLE';
        if (comm === false) context.latestCommunicationAvailability = 'UNAVAILABLE';
      } else if (record.recordType === 'operational_state') {
        const mode = payload.operationMode || payload.operationalMode;
        if (mode && (payload.operationModeEvidence || payload.operationalStateEvidence) && !context.observedModes.includes(mode)) context.observedModes.push(mode);
      }
    }
    const cyclesById = new Map();
    for (const sample of analytics.state.cycleSamples || []) {
      if (sample.individuallyObserved === true && sample.completedCountDelta === 1 && sample.cycleIdentity && sample.durationMs > 0) {
        cyclesById.set(`oee:${sample.cycleIdentity}`, sample.durationMs);
      }
    }
    const oeeWindowValues = [...windowValues.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const oeeProfiles = Object.fromEntries(['oee', 'availability', 'performance', 'quality'].map((metric) => [metric, stats(
      oeeWindowValues.map((item) => item.metrics[metric]).filter(Number.isFinite),
      { exactValues: oeeWindowValues.map((item) => item.metrics[metric]).filter(Number.isFinite), medianWindow: 'one latest qualified value per productive measurement window' },
    )]));
    const cycleValues = [...cyclesById.values()];
    const sequenceValues = [...sequences.values()];
    const healthValues = [...healthEvaluations.values()];
    const learningTimes = [
      ...[...oeeEvaluations.values()].map((item) => item.at),
      ...healthValues.map((item) => item.at),
      ...sequenceValues.map((item) => item.exitAt),
    ].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b));
    trainingFrom = learningTimes[0] || null;
    trainingTo = learningTimes.at(-1) || null;
    const evidenceReferences = [
      ...[...oeeEvaluations.values()].map((item) => ({ type: 'oee_evaluation', id: item.id, at: item.at })),
      ...healthValues.map((item) => ({ type: 'health_evaluation', id: item.id, at: item.at })),
      ...[...cyclesById.keys()].map((id) => ({ type: 'oee_cycle', id, at: id.slice(4) })),
      ...sequenceValues.map((item) => ({ type: 'qualified_sequence', id: item.id, at: item.exitAt })),
    ].sort((a, b) => Date.parse(a.at || 0) - Date.parse(b.at || 0)).slice(-REFERENCE_LIMIT);
    const oeeCycleStats = stats(cycleValues, { medianWindow: 'all retained unique observed OEE cycle durations' });
    const sequenceStats = stats(sequenceValues.map((item) => item.cycleTimeMs), { medianWindow: 'all retained unique qualified Health sequences' });
    const coverageStats = stats(healthValues.map((item) => item.coverage).filter(Number.isFinite));
    const sharedCycleIdentityCount = [...cyclesById.keys()].filter((id) => sequenceValues.some((sequence) => id === `oee:${sequence.exitAt}`)).length;
    const criteriaCounts = healthValues.reduce((result, item) => {
      for (const key of Object.keys(result)) result[key] += item.criteriaCounts?.[key] || 0;
      return result;
    }, { evaluated: 0, conforming: 0, nonConforming: 0, notEvaluated: 0 });
    const profile = {
      operationalPerformance: { independentWindowCount: windowValues.size, uniqueEvaluationCount: oeeEvaluations.size, perWindowMetrics: oeeProfiles },
      productionCycles: { uniqueCycleCount: cyclesById.size, sampleLimit: 1000, sharedPhysicalIdentityCount: sharedCycleIdentityCount, lastDurationMs: [...cyclesById.values()].at(-1) ?? null, durationMs: oeeCycleStats },
      qualifiedPhysicalSequences: { uniqueSequenceCount: sequences.size, uniqueHealthEvaluationCount: healthEvaluations.size, sharedOeeCycleIdentityCount: sharedCycleIdentityCount, durationMs: sequenceStats, evaluationCoverage: coverageStats, criteriaCounts, healthScores: stats(healthValues.map((item) => item.score)) },
      operationalContext: context,
    };
    const counts = {
      evidenceCount: records.length,
      uniqueEvaluationCount: oeeEvaluations.size + healthEvaluations.size,
      productiveWindowCount: windowValues.size,
      observedCycleCount: cyclesById.size,
      qualifiedSequenceCount: sequences.size,
    };
    const learningPeriod = { from: trainingFrom, to: trainingTo };
    const status = counts.uniqueEvaluationCount || counts.observedCycleCount || counts.qualifiedSequenceCount
      ? 'PRELIMINARY' : 'INSUFFICIENT_EVIDENCE';
    const learnedProfiles = profile;
    const limitations = [
      'Experimental incremental statistical characterization; not a fault diagnosis or mechanical-integrity assessment.',
      'evidenceCount is the number of retained semantically distinct qualified source records; it is not an independent-sample count.',
      'OEE/APQ values are correlated cumulative snapshots; the performance profile uses one latest qualified value per productive measurement window.',
      'Availability excludes physical inactivity; Quality is an experimental assumption and product quality is not validated.',
      'The OEE reference cycle time is provisional; no failure threshold is learned or applied.',
      'Health describes conformity and coverage of evaluated physical criteria only; a score of 100 is not complete mechanical-integrity evidence.',
      'OEE cycle durations and Health sequence durations use distinct temporal definitions and remain separate, including any shared physical cycle.',
      `Only the most recent ${this.maxRecords} qualified source records are retained for bounded checkpointing and deduplication; older identities outside this horizon cannot be guaranteed against replay.`,
      windowValues.size <= 1
        ? 'The available interval has at most one independent productive measurement window; scientific maturity remains PRELIMINARY.'
        : 'Evaluation across additional independent productive windows is still required before any maturity claim beyond PRELIMINARY.',
    ];
    const content = {
      counts, learningPeriod, learnedProfiles, evidenceReferences, status,
    };
    const contentHash = hash(content);
    const changed = contentHash !== this.lastContentHash;
    if (changed) {
      this.lastContentHash = contentHash;
      this.updatedAt = this.#now();
    }
    const modelVersion = `v1-${contentHash.slice(0, 12)}`;
    return assertPhysicalLearningEnvelope({
      contractVersion: PHYSICAL_LEARNING_CONTRACT, schemaVersion: '1.0', cpsId: CPS_ID,
      modelId: 'cpslai1-physical-learning-v1', modelVersion,
      learningMethod: PHYSICAL_LEARNING_METHOD, outputTopic: OUTPUT_TOPIC,
      modelStatus: status, updateState,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt || this.createdAt,
      timestamp: this.updatedAt || this.createdAt,
      lastEvidenceAt: this.lastTimestamp,
      trainingPeriod: { ...learningPeriod, requestedFrom: this.reconstruction.requestedFrom, requestedTo: this.reconstruction.requestedTo, reconstructionComplete: this.reconstruction.complete },
      evidenceCount: counts.evidenceCount, uniqueEvaluationCount: counts.uniqueEvaluationCount,
      productiveWindowCount: counts.productiveWindowCount, observedCycleCount: counts.observedCycleCount,
      qualifiedSequenceCount: counts.qualifiedSequenceCount,
      learnedProfiles, evidenceReferences,
      provenance: { producer: 'CPS_LAI_01_LOCAL_COGNITIVE_SERVICE', sourceTopics: ['cpslai1/data', 'cpslai1/status', 'cpslai1/oee', 'cpslai1/health'], historySource: 'CPS_LAI_01_READ_ONLY_QUERY_API', storage: 'LOCAL_CHECKPOINT_V1_WITH_QUERY_API_RECONCILIATION' },
      methodologicalLimitations: limitations,
      reconstruction: { ...this.reconstruction, retainedRecordCount: records.length, partial: !this.reconstruction.complete },
    });
  }

  #setUpdatedAt() {
    this.updatedAt = this.#now();
    return this.updatedAt;
  }

  #now() {
    const value = this.now();
    return iso(value) || new Date().toISOString();
  }
}

export function normalizePhysicalLearningRecord(record) {
  if (!record || typeof record !== 'object') return null;
  return qualifyHistoricalOperationalRecord(record) ? record : null;
}
