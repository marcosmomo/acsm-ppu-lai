import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPhysicalLearningEnvelope } from '../contracts.js';
import { PhysicalLearningModel, normalizePhysicalLearningRecord } from '../physicalLearning.js';
import { loadPhysicalLearningHistory, startPhysicalLearningService } from '../index.js';
import { readPhysicalLearningCheckpoint, writePhysicalLearningCheckpoint } from '../checkpointStore.js';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const stamp = (second) => new Date(Date.parse('2026-12-17T20:00:00.000Z') + second * 1000).toISOString();
function oee(second, { window = stamp(0), run = second * 1000, completed = 0, duration = null, lastProduction = null, value = 0.23, state = 'ACTIVE' } = {}) {
  return {
    cpsId: 'cpslai1', timestamp: stamp(second), calculationState: 'OPERATIONAL_OEE_PROXY',
    evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
    oee: { current: value, availability: 1, performance: value, quality: 1 },
    time: { plannedProductionTimeMs: run, runTimeMs: run },
    production: { totalCount: completed, completedCycles: completed, incompleteCycles: 0, lastCycleTimeMs: duration, averageCycleTimeMs: 5555, lastProductionTimestamp: lastProduction, firstProductionTimestamp: stamp(0) },
    measurementWindow: { startedAt: window, basis: 'DETECTED_PHYSICAL_PRODUCTION_ACTIVITY', plannedDemandRequired: false, oeeClassification: { state, evidenceReady: true } },
  };
}
function health(second, evaluationId, { entry = 10, cycleTimeMs = 4000 } = {}) {
  return {
    cpsId: 'cpslai1', timestamp: stamp(second), calculatedAt: stamp(second), health: 100, current: 100, score: 100,
    healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH', source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE',
    producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER', method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
    healthState: 'QUALIFIED_HEALTHY', evaluationState: 'EVALUATED', evidence: { lastEvaluationId: evaluationId },
    criteria: { coverage: { ratio: 1 }, evaluated: [{
      id: 'QUALIFIED_PRODUCTIVE_SEQUENCE', state: 'CONFORMING',
      entryAt: stamp(entry), middleAt: stamp(entry + 1), exitAt: stamp(entry + 4), cycleTimeMs,
      temporalChecks: { timestampsValid: true, positiveDuration: true, ordered: true },
    }] },
  };
}
const wrapped = (recordType, topic, payload, second) => ({
  cpsId: 'cpslai1', recordType, topic, sourceTimestamp: stamp(second), payload,
  recordId: `${recordType}-${second}-${payload.evidence?.lastEvaluationId || payload.timestamp}`,
  provenance: { sourceTopic: topic, source: 'cpslai1-mqtt' },
});

test('accepts qualified physical OEE/Health and rejects synthetic or incompatible records', () => {
  const valid = wrapped('oee', 'cpslai1/oee', oee(1), 1);
  assert.ok(normalizePhysicalLearningRecord(valid));
  assert.equal(normalizePhysicalLearningRecord({ ...valid, provenance: { source: 'synthetic-demo' } }), null);
  assert.equal(normalizePhysicalLearningRecord(wrapped('oee', 'cpslai1/oee', { ...oee(2), evidenceStatus: 'OTHER' }, 2)), null);
  assert.ok(normalizePhysicalLearningRecord(wrapped('health', 'cpslai1/health', health(3, 'ev-1'), 3)));
  assert.equal(normalizePhysicalLearningRecord(wrapped('health', 'cpslai1/health', { ...health(4, 'ev-2'), method: 'LEGACY' }, 4)), null);
});

test('builds window-level Welford profiles and individually observed cycle durations', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  const inputs = [
    ['cpslai1/oee', oee(1, { run: 1000, value: 0.2 })],
    ['cpslai1/oee', oee(2, { run: 2000, value: 0.24 })],
    ['cpslai1/oee', oee(3, { run: 3000, completed: 1, duration: 7000, lastProduction: stamp(3), value: 0.25 })],
    ['cpslai1/oee', oee(4, { run: 4000, completed: 3, duration: 8000, lastProduction: stamp(4), value: 0.3 })],
    ['cpslai1/oee', oee(5, { window: stamp(4), run: 1000, completed: 0, value: 0.4 })],
    ['cpslai1/health', health(6, 'health-eval-1')],
  ];
  for (const [topic, payload] of inputs) model.ingest(topic, payload);
  const result = model.envelope();
  const performance = result.learnedProfiles.operationalPerformance;
  assert.equal(performance.independentWindowCount, 2);
  assert.equal(performance.perWindowMetrics.oee.count, 2);
  assert.equal(performance.perWindowMetrics.oee.mean, 0.35);
  assert.equal(result.observedCycleCount, 1);
  assert.equal(result.learnedProfiles.productionCycles.durationMs.mean, 7000);
  assert.equal(result.qualifiedSequenceCount, 1);
  assert.equal(result.learnedProfiles.qualifiedPhysicalSequences.durationMs.mean, 4000);
  assert.equal(result.modelStatus, 'PRELIMINARY');
  assertPhysicalLearningEnvelope(result);
  for (const forbidden of ['reasoning', 'prediction', 'recommendation', 'anomalyScore', 'driftScore']) assert.equal(forbidden in result, false);
});

