import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import * as joining from '../services/cps-lai-02-cognitive/index.js';
import * as sorting from '../services/cps-lai-03-cognitive/index.js';
import { projectSystemicHcmKnowledge } from '../lib/hcm/systemicKnowledge.mjs';
import { listSystemicHcmKnowledge, upsertSystemicHcmProjection } from '../services/memory/systemicHcmMemoryService.mjs';

const baseTime = Date.parse('2026-10-23T12:00:00.000Z');
const originalStore = process.env.HCM_STORE_PATH;
const sample = (cpsId, index, performance = 0.9, classification = 'SYNTHETIC') => ({
  cpsId,
  timestamp: new Date(baseTime + index * 60_000).toISOString(),
  availability: 0.92,
  performance,
  quality: 0.96,
  oee: 0.92 * performance * 0.96,
  indicatorClass: classification,
  source: `${cpsId}-isolated-synthetic-fixture`,
  reference: `${cpsId}-sample-${index}`,
});

for (const [label, service, cpsId, station] of [
  ['Joining', joining, 'cpslai2', 'Joining Station'],
  ['Sorting', sorting, 'cpslai3', 'Sorting Station'],
]) {
  test(`${label} produces evidence-bounded cognition with explicit provenance`, () => {
    const analysis = new service.CognitiveAnalysis({ minimumSamples: 5, now: () => new Date('2026-10-23T13:00:00.000Z') });
    let result;
    [0.92, 0.88, 0.81, 0.72, 0.61].forEach((performance, index) => {
      result = analysis.ingest(`${cpsId}/oee`, sample(cpsId, index, performance));
    });
    assert.equal(result.cpsId, cpsId);
    assert.equal(result.station, station);
    assert.equal(result.learning.ready, true);
    assert.ok(result.learning.patterns.includes('performance_degradation'));
    assert.equal(result.reasoning.dominantLoss, 'performance');
    assert.equal(result.prediction.state, 'generated');
    assert.equal(result.recommendation.state, 'generated');
    assert.equal(result.sourceMetadata.latestOeeProvenance.classification, 'SYNTHETIC');
    for (const block of ['learning', 'reasoning', 'prediction', 'recommendation']) {
      assert.equal(result[block].provenance.classification, 'INFERRED');
      assert.ok(result[block].provenance.evidenceReferences.length >= 5);
    }
    assert.doesNotMatch(JSON.stringify(result), /\/cmd|physical cause is confirmed/i);
  });

  test(`${label} blocks cognition without enough qualified evidence`, () => {
    const analysis = new service.CognitiveAnalysis({ minimumSamples: 5 });
    analysis.ingest(`${cpsId}/oee`, sample(cpsId, 0, 0.9, 'UNKNOWN'));
    analysis.ingest(`${cpsId}/oee`, sample(cpsId, 1, 0.8));
    const result = analysis.ingest(`${cpsId}/oee`, sample(cpsId, 2, 0.7));
    assert.equal(result.learning.state, 'insufficient_evidence');
    assert.equal(result.prediction.state, 'not_generated');
    assert.equal(result.recommendation.state, 'not_generated');
    assert.equal(result.recommendation.recommendedAction, 'NOT_AVAILABLE');
    assert.equal(result.evidence.rejected[0].reason, 'unqualified_provenance');
    assert.throws(() => analysis.ingest(`${cpsId}/oee`, sample(cpsId === 'cpslai2' ? 'cpslai3' : 'cpslai2', 3)), /belong/);
  });

  test(`${label} runtime is disabled by default and has read/advisory topics only`, async () => {
    assert.equal(service.loadConfig({}).enabled, false);
    await assert.rejects(() => service.startService(service.loadConfig({})), /disabled by default/);
    class Client extends EventEmitter {
      subscriptions = [];
      publications = [];
      subscribe(topics) { this.subscriptions.push(...topics); }
      publish(topic, payload, options) { this.publications.push({ topic, payload: JSON.parse(payload), options }); }
      end(_force, _options, callback) { callback(); }
    }
    const client = new Client();
    const config = { ...service.loadConfig({ [`${cpsId.toUpperCase()}_COGNITIVE_ENABLED`]: 'true' }), enabled: true, minimumSamples: 2 };
    const stop = await service.startService(config, { mqttConnect: () => client });
    client.emit('connect');
    client.emit('message', `${cpsId}/oee`, Buffer.from(JSON.stringify(sample(cpsId, 0))));
    assert.deepEqual(client.subscriptions, service.CONTRACT.inputTopics);
    assert.ok(client.subscriptions.every((topic) => !topic.includes('/cmd')));
    assert.equal(client.publications[0].topic, `acsm/${cpsId}/learning`);
    assert.equal(client.publications[0].options.retain, false);
    await stop();
  });
}

