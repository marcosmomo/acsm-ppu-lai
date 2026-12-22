import test from 'node:test';
import assert from 'node:assert/strict';
import { PhysicalReasoningEngine } from '../physicalReasoning.js';
import { PhysicalLearningModel } from '../physicalLearning.js';
import { assertPhysicalReasoningEnvelope } from '../contracts.js';

const stamp = (second) => new Date(Date.parse('2026-12-17T20:00:00.000Z') + second * 1000).toISOString();
const stats = (mean, standardDeviation, count = 20) => ({ count, mean, median: mean, standardDeviation, min: mean - standardDeviation * 2, max: mean + standardDeviation * 2 });
const reference = (version = 'v1-reference') => ({
  modelVersion: version, modelStatus: 'PRELIMINARY',
  learnedProfiles: {
    operationalPerformance: { perWindowMetrics: { oee: stats(.7, .05), availability: stats(.9, .03), performance: stats(.78, .04), quality: stats(1, .01) } },
    productionCycles: { durationMs: stats(5000, 500) },
    qualifiedPhysicalSequences: { healthScores: stats(95, 3) },
  },
});
function oee(second, { value = .7, state = 'ACTIVE', communication = true, duration = 5000 } = {}) {
  return {
    cpsId: 'cpslai1', timestamp: stamp(second), calculationState: 'OPERATIONAL_OEE_PROXY', evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
    oee: { current: value, availability: .9, performance: .78, quality: 1 }, time: { plannedProductionTimeMs: 10000, runTimeMs: 9000 },
    production: { totalCount: second, completedCycles: second, lastCycleTimeMs: duration, lastProductionTimestamp: stamp(second) },
    measurementWindow: { startedAt: stamp(0), basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY', plannedDemandRequired: false, oeeClassification: { state, evidenceReady: true } },
    communication: { dataFresh: communication },
  };
}
function health(second, communication = true) {
  const timestamp = stamp(second);
  return {
    cpsId: 'cpslai1', timestamp, calculatedAt: timestamp,
    healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
    producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER',
    source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE',
    method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
    health: 100, current: 100, score: 100, healthState: 'QUALIFIED_HEALTHY', evaluationState: 'ACTIVE',
    communication: { dataFresh: communication },
    evidence: { lastEvaluationId: `health-${second}` },
  };
}

test('reports compatible and deviating observations against the prior model version', () => {
  const engine = new PhysicalReasoningEngine({ minimumReferenceSamples: 5, zScoreThreshold: 2, now: () => stamp(100) });
  const normal = engine.evaluate('cpslai1/oee', oee(1), reference('v1-before'));
  assert.equal(normal.reasoningState, 'NORMAL');
  assert.equal(normal.modelVersion, 'v1-before');
  assert.equal(normal.evidence.referencePrecedesObservation, true);
  assertPhysicalReasoningEnvelope(normal);
  const deviation = engine.evaluate('cpslai1/oee', oee(2, { value: .5 }), reference('v1-before'));
  assert.equal(deviation.reasoningState, 'DEVIATION_DETECTED');
  assert.ok(deviation.deviations.some((item) => item.indicator === 'oee'));
  assert.equal('diagnosis' in deviation, false);
  assert.equal('recommendation' in deviation, false);
  assert.equal('prediction' in deviation, false);
});

test('treats inactivity, insufficient reference and communication loss as distinct non-productive states', () => {
  const inactiveEngine = new PhysicalReasoningEngine({ now: () => stamp(3) });
  const inactive = inactiveEngine.evaluate('cpslai1/oee', oee(3, { state: 'INACTIVE' }), reference());
  assert.equal(inactive.reasoningState, 'INACTIVE');
  assert.equal(inactive.communicationState, 'CURRENT');
  assert.equal(inactive.deviations.length, 0);
  const insufficient = new PhysicalReasoningEngine({ minimumReferenceSamples: 50, now: () => stamp(100) }).evaluate('cpslai1/oee', oee(4), reference());
  assert.equal(insufficient.reasoningState, 'INSUFFICIENT_EVIDENCE');
  const lost = new PhysicalReasoningEngine({ now: () => stamp(100) }).evaluate('cpslai1/oee', oee(5, { communication: false }), reference());
  assert.equal(lost.reasoningState, 'COMMUNICATION_LOST');
  assert.equal(lost.communicationState, 'LOST');
  assert.equal(lost.deviations.length, 0);
});

test('deduplicates heartbeats, detects freshness loss once and recovers on new evidence', () => {
  let now = stamp(1);
  const engine = new PhysicalReasoningEngine({ communicationTimeoutMs: 5000, now: () => now });
  const payload = oee(1);
  const initial = engine.evaluate('cpslai1/oee', payload, reference());
  assert.equal(initial.reasoningState, 'NORMAL');
  now = stamp(4);
  assert.equal(engine.evaluate('cpslai1/oee', { ...payload, timestamp: stamp(4) }, reference()), null);
  assert.equal(engine.lastResult.reasoningId, initial.reasoningId);
  assert.equal(engine.lastResult.evaluatedAt, initial.evaluatedAt);
  assert.equal(engine.lastResult.modelVersion, initial.modelVersion);
  now = stamp(8);
  assert.equal(engine.evaluateFreshness(reference()), null);
  now = stamp(10);
  assert.equal(engine.evaluateFreshness(reference()).reasoningState, 'COMMUNICATION_LOST');
  assert.equal(engine.evaluateFreshness(reference()), null);
  now = stamp(11);
  const recovered = engine.evaluate('cpslai1/oee', oee(6), reference());
  assert.equal(recovered.reasoningState, 'NORMAL');
  assert.equal(recovered.communicationState, 'CURRENT');
});

test('uses only recent explicit communication evidence when a production OEE omits communication', () => {
  let now = stamp(1);
  const engine = new PhysicalReasoningEngine({ communicationTimeoutMs: 5000, now: () => now });
  assert.equal(engine.evaluate('cpslai1/oee', (() => { const value = oee(1); delete value.communication; return value; })(), reference()).communicationState, 'UNKNOWN');

  const currentEngine = new PhysicalReasoningEngine({ communicationTimeoutMs: 5000, now: () => now });
  currentEngine.evaluate('cpslai1/health', health(1), reference());
  now = stamp(2);
  const production = oee(2);
  delete production.communication;
  assert.equal(currentEngine.evaluate('cpslai1/oee', production, reference()).communicationState, 'CURRENT');

  now = stamp(7);
  const laterProduction = oee(7);
  delete laterProduction.communication;
  assert.equal(currentEngine.evaluate('cpslai1/oee', laterProduction, reference()).communicationState, 'UNKNOWN');
});

test('renews communication from current status heartbeats independently of qualified productive evaluations', () => {
  let now = stamp(0);
  const engine = new PhysicalReasoningEngine({ communicationTimeoutMs: 5000, now: () => now });
  const status = (second) => ({
    cpsId: 'cpslai1', timestamp: stamp(second), communication: { dataFresh: true, dataAgeMs: 850 },
    physicalActivity: { state: 'INACTIVE_WINDOW_EXCEEDED' },
  });
  assert.equal(engine.observeCommunication('cpslai1/status', status(0), reference()), null);
  now = stamp(6);
  const lost = engine.evaluateFreshness(reference());
  assert.equal(lost.reasoningState, 'COMMUNICATION_LOST');
  now = stamp(7);
  const recovered = engine.observeCommunication('cpslai1/status', status(7), reference());
  assert.equal(recovered.reasoningState, 'INACTIVE');
  assert.equal(recovered.communicationState, 'CURRENT');
  assert.equal(recovered.evaluatedIndicators, undefined);
  const identity = recovered.reasoningId;
  now = stamp(8);
  assert.equal(engine.observeCommunication('cpslai1/status', status(8), reference()), null);
  assert.equal(engine.lastResult.reasoningId, identity);
  assert.equal(engine.lastResult.reasoningState, 'INACTIVE');
  now = stamp(14);
  assert.equal(engine.evaluateFreshness(reference()).reasoningState, 'COMMUNICATION_LOST');
});

test('learning remains independent and changes only after reasoning used its prior snapshot', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0), now: () => stamp(100) });
  model.ingest('cpslai1/oee', oee(1));
  const prior = structuredClone(model.envelope());
  const engine = new PhysicalReasoningEngine({ now: () => stamp(100) });
  const reasoning = engine.evaluate('cpslai1/oee', oee(2, { value: .8 }), prior);
  const learned = model.ingest('cpslai1/oee', oee(2, { value: .8 }));
  assert.equal(reasoning.modelVersion, prior.modelVersion);
  assert.notEqual(learned.envelope.modelVersion, prior.modelVersion);
  assert.equal('reasoning' in learned.envelope, false);
});
