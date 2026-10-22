import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildCpsLai1CognitiveProvenance,
  buildHumanProvenance,
  normalizeCognitiveProvenance,
} from '../lib/hcm/cognitiveProvenance.mjs';
import { buildCognitiveTrace } from '../lib/hcm/cognitiveTrace.mjs';

test('classifies proven physical evidence but not transport-only metadata', () => {
  assert.equal(normalizeCognitiveProvenance({
    source: 'physical-sensor-service',
    evidenceStatus: 'PHYSICALLY_VALIDATED_MODE',
  }).classification, 'PHYSICAL');
  assert.equal(normalizeCognitiveProvenance({
    source: 'OPC_UA', topic: 'cpslai1/data', cpsId: 'cpslai1',
  }).classification, 'UNKNOWN');
});

test('classifies explicit synthetic, inferred, human and unknown provenance', () => {
  assert.equal(normalizeCognitiveProvenance({ source: 'NODE_RED_OPERATIONAL_EMULATOR' }).classification, 'SYNTHETIC');
  assert.equal(normalizeCognitiveProvenance({ method: 'bounded-linear-time-trend' }).classification, 'INFERRED');
  assert.equal(buildHumanProvenance({ origin: 'authenticated-user' }).classification, 'HUMAN');
  assert.equal(normalizeCognitiveProvenance({ source: 'unverified-feed' }).classification, 'UNKNOWN');
});

test('derived cognition is INFERRED and retains its input evidence provenance', () => {
  const provenance = buildCpsLai1CognitiveProvenance({
    timestamp: '2026-10-22T10:00:00.000Z',
    modelVersion: 'cpslai1-cognitive-v1',
    sourceMetadata: {
      source: 'cpslai1-local-cognitive-service',
      latestOeeProvenance: {
        source: 'NODE_RED_PHYSICAL_OPC_UA',
        evidenceStatus: 'PHYSICALLY_VALIDATED_MODE',
        reference: { acquisition: 'validated-window' },
      },
    },
    learning: { confidence: 0.8 },
    prediction: { confidence: 0.7 },
  });
  assert.equal(provenance.evidence.classification, 'PHYSICAL');
  assert.equal(provenance.learning.classification, 'INFERRED');
  assert.equal(provenance.prediction.classification, 'INFERRED');
  assert.deepEqual(provenance.learning.evidenceReferences, [provenance.evidence]);
  assert.deepEqual(provenance.evidence.reference, { acquisition: 'validated-window' });
});

test('API data source preserves provenance, episode association and human distinction in a temporary repository', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-provenance-'));
  process.env.HCM_STORE_PATH = path.join(directory, 'hcm-store.json');
  const service = await import(`../services/memory/cognitiveEpisodicMemoryService.js?provenance=${Date.now()}`);
  const derived = buildCpsLai1CognitiveProvenance({
    timestamp: '2026-10-22T10:00:00.000Z',
    modelVersion: 'cpslai1-cognitive-v1',
    sourceMetadata: { source: 'cpslai1-local-cognitive-service', latestOeeProvenance: { source: 'unverified-feed' } },
    learning: { confidence: 0.6 }, prediction: { confidence: 0.5 },
  });
  const opened = service.openEpisode({
    trigger: 'local_recommendation', targetCps: 'cpslai1', source: 'cps',
    recommendation: 'Review evidence.', contextSnapshot: { cpsId: 'cpslai1' },
  });
  const episodeId = opened.episode.episodeId;
  const knowledge = service.registerKnowledgeItem({
    cpsId: 'cpslai1', source: 'level1', episodeId,
    originalKnowledge: { learning: { state: 'monitoring' }, provenance: derived },
  });
  service.registerEvent({
    episodeId, source: 'cps', eventType: 'prediction',
    content: { expected: { oee: 0.72 }, provenance: derived.prediction },
  });
  service.registerDecision({
    episodeId, targetCps: 'cpslai1', decisionType: 'human', decidedBy: 'operator-123',
    action: 'observe', rationale: 'Manual review of the persisted evidence.',
  });

  const recovered = service.getEpisode(episodeId);
  const routeSource = fs.readFileSync('app/api/hcm/episode/[episodeId]/route.js', 'utf8');
  assert.match(routeSource, /getEpisode\(episodeId\)/);
  assert.match(routeSource, /jsonOk\(\{ episode \}\)/);
  assert.equal(recovered.knowledgeItems[0].knowledgeId, knowledge.knowledgeItem.knowledgeId);
  assert.equal(recovered.events.find((event) => event.eventType === 'prediction').content.provenance.classification, 'INFERRED');
  assert.equal(recovered.decisions[0].provenance.classification, 'HUMAN');
  assert.equal(buildCognitiveTrace({ episode: recovered }).find((step) => step.label === 'Provenance').value.prediction.classification, 'INFERRED');
  delete process.env.HCM_STORE_PATH;
});

test('historical knowledge without provenance remains readable and unclassified', () => {
  const trace = buildCognitiveTrace({
    knowledgeItems: [{ originalKnowledge: { learning: { state: 'legacy' } } }],
  });
  assert.equal(trace.find((step) => step.label === 'Provenance').value, undefined);
  assert.deepEqual(trace.find((step) => step.label === 'Learning').value, { state: 'legacy' });
});