test('synthetic cognition integrates explicitly with temporary HCM N1 and N2 and reloads', async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lai23-cognitive-hcm-'));
  context.after(() => {
    if (originalStore === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = originalStore;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  process.env.HCM_STORE_PATH = path.join(directory, 'local.json');
  const systemicFile = path.join(directory, 'systemic.json');
  const local = await import(`../services/memory/cognitiveEpisodicMemoryService.js?cognition23=${Date.now()}`);
  const identities = [];
  for (const [service, cpsId] of [[joining, 'cpslai2'], [sorting, 'cpslai3']]) {
    const analysis = new service.CognitiveAnalysis({ minimumSamples: 5 });
    let cognition;
    [0.91, 0.87, 0.82, 0.75, 0.66].forEach((performance, index) => {
      cognition = analysis.ingest(`${cpsId}/oee`, sample(cpsId, index, performance));
    });
    const episode = local.openEpisode({
      trigger: 'local_recommendation', targetCps: cpsId, recommendation: cognition.recommendation.recommendedAction,
      contextSnapshot: { cpsId, evidenceReferences: cognition.evidence.references, scenario: 'SYNTHETIC' },
    }).episode;
    const knowledge = local.registerKnowledgeItem({
      cpsId, source: 'level1', originalKnowledge: {
        learning: cognition.learning, reasoning: cognition.reasoning,
        prediction: cognition.prediction, recommendation: cognition.recommendation,
        provenance: { classification: 'INFERRED', origin: cognition.sourceMetadata.source, evidenceReferences: cognition.evidence.references },
      },
    }).knowledgeItem;
    local.associateKnowledgeItem(knowledge.knowledgeId, { episodeId: episode.episodeId });
    local.registerEvent({
      episodeId: episode.episodeId, source: 'cps', eventType: 'feedback', contributionType: 'human',
      contributedBy: `${cpsId}-test-operator`, content: { feedback: 'Synthetic isolated validation.' },
    });
    local.registerEffectiveness({
      episodeId: episode.episodeId, beforeMetrics: { oee: 0.6 }, afterMetrics: { oee: 0.61 },
      evidenceProvenance: {
        before: { classification: 'SYNTHETIC', source: `${cpsId} synthetic cognitive fixture`, reference: `${cpsId} before evidence window`, scenario: `${cpsId}-before-synthetic`, interval: { from: '2026-10-23T12:00:00Z', to: '2026-10-23T12:05:00Z' } },
        after: { classification: 'SYNTHETIC', source: `${cpsId} synthetic cognitive fixture`, reference: `${cpsId} after evidence window`, scenario: `${cpsId}-after-synthetic`, interval: { from: '2026-10-23T12:05:00Z', to: '2026-10-23T12:10:00Z' } },
      },
    });
    const complete = local.getEpisode(episode.episodeId);
    const projection = projectSystemicHcmKnowledge({ episode: complete, knowledgeItem: complete.knowledgeItems[0] });
    const persisted = upsertSystemicHcmProjection(projection, { file: systemicFile });
    assert.equal(persisted.record.projection.provenance.classification, 'INFERRED');
    assert.ok(persisted.record.projection.evidenceReferences.every((reference) => JSON.stringify(reference).includes('SYNTHETIC')));
    identities.push({ cpsId, episodeId: episode.episodeId, knowledgeId: knowledge.knowledgeId });
  }
  const restarted = await import(`../services/memory/cognitiveEpisodicMemoryService.js?cognition23restart=${Date.now()}`);
  identities.forEach((identity) => {
    const episode = restarted.getEpisode(identity.episodeId);
    assert.equal(episode.targetCps, identity.cpsId);
    assert.equal(episode.knowledgeItems[0].knowledgeId, identity.knowledgeId);
  });
  assert.deepEqual(listSystemicHcmKnowledge({ cpsId: 'all', file: systemicFile }).map((item) => item.identity.cpsId).sort(), ['cpslai2', 'cpslai3']);
});
