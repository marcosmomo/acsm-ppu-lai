import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { buildCognitiveRuntimePlan, getCognitiveProfile } from '../lib/cognitive/cognitiveProfiles.mjs';
import { SYSTEMIC_HCM_CPS_IDS } from '../lib/hcm/systemicKnowledge.mjs';
import { buildIsolatedCheckpointEnvelope, validateIsolatedCheckpointEnvelope } from '../services/cps-lai-cognitive-common/checkpointStore.js';
import * as joining from '../services/cps-lai-02-cognitive/index.js';
import * as sorting from '../services/cps-lai-03-cognitive/index.js';

test('profiles preserve CPS-LAI-01 and isolate each CPS identity, topic and checkpoint', () => {
  const profiles = ['cpslai1', 'cpslai2', 'cpslai3'].map(getCognitiveProfile);
  assert.deepEqual(profiles.map(({ cpsId }) => cpsId), SYSTEMIC_HCM_CPS_IDS);
  assert.equal(new Set(profiles.map(({ checkpointPath }) => checkpointPath)).size, 3);
  assert.equal(new Set(profiles.map(({ knowledgeNamespace }) => knowledgeNamespace)).size, 3);
  assert.equal(new Set(profiles.map(({ topics }) => topics.learning)).size, 3);
  assert.deepEqual(profiles[0].evidence.sequence, ['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit']);
  assert.equal(profiles[0].predictiveTarget.name, 'qualified physical sequence duration');
});

test('joining and sorting remain conservative until physical mappings and targets are confirmed', () => {
  for (const service of [joining, sorting]) {
    const profile = service.COGNITIVE_PROFILE;
    assert.equal(profile.service.enabledByDefault, false);
    assert.equal(profile.evidence.physicalMapping, 'MAPPING_UNCONFIRMED');
    assert.deepEqual(profile.evidence.confirmedStructuralSignals, ['OperatingMode']);
    assert.equal(profile.predictiveTarget.status, 'MAPPING_UNCONFIRMED');
    assert.equal(profile.mechanisms.prediction.enabled, false);
    assert.equal(profile.mechanisms.recommendation.enabled, false);
    assert.equal(service.CONTRACT.profile, profile);
  }
});

test('runtime plans cannot publish commands, promote HCM knowledge, or publish to Data Space', () => {
  for (const cpsId of SYSTEMIC_HCM_CPS_IDS) {
    const plan = buildCognitiveRuntimePlan(cpsId);
    assert.equal(plan.enabledByDefault, false);
    assert.deepEqual(plan.safety, { publishesCommands: false, automaticHcmPromotion: false, dataSpacePublication: false });
    assert.ok(Object.values(plan.topics).every((topic) => !topic.includes('/cmd')));
  }
});

test('checkpoint envelopes reject cross-CPS recovery and preserve the model state', () => {
  const joiningProfile = getCognitiveProfile('cpslai2');
  const sortingProfile = getCognitiveProfile('cpslai3');
  const envelope = buildIsolatedCheckpointEnvelope({
    profile: joiningProfile,
    modelState: { sampleCount: 5, references: ['joining-only'] },
    savedAt: '2026-12-21T12:00:00.000Z',
  });
  assert.equal(validateIsolatedCheckpointEnvelope(envelope, joiningProfile), true);
  assert.equal(validateIsolatedCheckpointEnvelope(envelope, sortingProfile), false);
  assert.deepEqual(envelope.modelState.references, ['joining-only']);
});

test('multi-CPS presentation adds readiness panels and preserves the CPS-LAI-01 component', () => {
  const dashboard = fs.readFileSync(new URL('../components/CPSDashboard.js', import.meta.url), 'utf8');
  const readiness = fs.readFileSync(new URL('../components/CognitiveArchitectureReadiness.js', import.meta.url), 'utf8');
  assert.match(dashboard, /isCpsLai1 \? <CpsLai1PhysicalAnalytics/);
  assert.match(dashboard, /!isCpsLai1 \? <CognitiveArchitectureReadiness/);
  for (const title of ['Physical Evidence', 'Physical Health', 'Physical Learning', 'Physical Reasoning', 'Physical Prediction', 'Physical Recommendation', 'Selective Governance']) {
    assert.match(readiness, new RegExp(title));
  }
});
