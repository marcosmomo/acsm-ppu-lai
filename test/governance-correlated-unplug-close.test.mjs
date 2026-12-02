import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { executeAcsmUnplug } from '../lib/acsm/unplugLifecycle.mjs';
import { buildPlugRequestedPpuEvent, buildUnplugRequestedPpuEvent } from '../lib/acsm/ppuEventBuilder.mjs';
import { getPlugState, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';
import { publishPendingPpuEvents } from '../lib/acsm/ppuMqttPublisher.mjs';
import { evaluateLifecyclePlayGate } from '../lib/governance/lifecycleGate.mjs';
import {
  approveGovernanceProfile,
  createGovernanceProfileForPlug,
  enqueuePpuOutboxEvent,
  getGovernanceProfile,
  listPpuOutboxEvents,
} from '../services/governance/governanceStore.js';

const identity = (profile) => ({
  profileId: profile.profileId,
  plugCycleId: profile.plugCycleId,
  plugEventId: profile.plugEventId,
});

test('correlated Unplug rejects mismatches, closes once, preserves history/outbox and permits a fresh pending cycle', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-correlated-unplug-'));
  const previous = process.env.GOVERNANCE_STORE_PATH;
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  try {
    updatePlugSnapshot({ assets: [{
      cps: { id: 'cpslai1', cpsId: 'cpslai1', lifecyclePhase: 'registered' },
      aas: { id: 'urn:test:cpslai1' }, interfaces: { baseTopic: 'cpslai1' },
    }] });
    const approved = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'plug-event-1' })).profile;
    await approveGovernanceProfile('cpslai1', 'human-operator', identity(approved));
    const approvedProfile = getGovernanceProfile('cpslai1').activeProfile;
    const plugEvent = buildPlugRequestedPpuEvent({
      cpsId: 'cpslai1', plugEventId: approvedProfile.plugEventId,
      plugCycleId: approvedProfile.plugCycleId, occurredAt: approvedProfile.plugStartedAt,
      profile: approvedProfile, aasId: 'urn:test:cpslai1',
    });
    enqueuePpuOutboxEvent(plugEvent);
    const unplugFact = buildUnplugRequestedPpuEvent({
      cpsId: 'cpslai1', unplugEventId: 'unplug-event-1',
      plugCycleId: approvedProfile.plugCycleId, profile: approvedProfile,
      occurredAt: '2026-10-28T12:00:00.000Z',
    });
    assert.equal(unplugFact.evidence.profileId, approvedProfile.profileId);
    assert.equal(unplugFact.evidence.plugEventId, approvedProfile.plugEventId);

    assert.throws(() => executeAcsmUnplug('cpslai1', {}, '2026-10-28T11:59:00.000Z', 'unplug-event-1'),
      { code: 'GOVERNANCE_UNPLUG_IDENTITY_REQUIRED' });
    assert.throws(() => executeAcsmUnplug('cpslai1', { ...identity(approvedProfile), profileId: 'stale-profile' },
      '2026-10-28T12:00:00.000Z', 'unplug-event-1'), { code: 'GOVERNANCE_UNPLUG_IDENTITY_CONFLICT' });
    assert.equal(getPlugState().assets[0].cps.lifecyclePhase, 'plug');

    const closed = executeAcsmUnplug('cpslai1', identity(approvedProfile),
      '2026-10-28T12:00:00.000Z', 'unplug-event-1');
    assert.equal(closed.ok, true);
    assert.equal(closed.plugCycleStatus, 'CLOSED');
    assert.equal(closed.governanceStatus, 'APPROVED');
    assert.equal(getGovernanceProfile('cpslai1').activeProfile, null);
    assert.equal(getGovernanceProfile('cpslai1').profiles[0].approvedBy, 'human-operator');

    const retry = executeAcsmUnplug('cpslai1', identity(approvedProfile),
      '2026-10-28T12:00:01.000Z', 'unplug-event-1');
    assert.equal(retry.ok, true);
    assert.equal(retry.idempotent, true);
    const persisted = JSON.parse(fs.readFileSync(process.env.GOVERNANCE_STORE_PATH, 'utf8'));
    assert.equal(persisted.history.filter((event) => event.eventType === 'GOVERNANCE_PLUG_CYCLE_CLOSED').length, 1);
    assert.equal(listPpuOutboxEvents()[0].status, 'PENDING');

    const next = (await createGovernanceProfileForPlug('cpslai1', { id: 'cpslai1' }, { plugEventId: 'plug-event-2' })).profile;
    assert.notEqual(next.profileId, approvedProfile.profileId);
    assert.notEqual(next.plugCycleId, approvedProfile.plugCycleId);
    assert.equal(next.status, 'PENDING_APPROVAL');
    assert.equal(evaluateLifecyclePlayGate({ cpsId: 'cpslai1', profile: next,
      plugState: { assets: [{ cps: { cpsId: 'cpslai1', lifecyclePhase: 'plug' } }] } }).ok, false);
    assert.equal(getGovernanceProfile('cpslai1').profiles.find((profile) => profile.profileId === approvedProfile.profileId).status, 'APPROVED');
  } finally {
    if (previous === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('cycle-scoped PPU flushing leaves other CPS/cycle events pending and ordered by the repository', async () => {
  const entries = [
    { eventId: 'same-cycle-plug', topic: 'cpslai1/ppu/events', payload: { cpsId: 'cpslai1', correlationId: 'cycle-1', operation: 'PLUG' }, status: 'PENDING', createdAt: '2026-10-28T10:00:00Z' },
    { eventId: 'same-cycle-unplug', topic: 'cpslai1/ppu/events', payload: { cpsId: 'cpslai1', correlationId: 'cycle-1', operation: 'UNPLUG' }, status: 'PENDING', createdAt: '2026-10-28T10:00:30Z' },
    { eventId: 'other-cycle', topic: 'cpslai1/ppu/events', payload: { cpsId: 'cpslai1', correlationId: 'cycle-2' }, status: 'PENDING', createdAt: '2026-10-28T10:01:00Z' },
    { eventId: 'other-cps', topic: 'cpslai2/ppu/events', payload: { cpsId: 'cpslai2', correlationId: 'cycle-1' }, status: 'PENDING', createdAt: '2026-10-28T10:02:00Z' },
  ];
  const published = [];
  const failed = [];
  const repository = {
    list: () => entries,
    markPublished: async (eventId) => { published.push(eventId); },
    markFailed: async (eventId) => { failed.push(eventId); },
  };
  const result = await publishPendingPpuEvents({
    client: { publish: (_topic, payload, _options, callback) => { callback(new Error('temporary broker failure')); } },
    repository, enabled: true, now: new Date('2026-10-28T12:00:00Z'),
    eventFilter: (entry) => entry.payload.cpsId === 'cpslai1' && entry.payload.correlationId === 'cycle-1',
  });
  assert.equal(result.attempted, 1);
  assert.equal(result.failed, 1);
  assert.deepEqual(failed, ['same-cycle-plug']);
  assert.deepEqual(published, [], 'later same-cycle events remain unpublished until the earlier fact succeeds');
});
