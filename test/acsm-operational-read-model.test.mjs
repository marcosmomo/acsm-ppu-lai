import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import {
  ACSM_OPERATIONAL_READ_TOPICS,
  AcsmOperationalReadModel,
  JsonReadModelStore,
} from '../lib/acsm/operationalReadModel.mjs';
import { calculateSystemAnalytics } from '../lib/acsm/systemAnalyticsCore.mjs';

const directories = [];
afterEach(() => directories.splice(0).forEach((directory) => fs.rmSync(directory, { recursive: true, force: true })));
const activeAcsm = {
  id: 'acsm1', code: 'ACSM-PPU-LAI',
  managedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'],
  allowedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'],
};
const model = (options = {}) => new AcsmOperationalReadModel({ activeAcsm, now: () => 1_000, ...options });
const cognitive = (cpsId, timestamp) => ({
  schemaVersion: '1.1', cpsId, timestamp, outputTopic: `acsm/${cpsId}/learning`,
  learning: { state: 'monitoring' }, reasoning: { dominantLoss: 'performance' },
  prediction: { expectedOee: 0.7 }, recommendation: { recommendedAction: 'observe' },
  sourceMetadata: { source: `${cpsId}-cognitive`, classification: 'SYNTHETIC' },
});

test('reuses existing MQTT contracts and produces inputs equivalent to the analytics core', async () => {
  assert.deepEqual(ACSM_OPERATIONAL_READ_TOPICS, {
    cognitive: 'acsm/+/learning', oee: '+/oee', status: '+/status', lifecycle: 'acsm/cpslai1/lifecycle',
  });
  const readModel = model();
  await readModel.registerCps({ cpsId: 'cpslai1', timestamp: 100, sourceMetadata: { source: 'registry' } });
  await readModel.ingestLifecycle('acsm/cpslai1/lifecycle', {
    cpsId: 'cpslai1', timestamp: 105, lifecyclePhase: 'play', source: 'ACSM',
  });
  await readModel.ingestStatus('cpslai1/status', {
    cpsId: 'cpslai1', timestamp: 110, operationMode: 'automatic', operationalState: 'running',
    operationalStateEvidence: {
      evidenceSource: 'PHYSICALLY_VALIDATED_SENSORS',
      reason: 'RECENT_PHYSICAL_ACTIVITY_ON_VALIDATED_SENSOR',
    },
  });
  await readModel.ingestOee('cpslai1/oee', {
    cpsId: 'cpslai1', timestamp: 120, oee: 0.8, availability: 0.9, performance: 0.8, quality: 0.95,
    sourceMetadata: { source: 'cpslai1-oee' },
  });
  await readModel.ingestCognitive('acsm/cpslai1/learning', cognitive('cpslai1', 130));
  const inputs = readModel.inputs();
  assert.equal(inputs.registry.cpslai1.operationalState, 'running');
  assert.equal(inputs.playStates.cpslai1, 'play');
  assert.equal(inputs.oeeState.cpslai1.oee, 0.8);
  assert.equal(inputs.knowledgeStore.cps.cpslai1.history.at(-1).reasoning.dominantLoss, 'performance');
  assert.deepEqual(inputs.knowledgeStore.cps.cpslai1.history.at(-1).provenance, cognitive('cpslai1', 130).sourceMetadata);
  assert.equal(inputs.activeAcsm.id, 'acsm1');
  const calculation = calculateSystemAnalytics(inputs);
  assert.equal(calculation.analytics.cpsCount, 1);
  assert.equal(calculation.analytics.globalOEE.oee, 0.8);
});

