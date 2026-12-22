import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildQualifiedHistoricalAnalytics,
  createPhysicalAnalyticsState,
  descriptiveStatistics,
  ingestPhysicalRealtimeSnapshot,
  isQualifiedPhysicalHealth,
  isQualifiedPhysicalOee,
  qualifyHistoricalOperationalRecord,
  summarizePhysicalAnalytics,
} from '../lib/analytics/cpsLai1PhysicalAnalytics.mjs';
import {
  deriveCpsLai1PhysicalProductionActivity,
  formatPhysicalTimestamp,
  observeCpsLai1CounterReset,
  selectCpsLai1ProductionMetrics,
} from '../lib/analytics/cpsLai1PhysicalPresentation.mjs';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const oee = (overrides = {}) => ({
  schemaVersion: '1.0',
  cpsId: 'cpslai1',
  timestamp: '2026-12-17T12:00:00.000Z',
  calculationState: 'OPERATIONAL_OEE_PROXY',
  oee: { current: 0, availability: 1, performance: 0, quality: 1 },
  time: { plannedProductionTimeMs: 1000, runTimeMs: 1000 },
  production: { totalCount: 0, completedCycles: 0, incompleteCycles: 0, lastCycleTimeMs: null },
  measurementWindow: {
    startedAt: '2026-12-17T11:00:00.000Z',
    basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY',
    inactivityExcluded: true,
    plannedDemandRequired: false,
  },
  evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
  ...overrides,
});

const health = (overrides = {}) => ({
  schemaVersion: '1.0',
  cpsId: 'cpslai1',
  timestamp: '2026-12-17T12:00:00.000Z',
  calculatedAt: '2026-12-17T11:59:59.000Z',
  lastEvidenceAt: '2026-12-17T11:59:59.000Z',
  lastValidAt: '2026-12-17T11:59:59.000Z',
  healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
  producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER',
  source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE',
  method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
  health: 0,
  current: 0,
  score: 0,
  healthState: 'QUALIFIED_DEGRADED',
  evaluationState: 'ACTIVE',
  criteria: { evaluated: [{}], conforming: [], nonConforming: [{}], notEvaluated: [], coverage: { ratio: 1 } },
  communication: { dataFresh: true },
  evidence: { lastEvaluationId: 'evaluation-1' },
  ...overrides,
});

const snapshot = ({ oeePayload = oee(), healthPayload = health(), operationalData = {} } = {}) => ({
  analytics: oeePayload,
  cps: {
    oee: { operationalEnvelope: oeePayload },
    health: { rawPayload: healthPayload },
    operationalData: {
      PieceAtEntry: false,
      PieceAtMiddle: false,
      PieceAtExit: false,
      SlideRetracted: true,
      SlideExtended: false,
      totalCount: 0,
      completedCycles: 0,
      incompleteCycles: 0,
      lastCycleTimeMs: null,
      lastUpdate: '2026-12-17T12:00:00.000Z',
      ...operationalData,
    },
  },
});

test('qualified contracts accept zero and reject synthetic or incompatible methods', () => {
  assert.equal(isQualifiedPhysicalOee(oee()), true);
  assert.equal(isQualifiedPhysicalHealth(health()), true);
  assert.equal(isQualifiedPhysicalOee(oee({ calculationState: 'SYNTHETIC' })), false);
  assert.equal(isQualifiedPhysicalHealth(health({ source: 'SYNTHETIC_EMULATOR' })), false);
  assert.equal(isQualifiedPhysicalHealth(health({ method: 'OPERATIONAL_STATE_TABLE' })), false);
});

test('heartbeats do not create artificial OEE or Health samples', () => {
  const first = ingestPhysicalRealtimeSnapshot(createPhysicalAnalyticsState(), snapshot());
  const heartbeat = snapshot({
    oeePayload: oee({ timestamp: '2026-12-17T12:00:30.000Z' }),
    healthPayload: health({ timestamp: '2026-12-17T12:00:30.000Z' }),
  });
  const second = ingestPhysicalRealtimeSnapshot(first.state, heartbeat);
  assert.equal(second.state.oeeSamples.length, 1);
  assert.equal(second.state.healthSamples.length, 1);
  assert.equal(second.changed, false);
});

