import test from 'node:test';
import assert from 'node:assert/strict';
import { PhysicalPredictionEngine, PHYSICAL_PREDICTION_METHOD, PHYSICAL_PREDICTION_TARGET } from '../physicalPrediction.js';

const start = Date.parse('2026-12-17T10:00:00.000Z');
const iso = (offset) => new Date(start + offset).toISOString();
const model = { modelVersion: 'learning-v1-test', modelStatus: 'PRELIMINARY' };

function event(count, oeeDuration, offset, lastProductionOffset = offset, state = 'ACTIVE') {
  const timestamp = iso(offset);
  const payload = {
    cpsId: 'cpslai1', timestamp, calculationState: 'OPERATIONAL_OEE_PROXY', evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
    oee: { current: 0.7, availability: 0.8, performance: 0.9, quality: 1 },
    time: { plannedProductionTimeMs: 10000, runTimeMs: 9000 },
    measurementWindow: { basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY', plannedDemandRequired: false, startedAt: iso(0), oeeClassification: { state } },
    production: { completedCycles: count, lastCycleTimeMs: oeeDuration, lastProductionTimestamp: iso(lastProductionOffset), totalCount: count },
    communication: { available: true, dataFresh: true },
  };
  return { payload, record: { cpsId: 'cpslai1', recordType: 'oee', topic: 'cpslai1/oee', sourceTimestamp: timestamp, payload, provenance: { sourceTopic: 'cpslai1/oee' } } };
}

function qualifiedSequence(oeeEvent, durationMs, exitSkewMs = 1) {
  const exitMs = Date.parse(oeeEvent.payload.production.lastProductionTimestamp) - exitSkewMs;
  const entryMs = exitMs - durationMs;
  const middleMs = entryMs + Math.floor(durationMs / 2);
  const exitAt = new Date(exitMs).toISOString();
  const payload = {
    cpsId: 'cpslai1', timestamp: new Date(exitMs + 2).toISOString(), calculatedAt: new Date(exitMs + 2).toISOString(),
    health: 100, current: 100, score: 100, healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
    source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE', producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER',
    method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1', healthState: 'QUALIFIED_HEALTHY', evaluationState: 'EVALUATED',
    evidence: { lastEvaluationId: `${new Date(entryMs).toISOString()}|${new Date(middleMs).toISOString()}|${exitAt}` },
    criteria: { evaluated: [{
      id: 'QUALIFIED_PRODUCTIVE_SEQUENCE', state: 'CONFORMING',
      entryAt: new Date(entryMs).toISOString(), middleAt: new Date(middleMs).toISOString(), exitAt,
      cycleTimeMs: durationMs, temporalChecks: { timestampsValid: true, positiveDuration: true, ordered: true },
    }] },
  };
  return { cpsId: 'cpslai1', recordType: 'health', topic: 'cpslai1/health', sourceTimestamp: payload.timestamp, payload, provenance: { sourceTopic: 'cpslai1/health' } };
}

function pairedHistory(count, { oeeDuration = 854124, sequenceDuration = (n) => 900 + n * 20 } = {}) {
  const events = Array.from({ length: count }, (_, index) => event(index + 1, oeeDuration, (index + 1) * 10_000));
  const baseline = event(0, null, 0, 0);
  const records = [baseline.record, ...events.flatMap((item, index) => [item.record, qualifiedSequence(item, sequenceDuration(index + 1))])];
  return { events, records };
}

test('seeds only the last ten matched qualified physical sequences, not unmatched or OEE durations', () => {
  const shortHistory = pairedHistory(9);
  const unmatchedOnly = event(10, 854124, 100_000);
  const shortEngine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(start + 102_000).toISOString() });
  assert.equal(shortEngine.seedHistory([...shortHistory.records, unmatchedOnly.record]), 9);

  const { records } = pairedHistory(12, { sequenceDuration: () => 2010 });
  const unmatched = event(13, 854124, 130_000);
  const history = [...records, unmatched.record];
  let clock = start + 132_000;
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  assert.equal(engine.seedHistory(history), 10);

  const heartbeat = event(12, 854124, 121_000, 120_000);
  const forecast = engine.observe({
    payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: history,
    record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'CURRENT',
  });
  assert.equal(forecast.predictionState, 'PREDICTION_GENERATED');
  assert.equal(forecast.method, PHYSICAL_PREDICTION_METHOD);
  assert.equal(forecast.target.measure, PHYSICAL_PREDICTION_TARGET);
  assert.equal(forecast.predictedValues.nextCompleteCycleDurationMs, 2010);
  assert.ok(engine.historyCycles.every((cycle) => cycle.durationMs === 2010 && cycle.durationMs !== 854124));
  assert.equal(forecast.evidence.evidenceCount, 10);
  assert.equal(forecast.evidence.references.length, 10);
  assert.ok(forecast.evidence.references.every((item) => item.sequenceId && item.exitIdentitySkewMs <= 2));
  assert.equal(forecast.evidence.references.at(-1).matchedOeeCycleIdentity, iso(120_000));
});