test('isolates CPS and rejects unmanaged, mismatched and temporally stale snapshots', async () => {
  const readModel = model();
  assert.equal((await readModel.ingestOee('cpslai4/oee', { cpsId: 'cpslai4', timestamp: 100 })).accepted, false);
  await readModel.ingestOee('cpslai1/oee', { cpsId: 'cpslai1', timestamp: 200, oee: 0.8 });
  assert.equal((await readModel.ingestOee('cpslai1/oee', { cpsId: 'cpslai1', timestamp: 199, oee: 0.1 })).reason, 'stale_oee');
  await readModel.ingestCognitive('acsm/cpslai2/learning', cognitive('cpslai2', 300));
  assert.equal((await readModel.ingestCognitive('acsm/cpslai2/learning', cognitive('cpslai2', 299))).reason, 'stale_cognitive');
  assert.equal(readModel.inputs().oeeState.cpslai1.oee, 0.8);
  assert.equal(readModel.inputs().knowledgeStore.cps.cpslai2.history.length, 1);
});

test('a delayed status cannot overwrite a confirmed PPU transition', async () => {
  const readModel = model();
  await readModel.ingestStatus('cpslai1/status', {
    cpsId: 'cpslai1', timestamp: 100, operationalState: 'running', lifecyclePhase: 'play',
  });
  await readModel.applyPpuTransition({
    cpsId: 'cpslai1', timestamp: 200, operation: 'MAINTENANCE', result: 'COMPLETED', newState: 'maintenance',
    lifecyclePhase: 'play', transitionId: 'transition-1',
  });
  const delayed = await readModel.ingestStatus('cpslai1/status', {
    cpsId: 'cpslai1', timestamp: 150, operationalState: 'running', lifecyclePhase: 'play',
  });
  assert.equal(delayed.reason, 'stale_status');
  assert.equal(readModel.inputs().registry.cpslai1.ppuOperationalState, 'maintenance');
  assert.equal(readModel.inputs().registry.cpslai1.operationalState, 'unknown');
  const current = await readModel.ingestStatus('cpslai1/status', {
    cpsId: 'cpslai1', timestamp: 250, operationalState: 'running', lifecyclePhase: 'play',
  });
  assert.equal(current.accepted, true);
  assert.equal(readModel.inputs().registry.cpslai1.operationalState, 'unknown');
  assert.equal(readModel.inputs().registry.cpslai1.ppuOperationalState, 'maintenance');
  assert.equal(readModel.inputs().playStates.cpslai1, 'maintenance');
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai1.reason, 'confirmed_phase_not_play');
});

test('clean startup never infers Play from running or lifecycleState and reports why the CPS is ineligible', async () => {
  const readModel = model();
  await readModel.recover(); // no local read-model file
  await readModel.registerCps({ cpsId: 'cpslai2', timestamp: 10, lifecyclePhase: 'play' });
  await readModel.ingestStatus('cpslai2/status', {
    cpsId: 'cpslai2', timestamp: 20, operationalState: 'running', lifecycleState: 'plugged',
  });
  assert.equal(readModel.inputs().registry.cpslai2.operationalState, 'unknown');
  assert.equal(readModel.inputs().registry.cpslai2.lifecycleState, 'plugged');
  assert.equal(readModel.inputs().playStates.cpslai2, null);
  assert.deepEqual(readModel.inputs().lifecycleEligibility.cpslai2, {
    eligible: false, reason: 'no_confirmed_lifecycle_evidence',
  });
});

test('only the existing CPS-LAI-01 ACSM lifecycle topic confirms phase, rejects stale transitions and does not invent CPS-LAI-02/03 topics', async () => {
  const readModel = model();
  assert.equal((await readModel.ingestLifecycle('acsm/cpslai2/lifecycle', {
    cpsId: 'cpslai2', timestamp: 10, lifecyclePhase: 'play', source: 'ACSM',
  })).reason, 'invalid_lifecycle_contract');
  assert.equal((await readModel.ingestLifecycle('acsm/cpslai1/lifecycle', {
    cpsId: 'cpslai1', timestamp: 11, lifecyclePhase: 'maintenance', source: 'ACSM',
  })).reason, 'unconfirmed_lifecycle_phase');
  assert.equal((await readModel.ingestLifecycle('acsm/cpslai1/lifecycle', {
    cpsId: 'cpslai1', timestamp: 100, lifecyclePhase: 'play', source: 'ACSM',
  })).accepted, true);
  assert.equal((await readModel.ingestLifecycle('acsm/cpslai1/lifecycle', {
    cpsId: 'cpslai1', timestamp: 90, lifecyclePhase: 'unplug', source: 'ACSM',
  })).reason, 'stale_lifecycle_transition');
  assert.equal(readModel.inputs().playStates.cpslai1, 'play');
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai1.eligible, true);
});

