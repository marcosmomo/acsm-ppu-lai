import test from 'node:test';
import assert from 'node:assert/strict';

import { createPlugPostHandler } from '../lib/acsm/plugPostHandler.mjs';

test('a post-commit PPU construction failure returns committed JSON and a retry creates no cycle', async () => {
  const cpsId = 'cpslai2';
  const state = {
    assets: [{ cps: { id: cpsId, cpsId, lifecyclePhase: 'registered' }, aas: { id: 'urn:test:cpslai2' } }],
  };
  let activeProfile = null;
  let createdCycles = 0;
  let transitions = 0;
  const handler = createPlugPostHandler({
    jsonResponse: (body, options = {}) => ({ body, status: options.status || 200 }),
    getPlugState: () => structuredClone(state),
    updatePlugSnapshot: () => structuredClone(state),
    transitionPlugAssetLifecycle: () => {
      transitions += 1;
      state.assets[0].cps.lifecyclePhase = 'plug';
      return { ok: true, state: structuredClone(state) };
    },
    executeAcsmUnplug: () => ({ ok: true }),
    closeGovernancePlugCycle: () => ({}),
    createGovernanceProfileForPlug: (_id, _cps, { plugEventId }) => {
      createdCycles += 1;
      activeProfile = {
        profileId: 'GOV-CPSLAI2-1',
        status: 'PENDING_APPROVAL',
        plugCycleId: 'cpslai2-plug-v1',
        plugCycleStatus: 'ACTIVE',
        plugEventId,
        policies: { governableActions: [{ action: 'ADJUST_JOINING_FORCE' }] },
      };
      return { activeProfile };
    },
    enqueuePpuOutboxEvent: () => ({ stored: true }),
    buildPlugRequestedPpuEvent: () => {
      throw Object.assign(new Error('simulated post-commit builder failure'), { code: 'SIMULATED_BUILDER_FAILURE' });
    },
    sanitizeOutboxError: (error) => ({ code: error.code, message: error.message }),
    getActiveGovernanceProfile: () => activeProfile,
    logger: { error() {}, warn() {} },
  });
  const request = (plugEventId) => ({ json: async () => ({
    lifecycleTransition: { cpsId, phase: 'plug', plugEventId },
    asset: state.assets[0],
  }) });

  const committed = await handler(request('first-event'));
  assert.equal(committed.status, 200);
  assert.equal(committed.body.ok, true);
  assert.equal(committed.body.committed, true);
  assert.equal(committed.body.ppuOutbox.stored, false);
  assert.equal(committed.body.ppuOutbox.error.code, 'SIMULATED_BUILDER_FAILURE');

  const retry = await handler(request('first-event'));
  assert.equal(retry.status, 200);
  assert.equal(retry.body.ok, true);
  assert.equal(retry.body.idempotent, true);
  assert.equal(retry.body.activeProfile.profileId, 'GOV-CPSLAI2-1');
  assert.equal(createdCycles, 1);
  assert.equal(transitions, 1);

  const differentExplicitPlug = await handler(request('browser-generated-second-event'));
  assert.equal(differentExplicitPlug.status, 409);
  assert.equal(differentExplicitPlug.body.ok, false);
  assert.equal(differentExplicitPlug.body.reason, 'ACTIVE_PLUG_CYCLE_CONFLICT');
  assert.equal(differentExplicitPlug.body.activePlugEventId, 'first-event');
  assert.equal(createdCycles, 1);
});