test('evaluates MAE/RMSE only from a later matched physical sequence and the sequence persistence baseline', () => {
  const { events, records } = pairedHistory(10);
  let clock = start + 101_000;
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  assert.equal(engine.seedHistory(records), 10);
  const heartbeat = event(10, 854124, 101_000, 100_000);
  const forecast = engine.observe({
    payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: records,
    record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'CURRENT',
  });
  assert.equal(forecast.predictedValues.nextCompleteCycleDurationMs, 1010);
  assert.equal(forecast.evidence.evidenceCount, 10);

  const next = event(11, 854124, 110_000);
  const nextSequence = qualifiedSequence(next, 1250);
  const current = event(11, 854124, 111_000, 110_000);
  clock = start + 112_000;
  const evaluated = engine.observe({
    payload: current.payload, modelBefore: model, modelAfter: model,
    recordsBefore: [...records, next.record], record: nextSequence,
    activityState: 'ACTIVE', communicationState: 'CURRENT',
  });
  assert.equal(evaluated.latestEvaluation.observedMs, 1250);
  assert.equal(evaluated.latestEvaluation.observedSequenceId, nextSequence.payload.criteria.evaluated[0].entryAt + '|' + nextSequence.payload.criteria.evaluated[0].middleAt + '|' + nextSequence.payload.criteria.evaluated[0].exitAt);
  assert.equal(evaluated.latestEvaluation.matchedOeeCycleIdentity, iso(110_000));
  assert.equal(evaluated.latestEvaluation.absoluteErrorMs, 240);
  assert.equal(evaluated.latestEvaluation.persistenceAbsoluteErrorMs, 150);
  assert.equal(evaluated.evaluationMetrics.evaluatedForecastCount, 1);
  assert.equal(evaluated.evaluationMetrics.maeMs, 240);
  assert.equal(evaluated.evaluationMetrics.rmseMs, 240);
  assert.equal(evaluated.evaluationMetrics.persistenceMaeMs, 150);
  assert.equal(evaluated.evaluationMetrics.methodology, PHYSICAL_PREDICTION_METHOD);
});

test('does not evaluate a sequence whose physical exit preceded forecast issuance, even if its Health record arrives later', () => {
  const { events, records } = pairedHistory(10);
  let clock = start + 101_000;
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  engine.seedHistory(records);
  const heartbeat = event(10, 854124, 101_000, 100_000);
  engine.observe({ payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: records, record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'CURRENT' });

  const alreadyFinished = event(11, 854124, 100_500, 100_000);
  const lateHealth = qualifiedSequence(alreadyFinished, 1250);
  clock = start + 102_000;
  const result = engine.observe({
    payload: heartbeat.payload, modelBefore: model, modelAfter: model,
    recordsBefore: [...records, alreadyFinished.record], record: lateHealth,
    activityState: 'ACTIVE', communicationState: 'CURRENT',
  });
  assert.equal(result, null);
  assert.equal(engine.latestEvaluation, null);
  assert.ok(engine.pending);
});

test('reports matched sequence sample count while inactive without forecasting', () => {
  const { records } = pairedHistory(10);
  let clock = start + 130_000;
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  assert.equal(engine.seedHistory(records), 10);
  const inactive = event(10, 854124, 121_000, 100_000, 'INACTIVE');
  const state = engine.observe({ payload: inactive.payload, modelBefore: model, modelAfter: model, recordsBefore: records, record: inactive.record, activityState: 'INACTIVE', communicationState: 'CURRENT' });
  assert.equal(state.predictionState, 'INACTIVE');
  assert.equal(state.evidence.evidenceCount, 10);
  assert.equal(state.target.measure, PHYSICAL_PREDICTION_TARGET);
  assert.deepEqual(state.predictedValues, {});
});

test('deduplicates matched cycles and suppresses forecasts without active current evidence', () => {
  const { events, records } = pairedHistory(10);
  let clock = start + 101_000;
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  engine.seedHistory(records);
  const heartbeat = event(10, 854124, 101_000, 100_000);
  const forecast = engine.observe({ payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: records, record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'CURRENT' });
  assert.equal(forecast.predictionState, 'PREDICTION_GENERATED');
  const repeated = engine.observe({ payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: records, record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'CURRENT' });
  assert.equal(repeated, null);
  const lost = engine.observe({ payload: heartbeat.payload, modelBefore: model, modelAfter: model, recordsBefore: records, record: heartbeat.record, activityState: 'ACTIVE', communicationState: 'LOST' });
  assert.equal(lost.predictionState, 'COMMUNICATION_LOST');
  assert.deepEqual(lost.predictedValues, {});
});

test('initial inactive and recovery states retain the new target contract without forecasting', () => {
  let clock = start + 130_000;
  const { records } = pairedHistory(10);
  const engine = new PhysicalPredictionEngine({ minimumCycleSamples: 5, windowSize: 10, now: () => new Date(clock).toISOString() });
  assert.equal(engine.seedHistory(records), 10);
  const initial = engine.initialState(model, { reasoningState: 'INACTIVE', activityState: 'INACTIVE', communicationState: 'CURRENT', timestamp: new Date(clock - 1000).toISOString() }, 5000);
  assert.equal(initial.predictionState, 'INACTIVE');
  assert.equal(initial.evidence.evidenceCount, 10);
  assert.equal(initial.target.measure, PHYSICAL_PREDICTION_TARGET);
  assert.deepEqual(initial.predictedValues, {});
  assert.equal(engine.initialState(model, { reasoningState: 'INACTIVE', activityState: 'INACTIVE', communicationState: 'CURRENT', timestamp: new Date(clock - 6000).toISOString() }, 5000), null);

  const lost = engine.markCommunicationLost(model);
  assert.equal(lost.target.measure, PHYSICAL_PREDICTION_TARGET);
  assert.equal(lost.contractVersion, 'CPSLAI1_PHYSICAL_PREDICTION_V1');
  const recovered = engine.markCommunicationRecovered(model, { reasoningState: 'INACTIVE', timestamp: iso(129_999) });
  assert.equal(recovered.predictionState, 'INACTIVE');
  assert.equal(recovered.communicationState, 'CURRENT');
  assert.equal(recovered.evidence.evidenceCount, 10);
  assert.deepEqual(recovered.predictedValues, {});
});
