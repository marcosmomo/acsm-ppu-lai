import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildEffectivenessRequest,
  buildHumanContributionRequest,
  abbreviateEpisodeId,
  filterEpisodesForCps,
  getEpisodeDisplayName,
  getEpisodeOptionLabel,
  readHcmResponse,
} from '../lib/hcm/operationalInterface.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const controls = fs.readFileSync(path.join(root, 'components', 'HCMOperationalControls.js'), 'utf8');
const dashboard = fs.readFileSync(path.join(root, 'components', 'CPSDashboard.js'), 'utf8');
const syntheticEvidence = {
  beforeClassification: 'SYNTHETIC', beforeScenario: 'conveyor degradation scenario A',
  beforeSource: 'controlled Node-RED simulator', beforeReference: 'scenario-A-before-window',
  beforeInterval: '2026-10-22T10:00:00Z/2026-10-22T10:05:00Z',
  afterClassification: 'SYNTHETIC', afterScenario: 'conveyor degradation scenario A',
  afterSource: 'controlled Node-RED simulator', afterReference: 'scenario-A-after-window',
  afterInterval: '2026-10-22T10:10:00Z/2026-10-22T10:15:00Z',
};

test('episode selection is explicit and isolated from other CPS records', () => {
  const episodes = [
    { episodeId: 'one', targetCps: 'cpslai1' },
    { episodeId: 'two', targetCps: 'cpslai2' },
  ];
  assert.deepEqual(filterEpisodesForCps(episodes, 'CPS-LAI-01').map((item) => item.episodeId), ['one']);
  assert.match(controls, /<option value="">Select explicitly/);
  assert.doesNotMatch(controls, /setEpisodeId\(.*episodes\[0\]/);
  assert.match(controls, /No HCM episodes are available for \{cpsId\}/);
  assert.match(controls, /No open HCM episode exists for \{cpsId\}/);
});

test('episode labels prefer displayName and retain episodeId as the selector key', () => {
  const named = {
    episodeId: 'hcm_episode_1792691470782_ymcf7t6t', displayName: 'Conveyor recovery review',
    targetCps: 'cpslai1', trigger: 'alarm', status: 'open', startedAt: '2026-10-22T10:00:00.000Z',
  };
  assert.equal(getEpisodeDisplayName(named), 'Conveyor recovery review');
  assert.equal(getEpisodeOptionLabel(named), 'Conveyor recovery review — OPEN — 2026-10-22 10:00');
  assert.equal(abbreviateEpisodeId(named.episodeId), 'hcm_episode_179269…mcf7t6t');
  assert.match(controls, /key=\{item\.episodeId\} value=\{item\.episodeId\}/);
  assert.match(controls, /getEpisodeOptionLabel\(item\)/);
  assert.match(controls, /Copy ID/);
});

test('legacy episodes receive labels only from recorded metadata', () => {
  const legacy = {
    episodeId: 'legacy-episode', targetCps: 'cpslai1', trigger: 'performance_alarm',
    status: 'closed', startedAt: '2026-09-01T13:45:10.000Z',
  };
  assert.equal(getEpisodeDisplayName(legacy), 'cpslai1 · performance_alarm · 2026-09-01 13:45');
  assert.match(getEpisodeOptionLabel(legacy), /CLOSED/);
  assert.equal(getEpisodeDisplayName({ episodeId: 'short-id' }), 'short-id');
});

test('operational UI uses consolidated endpoints and explicit confirmations', () => {
  assert.match(controls, /\/api\/hcm\/episode\/open/);
  assert.match(controls, /\/api\/hcm\/knowledge\/\$\{knowledgeId\}\/associate/);
  assert.match(controls, /\/api\/hcm\/decision/);
  assert.match(controls, /\/api\/hcm\/event/);
  assert.match(controls, /buildHumanContributionRequest\(\{ episodeId, feedback \}\)/);
  assert.match(controls, /value="feedback">Feedback/);
  assert.match(controls, /value="human_observation">Human observation/);
  assert.match(controls, /declared identities, not authenticated identities/);
  assert.match(controls, /\/api\/hcm\/effectiveness/);
  assert.match(controls, /decisionType: 'human'/);
  assert.match(controls, /decision\.confirmed/);
  assert.match(controls, /executes no PPU command/);
  assert.match(controls, /Identity attribution: DECLARED/);
  assert.match(controls, /This identity is not authenticated/);
});

test('Human Observation requires only observer and text and preserves its event contract', () => {
  const request = buildHumanContributionRequest({
    episodeId: 'episode-1',
    feedback: {
      kind: 'human_observation', source: 'acsm1', observedBy: 'operator-01',
      observation: 'Observed stable conveyor movement.', intervalFrom: '', intervalTo: '', metricReferences: '',
    },
  });
  assert.deepEqual(request, {
    episodeId: 'episode-1', source: 'acsm1', eventType: 'human_observation', contributionType: 'human',
    content: { contributionType: 'human', observedBy: 'operator-01', observation: 'Observed stable conveyor movement.' },
  });
  assert.throws(
    () => buildHumanContributionRequest({ episodeId: 'episode-1', feedback: { kind: 'human_observation', observedBy: '', observation: 'Text' } }),
    /Human Observation requires Observer ID and observation text/
  );
  assert.throws(
    () => buildHumanContributionRequest({ episodeId: 'episode-1', feedback: { kind: 'human_observation', observedBy: 'operator-01', observation: '' } }),
    /Human Observation requires Observer ID and observation text/
  );
});

test('Feedback retains interval and metric-reference validation', () => {
  assert.throws(
    () => buildHumanContributionRequest({
      episodeId: 'episode-1',
      feedback: { kind: 'feedback', observedBy: 'operator-01', observation: 'Improved.' },
    }),
    /Feedback requires observed-from, observed-to and metric references/
  );
  const request = buildHumanContributionRequest({
    episodeId: 'episode-1',
    feedback: {
      kind: 'feedback', observedBy: 'operator-01', observation: 'Improved.', source: 'acsm1',
      intervalFrom: '2026-10-22T10:00', intervalTo: '2026-10-22T10:05', metricReferences: 'OEE window 10:00-10:05',
    },
  });
  assert.equal(request.eventType, 'feedback');
  assert.equal(request.contributionType, 'human');
  assert.deepEqual(request.content.observedInterval, { from: '2026-10-22T10:00', to: '2026-10-22T10:05' });
});

test('opening modal controls remains read-only until an explicit workflow action', () => {
  assert.match(controls, /if \(!open\) return <button[^>]*onClick=\{\(\) => setOpen\(true\)\}/);
  assert.match(controls, /useEffect\(\(\) => \{ if \(open\) refresh\(\); \}/);
  assert.match(controls, /fetch\('\/api\/hcm\/episodes\?limit=100'/);
  assert.match(controls, /fetch\(`\/api\/hcm\/knowledge\?/);
  assert.doesNotMatch(controls, /useEffect\([\s\S]{0,180}post\(/);
  assert.match(controls, /role="dialog"/);
  assert.match(controls, /onClick=\{\(\) => setOpen\(false\)\}>Close/);
  assert.match(controls, /filterEpisodesForCps\(episodesBody\.episodes, cpsId\)/);
});

test('effectiveness request requires comparable sourced windows', () => {
  assert.throws(() => buildEffectivenessRequest({ episodeId: 'episode', before: {}, after: {}, evidence: {} }), /descriptive source and reference/);
  assert.throws(() => buildEffectivenessRequest({
    episodeId: 'episode', before: { oee: 0.6, performance: 0.6 }, after: { oee: 0.7 },
    evidence: syntheticEvidence,
  }), /performance/);
  const payload = buildEffectivenessRequest({
    episodeId: 'episode',
    before: { availability: 0.98, performance: 0.62, quality: 0.99, oee: 0.6015 },
    after: { availability: 0.98, performance: 0.78, quality: 0.99, oee: 0.7568 },
    evidence: syntheticEvidence,
  });
  assert.equal(payload.beforeMetrics.performance, 0.62);
  assert.equal(payload.afterMetrics.performance, 0.78);
  assert.equal(payload.evidenceProvenance.before.classification, 'SYNTHETIC');
  assert.match(payload.notes, /controlled Node-RED simulator/);
});

test('effectiveness frontend accepts ratios and rejects invalid absolute metric scales', () => {
  const valid = buildEffectivenessRequest({
    episodeId: 'episode', before: { oee: 0.65 }, after: { oee: 0.72 },
    evidence: syntheticEvidence,
  });
  assert.equal(valid.beforeMetrics.oee, 0.65);
  assert.equal(valid.afterMetrics.oee, 0.72);
  assert.equal(valid.evidenceProvenance.before.classification, 'SYNTHETIC');
  for (const invalid of [5, -2, 1.5]) {
    assert.throws(() => buildEffectivenessRequest({
      episodeId: 'episode', before: { oee: invalid }, after: { oee: 0.72 },
      evidence: syntheticEvidence,
    }), /between 0 and 1/);
  }
  assert.throws(() => buildEffectivenessRequest({
    episodeId: 'episode', before: { oee: 0.65 }, after: { oee: 0.72 },
    evidence: { ...syntheticEvidence, beforeSource: '10' },
  }), /descriptive source and reference/);
});

test('physical effectiveness rejects free-text claims and accepts only verified acquisition metadata', () => {
  const base = {
    ...syntheticEvidence,
    beforeClassification: 'PHYSICAL', afterClassification: 'PHYSICAL',
    beforeScenario: '', afterScenario: '',
  };
  assert.throws(() => buildEffectivenessRequest({
    episodeId: 'episode', before: { oee: 0.65 }, after: { oee: 0.72 }, evidence: base,
  }), /verified acquisition metadata/);
  const verified = buildEffectivenessRequest({
    episodeId: 'episode', before: { oee: 0.65 }, after: { oee: 0.72 },
    evidence: {
      ...base,
      beforePhysicalValidated: true, beforeEvidenceStatus: 'PHYSICALLY_VALIDATED', beforeAcquisitionReference: 'opcua-record-before-0042',
      afterPhysicalValidated: true, afterEvidenceStatus: 'PHYSICAL_EVIDENCE_VERIFIED', afterAcquisitionReference: 'opcua-record-after-0043',
    },
  });
  assert.equal(verified.evidenceProvenance.before.physicalVerification.physicalValidated, true);
});

test('HTTP 404, 409 and 422 responses retain clear backend messages', async () => {
  for (const status of [404, 409, 422]) {
    await assert.rejects(
      readHcmResponse({ ok: false, status, json: async () => ({ error: `HTTP ${status} explanation` }) }),
      (error) => error.status === status && error.message === `HTTP ${status} explanation`
    );
  }
});

test('selected episode drives trace refresh without changing other dashboards', () => {
  assert.match(dashboard, /selectedEpisodeId/);
  assert.match(dashboard, /item\.episodeId === selectedEpisodeId/);
  assert.match(dashboard, /hcm:trace-updated/);
  assert.match(dashboard, /String\(cpsId \|\| ''\)\.toLowerCase\(\) === 'cpslai1'/);
});