test('does not version a heartbeat or count an inactive hold as a new evaluation', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  model.ingest('cpslai1/oee', oee(1, { state: 'INACTIVE', run: 0 }));
  const before = model.envelope();
  const duplicate = model.ingest('cpslai1/oee', oee(2, { state: 'INACTIVE', run: 0 }));
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.envelope.modelVersion, before.modelVersion);
  assert.equal(duplicate.envelope.uniqueEvaluationCount, 0);
  model.ingest('cpslai1/oee', oee(3));
  const active = model.envelope();
  model.ingest('cpslai1/oee', oee(4, { run: 1000 }));
  assert.equal(model.envelope().productiveWindowCount, 1);
  assert.notEqual(model.envelope().modelVersion, active.modelVersion);
});

test('checkpoint round-trip preserves learned version, creation time and deduplication state', () => {
  let now = stamp(100);
  const original = new PhysicalLearningModel({ createdAt: stamp(0), now: () => now });
  const first = oee(1, { run: 1000 });
  original.ingest('cpslai1/oee', first);
  const before = original.envelope();
  const state = original.toCheckpointState();

  now = stamp(200);
  const restored = new PhysicalLearningModel({ maxRecords: 50000, now: () => now });
  const result = restored.restoreCheckpointState(state);
  assert.equal(result.versionPreserved, true);
  assert.equal(result.envelope.modelVersion, before.modelVersion);
  assert.equal(result.envelope.createdAt, before.createdAt);
  assert.equal(result.envelope.updatedAt, before.updatedAt);
  assert.equal(result.envelope.timestamp, before.updatedAt);
  assert.equal(result.envelope.lastEvidenceAt, before.lastEvidenceAt);

  const partialNoop = restored.reconcile([], { complete: false, partial: true, partialReasons: [{ reason: 'PAGE_LIMIT_REACHED' }] });
  assert.equal(partialNoop.acceptedCount, 0);
  assert.equal(partialNoop.envelope.modelVersion, before.modelVersion);
  assert.equal(partialNoop.envelope.updatedAt, before.updatedAt);

  const duplicate = restored.ingest('cpslai1/oee', first);
  assert.equal(duplicate.accepted, false);
  assert.equal(duplicate.envelope.modelVersion, before.modelVersion);
  assert.equal(duplicate.envelope.updatedAt, before.updatedAt);
  assert.equal(duplicate.envelope.updateState, 'IDLE');

  now = stamp(201);
  const added = restored.ingest('cpslai1/oee', oee(2, { run: 2000 }));
  assert.equal(added.accepted, true);
  assert.equal(added.changed, true);
  assert.notEqual(added.envelope.modelVersion, before.modelVersion);
  assert.equal(added.envelope.updatedAt, stamp(201));
  assert.equal(added.envelope.updateState, 'LEARNING');
});

