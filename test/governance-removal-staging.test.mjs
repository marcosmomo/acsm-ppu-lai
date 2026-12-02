import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createPlugPostHandler } from '../lib/acsm/plugPostHandler.mjs';

const read = (relativePath) => fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

test('explicit Plug G1 creates a new pending profile without changing historical decisions', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-governance-removal-'));
  const governancePath = path.join(root, 'governance.json');
  const historical = {
    profiles: { cpslai1: { profileId: 'historical-approved', status: 'APPROVED' } },
    profileVersions: { cpslai1: [{ profileId: 'historical-approved', status: 'APPROVED' }] },
    history: [{ eventType: 'GOVERNANCE_PROFILE_APPROVED', profileId: 'historical-approved' }],
  };
  fs.writeFileSync(governancePath, JSON.stringify(historical, null, 2));
  const previousStore = process.env.GOVERNANCE_STORE_PATH;
  process.env.GOVERNANCE_STORE_PATH = governancePath;
  const state = {
    assets: [{ cps: { cpsId: 'cpslai1', lifecyclePhase: 'registered' }, aas: { id: 'urn:test:cpslai1' } }],
  };
  const handler = createPlugPostHandler({
    jsonResponse: (body, options = {}) => ({ body, status: options.status || 200 }),
    getPlugState: () => structuredClone(state),
    updatePlugSnapshot: (snapshot) => {
      state.assets = structuredClone(snapshot.assets || state.assets);
      return structuredClone(state);
    },
    transitionPlugAssetLifecycle: (_cpsId, phase) => {
      state.assets[0].cps.lifecyclePhase = phase;
      return { ok: true, state: structuredClone(state) };
    },
    executeAcsmUnplug: () => ({ ok: true, lifecyclePhase: 'unplug' }),
    closeGovernancePlugCycle: () => ({ closed: false }),
    createGovernanceProfileForPlug: (await import('../services/governance/governanceStore.js')).createGovernanceProfileForPlug,
    getActiveGovernanceProfile: (await import('../services/governance/governanceStore.js')).getActiveGovernanceProfile,
    enqueuePpuOutboxEvent: () => ({ stored: true }),
    buildPlugRequestedPpuEvent: ({ plugEventId }) => ({ eventId: plugEventId }),
    sanitizeOutboxError: (error) => ({ code: error.code || 'ERROR' }),
    isEvolutionRequested: () => false,
  });

  try {
    const response = await handler({ json: async () => ({
      lifecycleTransition: { cpsId: 'cpslai1', phase: 'plug', plugEventId: 'plug-without-governance' },
    }) });
    assert.equal(response.status, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.lifecyclePhase, 'plug');
    assert.equal(response.body.profileCreated, true);
    assert.equal(response.body.activeProfile.status, 'PENDING_APPROVAL');
    assert.equal(response.body.activeProfile.plugEventId, 'plug-without-governance');
    assert.equal(response.body.authorizationStatus, 'REBUILD_PENDING');
    assert.equal(response.body.ppuOutbox.stored, true);
    const stored = JSON.parse(fs.readFileSync(governancePath, 'utf8'));
    assert.equal(stored.profileVersions.cpslai1[0].status, 'APPROVED');
    assert.equal(stored.profileVersions.cpslai1[1].status, 'PENDING_APPROVAL');
  } finally {
    if (previousStore === undefined) delete process.env.GOVERNANCE_STORE_PATH;
    else process.env.GOVERNANCE_STORE_PATH = previousStore;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('G3 keeps Governance UI and makes Play depend on correlated backend authorization', () => {
  const source = read('components/PlugFase.js');
  const playSource = read('components/PlayFase.js');
  assert.match(source, /import GovernanceConfiguration/);
  assert.match(source, /<GovernanceConfiguration/);
  assert.match(source, /createPortal\(/);
  assert.match(source, /ppu-action-play"[\s\S]*?disabled=\{!governanceApproved\}/);
  assert.match(source, /await handleReviewGovernance\(/);
  assert.doesNotMatch(playSource, /governance-status-\$\{governanceStatus\.toLowerCase\(\)\}/);
});

test('Plug route creates profiles and Play gate evaluates the active correlated cycle', () => {
  const handler = read('lib/acsm/plugPostHandler.mjs');
  const route = read('app/api/acsm/plug/route.js');
  const gate = read('app/api/governance/cps/[cpsId]/play-gate/route.js');
  assert.match(handler, /createGovernanceProfileForPlug/);
  assert.match(route, /createGovernanceProfileForPlug/);
  assert.match(gate, /evaluateActiveLifecyclePlayGate/);
  assert.match(gate, /getActiveGovernanceProfile/);
});

test('shared Unplug, PPU outbox and historical Governance modules remain present', () => {
  const route = read('app/api/acsm/plug/route.js');
  const store = read('services/governance/governanceStore.js');
  assert.match(route, /buildUnplugRequestedPpuEvent/);
  assert.match(route, /buildUnplugOutcomePpuEvent/);
  assert.match(route, /closeGovernancePlugCycle/);
  assert.match(store, /createGovernanceProfileForPlug/);
  assert.match(store, /profileVersions/);
  assert.match(store, /ppuOutbox/);
});