test('INACTIVE_HOLD preserves the display value without creating a Health evaluation', () => {
  const first = ingestPhysicalRealtimeSnapshot(createPhysicalAnalyticsState(), snapshot());
  const held = snapshot({
    healthPayload: health({
      timestamp: '2026-12-17T12:01:00.000Z',
      healthState: 'INACTIVE_HOLD',
      evaluationState: 'INACTIVE_HOLD',
    }),
  });
  const second = ingestPhysicalRealtimeSnapshot(first.state, held);
  assert.equal(second.state.healthSamples.length, 1);
});

test('counter advances record count deltas without inventing missing cycle durations', () => {
  const baseline = ingestPhysicalRealtimeSnapshot(createPhysicalAnalyticsState(), snapshot()).state;
  const oneCycle = ingestPhysicalRealtimeSnapshot(baseline, snapshot({
    oeePayload: oee({
      timestamp: '2026-12-17T12:00:10.000Z',
      time: { plannedProductionTimeMs: 2000, runTimeMs: 2000 },
      production: { totalCount: 1, completedCycles: 1, incompleteCycles: 0, lastCycleTimeMs: 2020 },
    }),
    operationalData: { totalCount: 1, completedCycles: 1, lastCycleTimeMs: 2020, lastUpdate: '2026-12-17T12:00:10.000Z' },
  })).state;
  assert.equal(oneCycle.cycleSamples.length, 1);
  assert.equal(oneCycle.cycleSamples[0].durationMs, 2020);
  assert.equal(oneCycle.cycleSamples[0].individuallyObserved, true);

  const jump = ingestPhysicalRealtimeSnapshot(oneCycle, snapshot({
    oeePayload: oee({
      timestamp: '2026-12-17T12:00:20.000Z',
      time: { plannedProductionTimeMs: 3000, runTimeMs: 3000 },
      production: { totalCount: 4, completedCycles: 4, incompleteCycles: 0, lastCycleTimeMs: 2100 },
    }),
    operationalData: { totalCount: 4, completedCycles: 4, lastCycleTimeMs: 2100, lastUpdate: '2026-12-17T12:00:20.000Z' },
  })).state;
  assert.equal(jump.cycleSamples.length, 2);
  assert.equal(jump.cycleSamples[1].completedCountDelta, 3);
  assert.equal(jump.cycleSamples[1].individuallyObserved, false);
});

test('restarted counters do not create negative production or artificial cycles', () => {
  let state = ingestPhysicalRealtimeSnapshot(createPhysicalAnalyticsState(), snapshot({
    operationalData: { totalCount: 10, completedCycles: 8, incompleteCycles: 2 },
  })).state;
  state = ingestPhysicalRealtimeSnapshot(state, snapshot({
    operationalData: { totalCount: 0, completedCycles: 0, incompleteCycles: 0, lastUpdate: '2026-12-17T12:01:00.000Z' },
  })).state;
  assert.equal(state.counterResets, 1);
  assert.equal(state.cycleSamples.length, 0);
});

test('descriptive statistics use only finite observations', () => {
  const stats = descriptiveStatistics([null, 0, 2, 4, undefined]);
  assert.deepEqual({ latest: stats.latest, min: stats.min, max: stats.max, mean: stats.mean, median: stats.median, count: stats.count },
    { latest: 4, min: 0, max: 4, mean: 2, median: 2, count: 3 });
});

test('production counters are selected from the CPS payload independently of session samples and preserve zero', () => {
  const cps = {
    production: { cumulativeTotalCountSinceReset: 16, completedCycles: 8, incompleteCycles: 2, lastCycleTimeMs: 2100, averageCycleTimeMs: 2050 },
    operationalData: { totalCount: null, completedCycles: null, incompleteCycles: null, lastCycleTimeMs: null },
    oee: { operationalEnvelope: { timestamp: '2026-12-17T12:00:00.000Z', production: { cumulativeTotalCountSinceReset: 15 } } },
  };
  assert.deepEqual(selectCpsLai1ProductionMetrics(cps), {
    totalCount: 16,
    completedCycles: 8,
    incompleteCycles: 2,
    lastCycleTimeMs: 2100,
    averageCycleTimeMs: 2050,
    firstProductionTimestamp: null,
    lastProductionTimestamp: null,
    snapshotTimestamp: '2026-12-17T12:00:00.000Z',
  });
  assert.equal(selectCpsLai1ProductionMetrics({ production: { cumulativeTotalCountSinceReset: 0, completedCycles: 0 } }).totalCount, 0);
});

