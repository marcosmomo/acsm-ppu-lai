import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createPlugPostHandler } from '../lib/acsm/plugPostHandler.mjs';
import { buildPlugRequestedPpuEvent } from '../lib/acsm/ppuEventBuilder.mjs';
import {
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  enqueuePpuOutboxEvent,
  getActiveGovernanceProfile,
  getGovernanceProfile,
} from '../services/governance/governanceStore.js';
import { sanitizeOutboxError } from '../lib/acsm/ppuOutbox.mjs';

const cpsMatrix = [
  ['cpslai1', 'DISTRIBUTION_CONVEYOR', 'ADJUST_TRANSPORT_SPEED'],
  ['cpslai2', 'JOINING', 'ADJUST_JOINING_FORCE'],
  ['cpslai3', 'SORTING', 'ADJUST_SORTING_THRESHOLD'],
];

async function isolated(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-governance-g1-'));
  const previous = {
    governance: process.env.GOVERNANCE_STORE_PATH,
    hcm: process.env.HCM_STORE_PATH,
  };
  process.env.GOVERNANCE_STORE_PATH = path.join(root, 'governance.json');
  process.env.HCM_STORE_PATH = path.join(root, 'hcm.json');
  try { await run(root); }
  finally {
    if (previous.governance === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previous.governance;
    if (previous.hcm === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = previous.hcm;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function harness(cpsId) {
  const state = { assets: [{ cps: { cpsId, id: cpsId, lifecyclePhase: 'registered' }, aas: { id: `urn:test:${cpsId}` } }] };
  const events = [];
  let transitions = 0;
  const handler = createPlugPostHandler({
    jsonResponse: (body, options = {}) => ({ body, status: options.status || 200 }),
    getPlugState: () => structuredClone(state),
    updatePlugSnapshot: (snapshot) => { state.assets = structuredClone(snapshot.assets || state.assets); return structuredClone(state); },
    transitionPlugAssetLifecycle: (_id, phase) => {
      transitions += 1;
      state.assets[0].cps.lifecyclePhase = phase;
      return { ok: true, state: structuredClone(state) };
    },
    executeAcsmUnplug: () => ({ ok: true }),
    closeGovernancePlugCycle,
    createGovernanceProfileForPlug,
    getActiveGovernanceProfile,
    buildPlugRequestedPpuEvent,
    enqueuePpuOutboxEvent: (event) => { events.push(event); return { stored: true, eventId: event.eventId }; },
    sanitizeOutboxError,
    isEvolutionRequested: () => false,
    logger: { error() {} },
  });
  const request = (plugEventId) => ({ json: async () => ({ lifecycleTransition: { cpsId, phase: 'plug', plugEventId } }) });
  return { state, events, handler, request, get transitions() { return transitions; } };
}

test('G1 creates one correlated pending profile and PLUG:REQUESTED event for each CPS', async () => isolated(async () => {
  for (const [cpsId, template, action] of cpsMatrix) {
    const route = harness(cpsId);
    const plugEventId = `${cpsId}-plug-g1-1`;
    const response = await route.handler(route.request(plugEventId));
    assert.equal(response.status, 200);
    assert.equal(response.body.profileCreated, true);
    assert.equal(response.body.activeProfile.status, 'PENDING_APPROVAL');
    assert.equal(response.body.activeProfile.template, template);
    assert.equal(response.body.activeProfile.policies.governableActions[0].action, action);
    assert.equal(response.body.profileId, response.body.activeProfile.profileId);
    assert.equal(response.body.plugCycleId, response.body.activeProfile.plugCycleId);
    assert.equal(response.body.plugEventId, response.body.activeProfile.plugEventId);
    assert.equal(route.events.length, 1);
    assert.equal(route.events[0].operation, 'PLUG');
    assert.equal(route.events[0].result, 'REQUESTED');
    assert.equal(route.events[0].evidence.governanceProfileId, response.body.profileId);
  }
}));

test('same event is idempotent and a different event conflicts while the cycle is active', async () => isolated(async () => {
  const route = harness('cpslai1');
  const first = await route.handler(route.request('stable-event'));
  const retry = await route.handler(route.request('stable-event'));
  const conflict = await route.handler(route.request('different-event'));
  assert.equal(retry.status, 200);
  assert.equal(retry.body.idempotent, true);
  assert.equal(retry.body.profileId, first.body.profileId);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.reason, 'ACTIVE_PLUG_CYCLE_CONFLICT');
  assert.equal(route.transitions, 1);
  assert.equal(route.events.length, 1);
  assert.equal(getGovernanceProfile('cpslai1').profiles.length, 1);
}));

test('Replug after an explicit close creates a new pending profile and preserves history', async () => isolated(async () => {
  const route = harness('cpslai3');
  const first = await route.handler(route.request('cycle-one'));
  closeGovernancePlugCycle('cpslai3', 'test-unplug');
  route.state.assets[0].cps.lifecyclePhase = 'unplug';
  const second = await route.handler(route.request('cycle-two'));
  assert.equal(second.status, 200);
  assert.equal(second.body.activeProfile.status, 'PENDING_APPROVAL');
  assert.notEqual(second.body.profileId, first.body.profileId);
  assert.notEqual(second.body.plugCycleId, first.body.plugCycleId);
  const profiles = getGovernanceProfile('cpslai3').profiles;
  assert.equal(profiles.length, 2);
  assert.equal(profiles[0].plugCycleStatus, 'CLOSED');
  assert.equal(profiles[1].plugCycleStatus, 'ACTIVE');
}));