test('only completed PPU operations confirm a phase; running and acknowledgements alone cannot enable Play', async () => {
  const readModel = model();
  await readModel.applyPpuTransition({
    cpsId: 'cpslai3', eventId: 'ack-play', timestamp: 10, operation: 'PLAY', result: 'ACKNOWLEDGED',
    newState: 'running',
  });
  assert.equal(readModel.inputs().playStates.cpslai3, null);
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai3.eligible, false);
  await readModel.applyPpuTransition({
    cpsId: 'cpslai3', eventId: 'done-play', timestamp: 20, operation: 'PLAY', result: 'COMPLETED',
    newState: 'running',
  });
  assert.equal(readModel.inputs().registry.cpslai3.operationalState, undefined);
  assert.equal(readModel.inputs().registry.cpslai3.ppuOperationalState, 'running');
  assert.equal(readModel.inputs().playStates.cpslai3, 'play');
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai3.eligible, true);
  await readModel.applyPpuTransition({
    cpsId: 'cpslai3', eventId: 'done-stop', timestamp: 30, operation: 'STOP', result: 'COMPLETED',
    newState: 'stopped',
  });
  assert.equal(readModel.inputs().playStates.cpslai3, 'stop');
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai3.reason, 'confirmed_phase_not_play');
});

test('startup can reconstruct the latest confirmed phase from the persisted ACSM PPU outbox', async () => {
  const readModel = model();
  const replay = await readModel.recoverPpuTransitions([
    { payload: { cpsId: 'cpslai1', eventId: 'newer', occurredAt: 200, operation: 'PLAY', result: 'COMPLETED', newState: 'running' } },
    { payload: { cpsId: 'cpslai1', eventId: 'older', occurredAt: 100, operation: 'STOP', result: 'COMPLETED', newState: 'stopped' } },
    { payload: { cpsId: 'cpslai2', eventId: 'ack', occurredAt: 300, operation: 'PLAY', result: 'ACKNOWLEDGED', newState: 'running' } },
  ]);
  assert.equal(replay.filter((item) => item.accepted).length, 2);
  assert.equal(readModel.inputs().playStates.cpslai1, 'play');
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai1.eligible, true);
  assert.equal(readModel.inputs().playStates.cpslai2, null);
  assert.equal(readModel.inputs().lifecycleEligibility.cpslai2.reason, 'no_confirmed_lifecycle_evidence');
});

test('replay leaves Play after Stop, Maintenance or Unplug; Return restores Play and Replug returns to Plug', async () => {
  const sequences = [
    { finalOperation: 'STOP', expected: 'stop', eligible: false },
    { finalOperation: 'MAINTENANCE', expected: 'maintenance', eligible: false },
    { finalOperation: 'UNPLUG', expected: 'unplug', eligible: false },
    { finalOperation: 'RETURN', expected: 'play', eligible: true },
    { finalOperation: 'PLUG', expected: 'plug', eligible: false },
  ];
  for (const [index, item] of sequences.entries()) {
    const readModel = model();
    await readModel.recoverPpuTransitions([
      { createdAt: new Date(100).toISOString(), payload: { cpsId: 'cpslai1', eventId: `play-${index}`, occurredAt: 100, operation: 'PLAY', result: 'COMPLETED', correlationId: `cycle-${index}` } },
      { createdAt: new Date(200).toISOString(), payload: { cpsId: 'cpslai1', eventId: `next-${index}`, occurredAt: 200, operation: item.finalOperation, result: 'COMPLETED', correlationId: `cycle-${index}` } },
    ]);
    assert.equal(readModel.inputs().playStates.cpslai1, item.expected);
    assert.equal(readModel.inputs().lifecycleEligibility.cpslai1.eligible, item.eligible);
  }
});