test('counter reset tracking is independent and recognizes zero and actual decreases', () => {
  let observation = observeCpsLai1CounterReset({}, 16);
  observation = observeCpsLai1CounterReset(observation, 16);
  assert.equal(observation.resetCount, 0);
  observation = observeCpsLai1CounterReset(observation, 0);
  assert.equal(observation.resetCount, 1);
});

test('physical activity presentation only accepts fresh qualified adapter classification', () => {
  const nowMs = Date.parse('2026-12-17T12:00:00.000Z');
  const qualifiedOee = (state, timestamp = new Date(nowMs).toISOString()) => ({
    cpsId: 'cpslai1', timestamp,
    operationalEnvelope: {
      cpsId: 'cpslai1',
      timestamp,
      evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
      measurementWindow: { basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY', oeeClassification: {
        state, evidenceReady: true, candidateSignalsUsed: false, lifecyclePhaseUsed: false,
        operationModeUsed: false,
        validatedActivityFields: ['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit', 'SlideRetracted', 'SlideExtended'],
      } },
    },
  });
  assert.equal(deriveCpsLai1PhysicalProductionActivity({ oee: qualifiedOee('ACTIVE'), nowMs }), 'ACTIVE');
  assert.equal(deriveCpsLai1PhysicalProductionActivity({ oee: qualifiedOee('INACTIVE'), nowMs }), 'INACTIVE');
  assert.equal(deriveCpsLai1PhysicalProductionActivity({ oee: qualifiedOee('ACTIVE', new Date(nowMs - 6000).toISOString()), nowMs }), 'UNAVAILABLE');
  assert.equal(deriveCpsLai1PhysicalProductionActivity({ oee: qualifiedOee('ACTIVE'), health: { communication: { dataFresh: false }, timestamp: new Date(nowMs).toISOString() }, nowMs }), 'UNAVAILABLE');
  assert.equal(deriveCpsLai1PhysicalProductionActivity({ oee: { timestamp: new Date(nowMs).toISOString(), operationalEnvelope: {} }, nowMs }), 'UNKNOWN');
});

test('physical timestamps use browser-local formatting and invalid values remain absent', () => {
  const timestamp = '2026-12-17T12:00:00.000Z';
  assert.equal(formatPhysicalTimestamp(timestamp), new Date(timestamp).toLocaleString('pt-BR'));
  assert.equal(formatPhysicalTimestamp('not-a-timestamp'), '—');
});

test('cycle statistics expose sample deviation and preserve only observed cycle durations', () => {
  const stats = descriptiveStatistics([2100, 2300]);
  assert.equal(stats.count, 2);
  assert.equal(stats.dispersion, Math.sqrt(20000));
  assert.match(read('components/CpsLai1PhysicalAnalytics.js'), /Standard deviation/);
});

test('bounded in-memory windows retain only qualified new evidence', () => {
  let state = createPhysicalAnalyticsState({ maxSamples: 10 });
  for (let index = 0; index < 15; index += 1) {
    state = ingestPhysicalRealtimeSnapshot(state, snapshot({
      oeePayload: oee({
        timestamp: new Date(Date.parse('2026-12-17T12:00:00.000Z') + index * 1000).toISOString(),
        time: { plannedProductionTimeMs: index + 1, runTimeMs: index + 1 },
      }),
      healthPayload: health({ calculatedAt: new Date(Date.parse('2026-12-17T12:00:00.000Z') + index * 1000).toISOString(), evidence: { lastEvaluationId: `e-${index}` } }),
    })).state;
  }
  assert.equal(state.oeeSamples.length, 10);
  assert.equal(state.healthSamples.length, 10);
});

