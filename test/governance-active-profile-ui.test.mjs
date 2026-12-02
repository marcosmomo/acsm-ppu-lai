import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { resolveActiveGovernanceProfile } from '../lib/governance/uiState.mjs';

test('Plug card uses only the matching CPS active-cycle profile', () => {
  const active = {
    cpsId: 'CPS-LAI-01',
    profileId: 'profile-current',
    plugCycleId: 'cycle-current',
    plugCycleStatus: 'ACTIVE',
    status: 'APPROVED',
  };
  const historical = { ...active, profileId: 'profile-old', plugCycleId: 'cycle-old', plugCycleStatus: 'CLOSED' };
  const denied = { ...active, cpsId: 'cpslai3', status: 'DENIED' };

  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'play', contextProfile: active,
  }), active);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'plug', projectedProfile: active,
  }), active);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'plug', contextProfile: active,
  }), active, 'Apply Governance can resolve the freshly fetched profile before projection refresh');
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai3', lifecyclePhase: 'plug', projectedProfile: denied,
  }), denied);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'plug', projectedProfile: historical,
  }), null);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai2', lifecyclePhase: 'plug', projectedProfile: active,
  }), null);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'plug',
  }), null);
  assert.equal(resolveActiveGovernanceProfile({
    cpsId: 'cpslai1', lifecyclePhase: 'unplug', contextProfile: active,
  }), null);
});

test('Plug UI opens Governance review after success and G2 does not consult or run Play after approval', () => {
  const source = fs.readFileSync(new URL('../components/PlugFase.js', import.meta.url), 'utf8');
  const plugHandler = source.slice(source.indexOf('const handlePlug ='), source.indexOf('const handleUnplug ='));
  const approveHandler = source.slice(source.indexOf('const handleApproveGovernance ='), source.indexOf('const handleRejectGovernance ='));

  assert.match(plugHandler, /await handleReviewGovernance\(/);
  assert.match(plugHandler, /result\.activeProfile/);
  assert.doesNotMatch(approveHandler, /requestPlayGate|play-gate/);
  assert.doesNotMatch(approveHandler, /\baddCPS\s*\(/);
  assert.doesNotMatch(approveHandler, /startCPSById|publishLifecycleCommand/);
});
