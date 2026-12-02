import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { projectSystemicHcmKnowledge } from '../lib/hcm/systemicKnowledge.mjs';
import {
  listSystemicHcmKnowledge,
  upsertSystemicHcmProjection,
} from '../services/memory/systemicHcmMemoryService.mjs';

const originalEnv = {
  local: process.env.HCM_STORE_PATH,
  systemic: process.env.HCM_LEVEL2_STORE_PATH,
};
const temporaryDirectories = [];

afterEach(() => {
  if (originalEnv.local === undefined) delete process.env.HCM_STORE_PATH;
  else process.env.HCM_STORE_PATH = originalEnv.local;
  if (originalEnv.systemic === undefined) delete process.env.HCM_LEVEL2_STORE_PATH;
  else process.env.HCM_LEVEL2_STORE_PATH = originalEnv.systemic;
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const episodeFor = (cpsId, episodeId = 'shared-episode-id') => ({
  episodeId,
  targetCps: cpsId,
  status: 'closed',
  startedAt: '2026-10-23T10:00:00.000Z',
  closedAt: '2026-10-23T10:10:00.000Z',
  events: [{
    episodeId,
    eventId: `observation-${cpsId}`,
    eventType: 'human_observation',
    timestamp: '2026-10-23T10:05:00.000Z',
    content: { observation: `Synthetic observation for ${cpsId}`, provenance: { classification: 'HUMAN' } },
  }],
  decisions: [{
    episodeId,
    decisionId: `decision-${cpsId}`,
    action: 'INVESTIGATE_SHARED_PERFORMANCE_LOSS',
    rationale: `Synthetic decision for ${cpsId}`,
    contributor: { subject: `declared-${cpsId}`, trust: 'DECLARED', authenticated: false },
  }],
  effectiveness: [{
    episodeId,
    effectivenessId: `effectiveness-${cpsId}`,
    result: 'effective',
    evidenceProvenance: {
      before: { classification: 'SYNTHETIC', scenario: `isolated-${cpsId}`, source: 'temporary test source', reference: `before-${cpsId}` },
      after: { classification: 'SYNTHETIC', scenario: `isolated-${cpsId}`, source: 'temporary test source', reference: `after-${cpsId}` },
    },
  }],
});

const knowledgeFor = (cpsId, episodeId = 'shared-episode-id', knowledgeId = 'shared-knowledge-id') => ({
  knowledgeId,
  episodeId,
  cpsId,
  source: 'level1',
  createdAt: '2026-10-23T10:04:00.000Z',
  originalKnowledge: {
    provenance: {
      classification: 'INFERRED',
      evidenceReferences: [{ classification: 'SYNTHETIC', scenario: `isolated-${cpsId}`, reference: `knowledge-${cpsId}` }],
    },
    learning: { learningPattern: 'performance_degradation', trend: 'decreasing' },
    reasoning: { dominantLoss: 'performance', probableCause: `synthetic cause ${cpsId}` },
    prediction: { predictedOEE: 0.61 },
    recommendation: { text: 'INVESTIGATE_SHARED_PERFORMANCE_LOSS' },
  },
});

test('three-CPS systemic identity, deduplication, revisions and reload remain isolated', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-level2-three-cps-'));
  temporaryDirectories.push(directory);
  const file = path.join(directory, 'systemic.json');
  const projections = ['cpslai1', 'cpslai2', 'cpslai3'].map((cpsId) =>
    projectSystemicHcmKnowledge({ episode: episodeFor(cpsId), knowledgeItem: knowledgeFor(cpsId) })
  );
  assert.ok(projections.every(Boolean));

  const firstWrites = projections.map((projection) => upsertSystemicHcmProjection(projection, { file }));
  const duplicates = projections.map((projection) => upsertSystemicHcmProjection(projection, { file }));
  assert.ok(firstWrites.every((result) => result.created && result.record.revision === 1));
  assert.ok(duplicates.every((result) => !result.changed && result.record.revision === 1));
  const all = listSystemicHcmKnowledge({ cpsId: 'all', file });
  assert.equal(all.length, 3);
  assert.equal(new Set(all.map((record) => record.recordId)).size, 3);
  assert.deepEqual(all.map((record) => record.recordId).sort(), [
    'cpslai1:shared-episode-id:shared-knowledge-id',
    'cpslai2:shared-episode-id:shared-knowledge-id',
    'cpslai3:shared-episode-id:shared-knowledge-id',
  ]);

  const revised = structuredClone(projections[1]);
  revised.cognitive.reasoning.probableCause = 'revised synthetic cause cpslai2';
  assert.equal(upsertSystemicHcmProjection(revised, { file }).record.revision, 2);
  assert.equal(listSystemicHcmKnowledge({ cpsId: 'cpslai1', file })[0].revision, 1);
  assert.equal(listSystemicHcmKnowledge({ cpsId: 'cpslai2', file })[0].revision, 2);
  assert.equal(listSystemicHcmKnowledge({ cpsId: 'cpslai3', file })[0].revision, 1);

  const restarted = await import(`../services/memory/systemicHcmMemoryService.mjs?three-cps-restart=${Date.now()}`);
  const recovered = restarted.listSystemicHcmKnowledge({ cpsId: 'all', file });
  assert.equal(recovered.length, 3);
  assert.equal(recovered.find((record) => record.identity.cpsId === 'cpslai2').revision, 2);
  assert.ok(recovered.every((record) => JSON.stringify(record).includes('SYNTHETIC')));
  assert.ok(recovered.every((record) => !JSON.stringify(record).includes('PHYSICAL')));
});

test('level2 all scope consolidates eligible temporary local records for three CPS without modifying source', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-level2-api-three-cps-'));
  temporaryDirectories.push(directory);
  const localFile = path.join(directory, 'local.json');
  const systemicFile = path.join(directory, 'systemic.json');
  const cpsIds = ['cpslai1', 'cpslai2', 'cpslai3'];
  const episodes = cpsIds.map((cpsId) => episodeFor(cpsId, `episode-${cpsId}`));
  const localStore = {
    episodes,
    events: episodes.flatMap((episode) => episode.events),
    decisions: episodes.flatMap((episode) => episode.decisions),
    effectiveness: episodes.flatMap((episode) => episode.effectiveness),
    knowledgeItems: cpsIds.map((cpsId) => knowledgeFor(cpsId, `episode-${cpsId}`, `knowledge-${cpsId}`)),
  };
  fs.writeFileSync(localFile, JSON.stringify(localStore));
  const originalBytes = fs.readFileSync(localFile);
  process.env.HCM_STORE_PATH = localFile;
  process.env.HCM_LEVEL2_STORE_PATH = systemicFile;
  const { GET } = await import(`../app/api/hcm/level2/route.js?three-cps=${Date.now()}`);

  const allResponse = await GET(new Request('http://localhost/api/hcm/level2?cpsId=all'));
  const allPayload = await allResponse.json();
  assert.equal(allResponse.status, 200);
  assert.deepEqual(allPayload.supportedCpsIds, cpsIds);
  assert.equal(allPayload.records.length, 3);
  assert.deepEqual(new Set(allPayload.records.map((record) => record.identity.cpsId)), new Set(cpsIds));
  assert.deepEqual(fs.readFileSync(localFile), originalBytes);

  for (const cpsId of cpsIds) {
    const response = await GET(new Request(`http://localhost/api/hcm/level2?cpsId=${cpsId}`));
    const payload = await response.json();
    assert.equal(payload.records.length, 1, cpsId);
    assert.equal(payload.records[0].identity.cpsId, cpsId);
  }
  const absent = await GET(new Request('http://localhost/api/hcm/level2?cpsId=cpslai4'));
  const absentPayload = await absent.json();
  assert.equal(absentPayload.records.length, 0);
  const stillAvailable = await GET(new Request('http://localhost/api/hcm/level2?cpsId=cpslai1'));
  assert.equal((await stillAvailable.json()).records.length, 1);
});