test('historical qualification excludes synthetic, emulated and legacy operational Health', () => {
  const { cpsId: _payloadCpsId, ...rawPhysicalOee } = oee();
  const validOee = {
    cpsId: 'cpslai1', recordType: 'oee', topic: 'cpslai1/oee', sourceTimestamp: oee().timestamp,
    payload: rawPhysicalOee,
    provenance: { publisher: 'cpslai1', source: 'cpslai1-mqtt', sourceTopic: 'cpslai1/oee' },
  };
  const validHealth = { cpsId: 'cpslai1', recordType: 'health', sourceTimestamp: health().timestamp, payload: health() };
  assert.equal(qualifyHistoricalOperationalRecord(validOee), true);
  assert.equal(qualifyHistoricalOperationalRecord({ ...validOee, topic: 'cpslai1/status' }), false);
  assert.equal(qualifyHistoricalOperationalRecord({ ...validOee, payload: { ...rawPhysicalOee, cpsId: 'cpslai2' } }), false);
  assert.equal(qualifyHistoricalOperationalRecord(validHealth), true);
  assert.equal(qualifyHistoricalOperationalRecord({ ...validOee, payload: { ...rawPhysicalOee, calculationState: 'SYNTHETIC' } }), false);
  assert.equal(qualifyHistoricalOperationalRecord({ ...validOee, provenance: { source: 'DEMO_RUNTIME' } }), false);
  assert.equal(qualifyHistoricalOperationalRecord({ ...validHealth, payload: health({ healthType: 'OPERATIONAL_HEALTH' }) }), false);
  const historical = buildQualifiedHistoricalAnalytics([validOee, validHealth]);
  assert.equal(historical.acceptedRecords, 2);
  assert.equal(historical.summary.sampleCounts.oee, 1);
  assert.equal(historical.summary.sampleCounts.health, 1);
});

test('historical OEE uses raw payload APQ values, ignores projection, and deduplicates inactive snapshots', () => {
  const raw = ({ timestamp, totalCount, completedCycles, incompleteCycles, cumulativeTotalCountSinceReset, lastCycleTimeMs, lastProductionTimestamp, windowStart, time }) => ({
    ...oee({
      timestamp,
      time: time || { plannedProductionTimeMs: totalCount * 1000, runTimeMs: totalCount * 1000 },
      production: { totalCount, completedCycles, incompleteCycles, cumulativeTotalCountSinceReset, lastCycleTimeMs, averageCycleTimeMs: 5576, lastProductionTimestamp },
      measurementWindow: { startedAt: windowStart, basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY', plannedDemandRequired: false,
        oeeClassification: { state: 'INACTIVE', evidenceReady: true } },
    }),
  });
  const toRecord = (payload, sourceTimestamp, projection = {}) => {
    const { cpsId: _payloadCpsId, ...withoutCpsId } = payload;
    return { cpsId: 'cpslai1', recordType: 'oee', topic: 'cpslai1/oee', sourceTimestamp, payload: withoutCpsId,
      projection, provenance: { source: 'cpslai1-mqtt', sourceTopic: 'cpslai1/oee' } };
  };
  const baseline = raw({ timestamp: '2026-12-17T20:18:12.347Z', totalCount: 24, completedCycles: 9, incompleteCycles: 15,
    cumulativeTotalCountSinceReset: 28, lastCycleTimeMs: 8073, lastProductionTimestamp: 1797540434351,
    windowStart: '2026-12-17T20:18:12.347Z', time: { plannedProductionTimeMs: 212180, runTimeMs: 212180 } });
  const next = raw({ timestamp: '2026-12-17T21:02:48.219Z', totalCount: 25, completedCycles: 10, incompleteCycles: 15,
    cumulativeTotalCountSinceReset: 29, lastCycleTimeMs: 7200, lastProductionTimestamp: 1797541368219,
    windowStart: '2026-12-17T20:18:12.347Z', time: { plannedProductionTimeMs: 213180, runTimeMs: 213180 } });
  const inactiveHeartbeat = raw({ ...{
    timestamp: '2026-12-17T21:02:49.219Z', totalCount: 25, completedCycles: 10, incompleteCycles: 15,
    cumulativeTotalCountSinceReset: 29, lastCycleTimeMs: 7200, lastProductionTimestamp: 1797541368219,
    windowStart: '2026-12-17T21:02:49.219Z', time: { plannedProductionTimeMs: 999999, runTimeMs: 999999 },
  } });
  const newWindowBaseline = raw({ timestamp: '2026-12-17T21:03:00.000Z', totalCount: 0, completedCycles: 0, incompleteCycles: 0,
    cumulativeTotalCountSinceReset: 29, lastCycleTimeMs: null, lastProductionTimestamp: 1797541368219,
    windowStart: '2026-12-17T21:03:00.000Z', time: { plannedProductionTimeMs: 0, runTimeMs: 0 } });
  const afterWindow = raw({ timestamp: '2026-12-17T21:03:10.000Z', totalCount: 1, completedCycles: 1, incompleteCycles: 0,
    cumulativeTotalCountSinceReset: 30, lastCycleTimeMs: 6400, lastProductionTimestamp: 1797541390000,
    windowStart: '2026-12-17T21:03:00.000Z', time: { plannedProductionTimeMs: 10000, runTimeMs: 10000 } });
  const historical = buildQualifiedHistoricalAnalytics([
    toRecord(afterWindow, afterWindow.timestamp),
    toRecord(inactiveHeartbeat, inactiveHeartbeat.timestamp),
    toRecord(next, next.timestamp, { oee: { current: null, availability: null } }),
    toRecord(baseline, baseline.timestamp),
    toRecord(newWindowBaseline, newWindowBaseline.timestamp),
  ]);
  assert.equal(historical.summary.sampleCounts.oee, 4);
  assert.equal(historical.summary.indicators.oee.count, 4);
  assert.equal(historical.summary.indicators.oee.latest, 0);
  assert.equal(historical.summary.indicators.availability.latest, 1);
  assert.equal(historical.summary.indicators.performance.latest, 0);
  assert.equal(historical.summary.indicators.quality.latest, 1);
  assert.equal(historical.summary.cycles.count, 2);
  assert.deepEqual(historical.state.cycleSamples.map((sample) => sample.durationMs), [7200, 6400]);
  assert.equal(historical.state.cycleSamples[0].completedCountDelta, 1);
  assert.equal(historical.state.counterResets, 0);
});