test('replay isolates CPS and cycles, ignores non-completed outcomes, and uses outbox order to break equal event-time ties', async () => {
  const readModel = model();
  await readModel.recoverPpuTransitions([
    { createdAt: '2026-10-26T00:00:00.002Z', payload: { cpsId: 'cpslai1', eventId: 'replug', occurredAt: 100, operation: 'PLUG', result: 'COMPLETED', correlationId: 'cycle-B' } },
    { createdAt: '2026-10-26T00:00:00.000Z', payload: { cpsId: 'cpslai1', eventId: 'old-cycle-play', occurredAt: 100, operation: 'PLAY', result: 'COMPLETED', correlationId: 'cycle-A' } },
    { createdAt: '2026-10-26T00:00:00.003Z', payload: { cpsId: 'cpslai1', eventId: 'request', occurredAt: 300, operation: 'PLAY', result: 'REQUESTED', correlationId: 'cycle-B' } },
    { createdAt: '2026-10-26T00:00:00.004Z', payload: { cpsId: 'cpslai1', eventId: 'ack', occurredAt: 400, operation: 'PLAY', result: 'ACKNOWLEDGED', correlationId: 'cycle-B' } },
    { createdAt: '2026-10-26T00:00:00.005Z', payload: { cpsId: 'cpslai1', eventId: 'failed', occurredAt: 500, operation: 'PLAY', result: 'FAILED', correlationId: 'cycle-B' } },
    { createdAt: '2026-10-26T00:00:00.006Z', payload: { cpsId: 'cpslai2', eventId: 'other-cps-play', occurredAt: 600, operation: 'PLAY', result: 'COMPLETED', correlationId: 'cycle-C' } },
  ]);
  const inputs = readModel.inputs();
  assert.equal(inputs.playStates.cpslai1, 'plug');
  assert.equal(inputs.lifecycleEligibility.cpslai1.eligible, false);
  assert.equal(inputs.registry.cpslai1.lifecycleEvidence.provenance.correlationId, 'cycle-B');
  assert.equal(inputs.playStates.cpslai2, 'play');
  assert.equal(inputs.lifecycleEligibility.cpslai2.eligible, true);
});

test('persists and recovers registry, CPS snapshots and systemic history after restart', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-read-model-'));
  directories.push(directory);
  const persistence = new JsonReadModelStore(path.join(directory, 'read-model.json'));
  const first = model({ persistence });
  await first.registerCps({ cpsId: 'cpslai3', timestamp: 100 });
  await first.ingestStatus('cpslai3/status', {
    cpsId: 'cpslai3', timestamp: 110, operationalState: 'running', lifecyclePhase: 'play',
  });
  await first.ingestOee('cpslai3/oee', { cpsId: 'cpslai3', timestamp: 120, oee: 0.73 });
  await first.replaceSystemHistory({
    snapshots: [{ ts: 125, participantCpsIds: ['cpslai3'], globalOEE: { oee: 0.73 } }],
    learningHistory: [{ ts: 125, systemOEE: 0.73 }],
  });
  const restarted = model({ persistence });
  await restarted.recover();
  const recovered = restarted.inputs();
  assert.equal(recovered.oeeState.cpslai3.oee, 0.73);
  assert.equal(recovered.playStates.cpslai3, null);
  assert.equal(recovered.lifecycleEligibility.cpslai3.reason, 'no_confirmed_lifecycle_evidence');
  assert.equal(recovered.systemHistory.snapshots.length, 1);
  assert.equal(recovered.systemHistory.learningHistory[0].systemOEE, 0.73);
});
