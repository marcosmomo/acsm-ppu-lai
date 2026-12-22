import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('Plug hydration restores Play only from a completed event correlated with the active approved cycle', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-ppu-play-'));
  const storeFile = path.join(directory, 'governance.json');
  process.env.GOVERNANCE_STORE_PATH = storeFile;

  const profile = {
    cpsId: 'cpslai2', profileId: 'GOV-CPSLAI2-TEST', profileVersion: 1,
    status: 'APPROVED', plugCycleStatus: 'ACTIVE', plugCycleId: 'cpslai2-plug-test',
    plugEventId: 'cpslai2-plug-event-test', approvedAt: '2026-12-22T00:00:00.000Z',
  };
  fs.writeFileSync(storeFile, JSON.stringify({
    profiles: { cpslai2: profile },
    profileVersions: { cpslai2: [profile] },
    pendingActions: {}, history: [], ppuOutbox: {}, hcmOutbox: {},
  }));

  const plugStore = await import('../lib/acsm/plugStore.mjs');
  const governanceStore = await import('../services/governance/governanceStore.js');
  const { buildExecutionPpuEvent, buildPlugRequestedPpuEvent, buildUnplugOutcomePpuEvent } = await import('../lib/acsm/ppuEventBuilder.mjs');
  plugStore.updatePlugSnapshot({ assets: [{
    cps: { id: 'cpslai2', cpsId: 'cpslai2', lifecyclePhase: 'plug' },
    aas: { id: 'urn:test:cpslai2' },
    interfaces: { baseTopic: 'cpslai2' },
  }], operationallyLinked: 0 });

  let state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'plug');
  assert.equal(state.summary.operationallyLinked, 0);

  plugStore.updatePlugSnapshot({ assets: [{
    cps: {
      id: 'cpslai2', cpsId: 'cpslai2', lifecyclePhase: 'play',
      playAuthorization: {
        ok: true, transitionConfirmed: true, cpsId: 'cpslai2',
        profileId: profile.profileId, plugCycleId: profile.plugCycleId,
        plugEventId: profile.plugEventId,
      },
    },
    aas: { id: 'urn:test:cpslai2' }, interfaces: { baseTopic: 'cpslai2' },
  }], operationallyLinked: 1 });
  state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'plug', 'an in-memory Play snapshot is not recovery evidence');
  assert.equal(state.assets[0].cps.playAuthorization, null);

  governanceStore.enqueuePpuOutboxEvent(buildPlugRequestedPpuEvent({
    cpsId: 'cpslai2', plugEventId: profile.plugEventId,
    plugCycleId: profile.plugCycleId, occurredAt: '2026-12-22T00:00:00.000Z',
    previousState: 'registered', profile, aasId: 'urn:test:cpslai2',
  }));

  governanceStore.enqueuePpuOutboxEvent(buildExecutionPpuEvent({
    cpsId: 'cpslai2', operation: 'PLAY', result: 'COMPLETED',
    transitionId: 'play:cpslai2:cpslai2-plug-test',
    correlationId: profile.plugCycleId,
    previousState: 'plug', newState: 'play',
    occurredAt: '2026-12-22T00:00:01.000Z',
    evidence: {
      profileId: profile.profileId,
      plugCycleId: profile.plugCycleId,
      plugEventId: 'wrong-cycle-event',
      transitionConfirmed: true,
    },
  }));
  state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'plug');

  governanceStore.enqueuePpuOutboxEvent(buildExecutionPpuEvent({
    cpsId: 'cpslai2', operation: 'PLAY', result: 'COMPLETED',
    transitionId: 'play:cpslai2:cpslai2-plug-test-confirmed',
    correlationId: profile.plugCycleId,
    previousState: 'plug', newState: 'play',
    occurredAt: '2026-12-22T00:00:02.000Z',
    evidence: {
      profileId: profile.profileId,
      plugCycleId: profile.plugCycleId,
      plugEventId: profile.plugEventId,
      transitionConfirmed: true,
    },
  }));
  state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'play');
  assert.equal(state.assets[0].cps.playAuthorization.transitionConfirmed, true);
  assert.equal(state.assets[0].cps.playAuthorization.profileId, profile.profileId);
  assert.equal(state.summary.operationallyLinked, 1);

  plugStore.updatePlugSnapshot({ assets: [{
    cps: { id: 'cpslai2', cpsId: 'cpslai2', lifecyclePhase: 'registered' },
    aas: { id: 'urn:test:cpslai2:new-aas' }, interfaces: { baseTopic: 'cpslai2' },
  }], operationallyLinked: 0 });
  state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'plug', 'a new AAS cannot inherit Play from another integration');
  assert.equal(state.assets[0].cps.playAuthorization, null);

  plugStore.updatePlugSnapshot({ assets: [{
    cps: { id: 'cpslai2', cpsId: 'cpslai2', lifecyclePhase: 'plug' },
    aas: { id: 'urn:test:cpslai2' }, interfaces: { baseTopic: 'cpslai2' },
  }], operationallyLinked: 0 });

  governanceStore.enqueuePpuOutboxEvent(buildUnplugOutcomePpuEvent({
    cpsId: 'cpslai2', unplugEventId: 'cpslai2-unplug-test',
    plugCycleId: profile.plugCycleId, previousState: 'play', result: 'COMPLETED',
    occurredAt: '2026-12-22T00:00:03.000Z', profile,
  }));
  state = plugStore.getPlugState();
  assert.equal(state.assets[0].cps.lifecyclePhase, 'plug', 'a completed cycle must not recover Play');
  assert.equal(state.assets[0].cps.playAuthorization, null);
  assert.equal(state.summary.operationallyLinked, 0);

  fs.rmSync(directory, { recursive: true, force: true });
});