test('historical Health uses payload evaluation time and deduplicates repeated inactive holds', () => {
  const heldPayload = health({
    timestamp: '2026-12-17T12:05:00.000Z',
    calculatedAt: '2026-12-17T12:04:00.000Z',
    healthState: 'INACTIVE_HOLD', evaluationState: 'INACTIVE_HOLD',
    evidence: { lastEvaluationId: 'held-evaluation' },
  });
  const evaluatedPayload = health({
    timestamp: '2026-12-17T12:01:01.000Z',
    calculatedAt: '2026-12-17T12:01:00.000Z',
    evidence: { lastEvaluationId: 'evaluation-unique' },
  });
  const rows = [
    { cpsId: 'cpslai1', recordType: 'health', sourceTimestamp: '2026-12-17T12:05:01.000Z', payload: heldPayload,
      projection: { calculatedAt: '2026-12-17T12:05:01.000Z' } },
    { cpsId: 'cpslai1', recordType: 'health', sourceTimestamp: '2026-12-17T12:01:02.000Z', payload: evaluatedPayload,
      projection: { calculatedAt: '2026-12-17T12:01:02.000Z' } },
    { cpsId: 'cpslai1', recordType: 'health', sourceTimestamp: '2026-12-17T12:05:02.000Z', payload: heldPayload,
      projection: { calculatedAt: '2026-12-17T12:05:02.000Z' } },
  ];
  const historical = buildQualifiedHistoricalAnalytics(rows);
  assert.equal(historical.state.healthSamples.length, 1);
  assert.equal(historical.state.healthSamples[0].id, 'evaluation-unique|2026-12-17T12:01:00.000Z');
  assert.equal(historical.state.healthSamples[0].timestamp, '2026-12-17T12:01:00.000Z');
});