test('writes checkpoints atomically and rejects checksum corruption without replacing evidence', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'cpslai1-learning-checkpoint-'));
  const filePath = path.join(directory, 'checkpoint.json');
  try {
    const model = new PhysicalLearningModel({ createdAt: stamp(0) });
    model.ingest('cpslai1/oee', oee(1, { run: 1000 }));
    const saved = await writePhysicalLearningCheckpoint(filePath, model.toCheckpointState(), { now: () => stamp(2) });
    assert.equal((await readPhysicalLearningCheckpoint(filePath)).status, 'valid');
    assert.equal(saved.modelState.records.length, 1);
    assert.ok(saved.modelState.publishedModel.learnedProfiles);
    const contents = await readFile(filePath, 'utf8');
    await import('node:fs/promises').then(({ writeFile }) => writeFile(filePath, contents.replace('cpslai1', 'cpslai2'), 'utf8'));
    const invalid = await readPhysicalLearningCheckpoint(filePath);
    assert.equal(invalid.status, 'invalid');
    assert.equal(invalid.checkpoint, null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('partial history recovery preserves a valid checkpoint and later MQTT evidence updates it', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'cpslai1-learning-service-'));
  const filePath = path.join(directory, 'checkpoint.json');
  let now = stamp(100);
  const source = new PhysicalLearningModel({ createdAt: stamp(0), now: () => now });
  source.ingest('cpslai1/oee', oee(1, { run: 1000 }));
  const baseline = source.envelope();
  await writePhysicalLearningCheckpoint(filePath, source.toCheckpointState(), { now: () => now });

  class MockMqttClient extends EventEmitter {
    messages = [];
    subscribe(_topics, _options, callback) { callback(null, []); }
    publish(topic, payload, options, callback) {
      this.messages.push({ topic, payload: JSON.parse(payload), options });
      callback?.(null);
    }
    end(_force, _options, callback) { callback?.(); }
  }
  const mqttClient = new MockMqttClient();
  const logger = { info() {}, warn() {}, error(message) { throw new Error(message); } };
  const config = {
    clientId: 'physical-learning-test', physicalMqttUrl: 'mqtt://127.0.0.1:1883', mqttUsername: undefined, mqttPassword: undefined,
    checkpointPath: filePath, checkpointOverlapMs: 300000, historyHours: 3, historyMaxPages: 1,
    historyPageSize: 1, maxPhysicalLearningRecords: 50000, maxBootstrapBuffer: 100,
    physicalLearningHeartbeatMs: 300000, queryApiUrl: 'http://127.0.0.1:3101/api/v1/operational', queryApiToken: 'test-only',
  };
  let fetchStarted;
  const fetchReady = new Promise((resolve) => { fetchStarted = resolve; });
  let releaseFetch;
  const fetchGate = new Promise((resolve) => { releaseFetch = resolve; });
  let fetchCallCount = 0;
  let stop = await startPhysicalLearningService(config, {
    mqttConnect: () => mqttClient,
    now: () => now,
    logger,
    fetch: async (url) => {
      const recordType = new URL(url).searchParams.get('recordType');
      fetchCallCount += 1;
      if (fetchCallCount === 1) {
        fetchStarted();
        await fetchGate;
      }
      return {
        ok: true,
        json: async () => ({
          data: recordType === 'oee' ? [wrapped('oee', 'cpslai1/oee', oee(1, { run: 1000 }), 1)] : [],
          page: { nextCursor: recordType === 'telemetry' ? 'more' : null },
        }),
      };
    },
  });
  t.after(async () => {
    if (stop) await stop();
    await rm(directory, { recursive: true, force: true });
  });
  mqttClient.emit('connect');
  await fetchReady;
  now = stamp(200);
  mqttClient.emit('message', 'cpslai1/oee', Buffer.from(JSON.stringify(oee(2, { run: 2000 }))));
  releaseFetch();

  const waitUntil = async (predicate) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out waiting for Physical Learning bootstrap.');
  };
  await waitUntil(() => mqttClient.messages.some((item) => item.payload.updateState === 'IDLE' && item.payload.uniqueEvaluationCount === 2));
  const finalMessage = mqttClient.messages.at(-1).payload;
  assert.equal(finalMessage.updateState, 'IDLE');
  assert.equal(finalMessage.reconstruction.complete, false);
  assert.equal(finalMessage.reconstruction.catchUp.complete, false);
  assert.equal(finalMessage.uniqueEvaluationCount, 2);
  assert.notEqual(finalMessage.modelVersion, baseline.modelVersion);
  const checkpoint = await readPhysicalLearningCheckpoint(filePath);
  assert.equal(checkpoint.status, 'valid');
  assert.equal(checkpoint.checkpoint.modelState.publishedModel.modelVersion, finalMessage.modelVersion);
  assert.equal(checkpoint.checkpoint.modelState.records.length, 2);
  await stop();
  stop = null;
  assert.equal(mqttClient.messages.at(-1).payload.updateState, 'OFFLINE');
});

test('globally deduplicates a repeated stable OEE evidence identity after intervening records', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  const first = oee(1, { run: 1000, value: 0.2 });
  model.ingest('cpslai1/oee', first);
  model.ingest('cpslai1/oee', oee(2, { run: 2000, value: 0.21 }));
  const repeated = model.ingest('cpslai1/oee', { ...first, timestamp: stamp(3) });
  assert.equal(repeated.changed, false);
  assert.equal(repeated.envelope.learnedProfiles.operationalPerformance.uniqueEvaluationCount, 2);
});

