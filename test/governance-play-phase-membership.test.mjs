import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildConfirmedPlayAuthorization,
  hasConfirmedPlayMembership,
} from '../lib/governance/playPhaseMembership.mjs';

const profile = (cpsId, suffix = '1') => ({
  cpsId,
  profileId: `GOV-${cpsId}-${suffix}`,
  plugCycleId: `${cpsId}-cycle-${suffix}`,
  plugEventId: `${cpsId}-event-${suffix}`,
  plugCycleStatus: 'ACTIVE',
  status: 'APPROVED',
});

test('the three CPS require exact gate evidence to enter the Play projection', () => {
  for (const cpsId of ['cpslai1', 'cpslai2', 'cpslai3']) {
    const active = profile(cpsId);
    const gate = { ok: true, ...active };
    const playAuthorization = buildConfirmedPlayAuthorization(gate, active);
    assert.ok(playAuthorization);
    assert.equal(hasConfirmedPlayMembership({
      lifecyclePhase: 'play', governanceProfile: active, playAuthorization,
    }), true);
  }
});

test('RUNNING/play telemetry without an exact approved-cycle authorization is not Play membership', () => {
  const active = profile('cpslai3', '130');
  assert.equal(hasConfirmedPlayMembership({
    lifecyclePhase: 'play', operationalState: 'running', governanceProfile: active,
  }), false);
  const historical = profile('cpslai3', '129');
  const oldAuthorization = buildConfirmedPlayAuthorization({ ok: true, ...historical }, historical);
  assert.equal(hasConfirmedPlayMembership({
    lifecyclePhase: 'play', governanceProfile: active, playAuthorization: oldAuthorization,
  }), false);
});

test('pending or denied profiles cannot produce confirmed Play authorization', () => {
  for (const status of ['PENDING_APPROVAL', 'DENIED']) {
    const active = { ...profile('cpslai2'), status };
    assert.equal(buildConfirmedPlayAuthorization({ ok: true, ...active }, active), null);
  }
});