test('historical Health cycles use unique qualified physical sequence evidence', () => {
  const sequence = {
    id: 'QUALIFIED_PRODUCTIVE_SEQUENCE', state: 'CONFORMING',
    entryAt: '2026-12-17T12:00:00.000Z', middleAt: '2026-12-17T12:00:00.500Z', exitAt: '2026-12-17T12:00:01.500Z',
    cycleTimeMs: 1500, temporalChecks: { timestampsValid: true, positiveDuration: true, ordered: true },
  };
  const record = (sourceTimestamp, lastEvaluationId, criteria = sequence) => ({
    cpsId: 'cpslai1', recordType: 'health', sourceTimestamp,
    payload: health({ timestamp: sourceTimestamp, calculatedAt: sourceTimestamp, evidence: { lastEvaluationId }, criteria: { evaluated: [criteria] } }),
  });
  const secondSequence = { ...sequence, entryAt: '2026-12-17T12:01:00.000Z', middleAt: '2026-12-17T12:01:00.700Z', exitAt: '2026-12-17T12:01:02.000Z', cycleTimeMs: 2000 };
  const historical = buildQualifiedHistoricalAnalytics([
    record('2026-12-17T12:02:00.000Z', 'health-3', secondSequence),
    record('2026-12-17T12:00:02.000Z', 'health-1'),
    record('2026-12-17T12:00:03.000Z', 'health-2'),
  ]);
  assert.equal(historical.state.healthSamples.length, 3);
  assert.equal(historical.summary.qualifiedSequenceCycles.count, 2);
  assert.equal(historical.summary.qualifiedSequenceCycles.mean, 1750);
  assert.deepEqual(historical.state.qualifiedSequenceCycles.map((item) => item.id), [
    '2026-12-17T12:00:00.000Z|2026-12-17T12:00:00.500Z|2026-12-17T12:00:01.500Z',
    '2026-12-17T12:01:00.000Z|2026-12-17T12:01:00.700Z|2026-12-17T12:01:02.000Z',
  ]);
});

test('source integration hides unvalidated cognitive panels only for cpslai1', () => {
  const dashboard = read('components/CPSDashboard.js');
  const wrapper = read('components/CPSAnalyticsFromContext.js');
  assert.match(dashboard, /isCpsLai1 \? <CpsLai1PhysicalAnalytics/);
  assert.match(dashboard, /!isCpsLai1 && hasCognitiveAnalytics/);
  assert.match(dashboard, /!isCpsLai1 \? <DecisionSupportRecommendationsPanel/);
  assert.match(wrapper, /if \(effectiveCpsId === 'cpslai1'\) return undefined/);
  assert.match(wrapper, /effectiveCpsId !== 'cpslai1' && hasData/);
});

test('historical browser integration is bounded, paginated and does not expose credentials', () => {
  const component = read('components/CpsLai1PhysicalAnalytics.js');
  const route = read('app/api/cpslai1/analytics/operational/route.js');
  assert.match(component, /HISTORICAL_PAGE_LIMIT = 100/);
  assert.match(component, /HISTORICAL_PAGE_BATCH = 50/);
  assert.match(component, /Period partially loaded/);
  assert.match(component, /uniqueHistoricalRecords/);
  assert.match(component, /nextCursor/);
  assert.match(component, /Historical Analytics Unavailable/);
  assert.match(route, /process\.env\.CPSLAI1_QUERY_API_TOKEN/);
  assert.doesNotMatch(component, /CPSLAI1_QUERY_API_TOKEN|mongodb:\/\//);
  assert.match(route, /AbortSignal\.timeout\(5000\)/);
});

test('real-time Analytics has no MongoDB or historical API dependency', () => {
  const library = read('lib/analytics/cpsLai1PhysicalAnalytics.mjs');
  assert.doesNotMatch(library, /mongodb|fetch\(|api\/v1\/operational/i);
  const summary = summarizePhysicalAnalytics(createPhysicalAnalyticsState());
  assert.equal(summary.sampleCounts.oee, 0);
  assert.equal(summary.indicators.oee.latest, null);
});

test('navigation remains on the existing analytics route', () => {
  const navigation = read('lib/acsm/analyticsNavigation.mjs');
  const play = read('components/PlayFase.js');
  assert.match(navigation, /return `\/analytics\?\$\{params\.toString\(\)\}`/);
  assert.match(play, /href=\{analyticsHref\}/);
});

test('OEE, Health adapter and Node-RED flow are not modified by this Analytics implementation', () => {
  const status = read('lib/acsm/cpsLai1PhysicalHealth.mjs');
  assert.match(status, /UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1/);
  const flow = read('node-red/lai/flows/cps-lai-01-adapter-v2-runtime-export-2026-12-16.json');
  assert.match(flow, /OPERATIONAL_OEE_PROXY/);
  assert.match(flow, /Evaluate Qualified Physical Health/);
});