test('deduplicates Health evaluation and physical sequence identities separately', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  const first = health(5, 'same-evaluation');
  model.ingest('cpslai1/health', first);
  const repeated = model.ingest('cpslai1/health', { ...first, timestamp: stamp(6), calculatedAt: stamp(6) });
  assert.equal(repeated.envelope.uniqueEvaluationCount, 1);
  assert.equal(repeated.envelope.qualifiedSequenceCount, 1);
  assert.equal(repeated.envelope.learnedProfiles.qualifiedPhysicalSequences.healthScores.count, 1);
});

test('resets OEE cycle baseline on window changes and never invents duration for counter jumps', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  model.reconstruct([
    wrapped('oee', 'cpslai1/oee', oee(1, { window: stamp(0), completed: 4, run: 1000 }), 1),
    wrapped('oee', 'cpslai1/oee', oee(2, { window: stamp(0), completed: 6, duration: 9000, lastProduction: stamp(2), run: 2000 }), 2),
    wrapped('oee', 'cpslai1/oee', oee(3, { window: stamp(2), completed: 0, run: 1000 }), 3),
    wrapped('oee', 'cpslai1/oee', oee(4, { window: stamp(2), completed: 1, duration: 6000, lastProduction: stamp(4), run: 2000 }), 4),
  ], { complete: true });
  const result = model.envelope();
  assert.equal(result.observedCycleCount, 1);
  assert.equal(result.learnedProfiles.productionCycles.durationMs.mean, 6000);
  assert.equal(result.learnedProfiles.operationalContext.counterJumpDurationsSkipped, 2);
  assert.equal(result.learnedProfiles.operationalContext.windowChanges, 1);
});

test('keeps communication loss and inactivation as context, not mechanical-health samples', () => {
  const model = new PhysicalLearningModel({ createdAt: stamp(0) });
  model.ingest('cpslai1/oee', oee(1, { state: 'INACTIVE', run: 0 }));
  model.ingest('cpslai1/health', {
    ...health(2, 'unavailable-evaluation'), health: null, current: null, score: null,
    healthState: 'COMMUNICATION_LOST', evaluationState: 'INSUFFICIENT_EVIDENCE',
    communication: { available: false }, criteria: { coverage: { ratio: 0 }, evaluated: [] },
  });
  const result = model.envelope();
  assert.equal(result.learnedProfiles.qualifiedPhysicalSequences.healthScores.count, 0);
  assert.equal(result.learnedProfiles.operationalContext.latestCommunicationAvailability, 'UNAVAILABLE');
  assert.equal(result.learnedProfiles.operationalContext.inactiveTransitions, 1);
  assert.equal(result.modelStatus, 'INSUFFICIENT_EVIDENCE');
});

test('reconstructs deterministically and reconciles duplicate MQTT evidence', () => {
  const records = [
    wrapped('oee', 'cpslai1/oee', oee(1, { run: 1000 }), 1),
    wrapped('oee', 'cpslai1/oee', oee(2, { run: 2000, completed: 1, duration: 5000, lastProduction: stamp(2) }), 2),
    wrapped('health', 'cpslai1/health', health(3, 'eval-1'), 3),
  ];
  const one = new PhysicalLearningModel({ createdAt: stamp(0) });
  const expected = one.reconstruct(records, { requestedFrom: stamp(0), requestedTo: stamp(5), complete: true });
  const two = new PhysicalLearningModel({ createdAt: stamp(0) });
  two.reconstruct(records, { requestedFrom: stamp(0), requestedTo: stamp(10), complete: true });
  const sameOee = two.ingest('cpslai1/oee', oee(2, { run: 2000, completed: 1, duration: 5000, lastProduction: stamp(2) }));
  assert.equal(sameOee.envelope.uniqueEvaluationCount, expected.uniqueEvaluationCount);
  assert.equal(two.envelope().modelVersion, expected.modelVersion);
});

test('loads bounded Query API pages and marks capped reconstruction partial', async () => {
  let page = 0;
  const config = { queryApiUrl: 'http://127.0.0.1:3101/api/v1/operational', queryApiToken: 't', historyHours: 1, historyMaxPages: 1, historyPageSize: 1, maxPhysicalLearningRecords: 100 };
  const loaded = await loadPhysicalLearningHistory(config, {
    now: () => new Date(stamp(3600)),
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer t');
      assert.equal(new URL(url).searchParams.get('limit'), '1');
      page += 1;
      return { ok: true, json: async () => ({ data: [], page: { nextCursor: page === 1 ? 'cursor' : null } }) };
    },
  });
  assert.equal(loaded.records.length, 0);
  assert.equal(loaded.reconstruction.complete, false);
  assert.equal(loaded.reconstruction.pages.telemetry.hasMore, true);
});
