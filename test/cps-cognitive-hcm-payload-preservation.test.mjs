import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  buildCognitiveHcmPayload,
  normalizeLocalIntelligencePayload,
  shouldAcceptCognitiveSnapshot,
  validateCognitiveEnvelope,
} from '../lib/acsm/cognitiveKnowledgeIngestion.mjs';
import { registerKnowledgeItem } from '../services/memory/cognitiveEpisodicMemoryService.js';

const timestamp = '2026-10-26T12:00:00.000Z';
const envelope = (cpsId, schemaVersion, provenance) => ({
  schemaVersion, cpsId, timestamp,
  modelVersion: `${cpsId}-cognitive-v1`, outputTopic: `acsm/${cpsId}/learning`,
  learning: { state: 'monitoring', ready: true, provenance },
  reasoning: { state: 'available', dominantLoss: 'performance', provenance },
  prediction: { state: 'generated', expected: { oee: 0.72 }, provenance },
  recommendation: { state: 'generated', recommendedAction: 'Observe.', provenance },
  evidence: { references: [{ timestamp, classification: provenance.classification }] },
  evidenceWindow: { from: '2026-10-26T11:55:00.000Z', to: timestamp, sampleCount: 5 },
  sourceMetadata: { source: `${cpsId}-local-cognitive-service`, latestOeeProvenance: provenance },
  functionalImpact: { operationalAuthority: 'advisory_only' },
});

test('normalizes and validates v1.0/v1.1 envelopes for all three CPS without semantic loss', () => {
  const cases = [
    ['cpslai1', '1.1', { classification: 'PHYSICAL', reference: 'physical-window' }],
    ['cpslai2', '1.0', { classification: 'SYNTHETIC', evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', physicalValidation: false }],
    ['cpslai3', '1.0', { classification: 'SYNTHETIC', evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', physicalValidation: false }],
  ];
  for (const [cpsId, version, provenance] of cases) {
    const input = envelope(cpsId, version, provenance);
    const topic = `acsm/${cpsId}/learning`;
    const normalized = normalizeLocalIntelligencePayload(input, topic);
    assert.equal(validateCognitiveEnvelope(normalized, topic).valid, true);
    for (const field of ['learning', 'reasoning', 'prediction', 'recommendation']) {
      assert.deepEqual(normalized[field], input[field]);
    }
    const hcm = buildCognitiveHcmPayload({ normalized, topic, baselineEvidence: input.evidence });
    assert.equal(hcm.source, 'reasoning');
    assert.equal(hcm.originalKnowledge.schemaVersion, version);
    assert.deepEqual(hcm.originalKnowledge.prediction, input.prediction);
    assert.deepEqual(hcm.originalKnowledge.sourceMetadata, input.sourceMetadata);
    assert.deepEqual(hcm.originalKnowledge.functionalImpact, input.functionalImpact);
    assert.deepEqual(hcm.originalKnowledge.provenance, cpsId === 'cpslai1'
      ? hcm.originalKnowledge.provenance : input.sourceMetadata);
  }
});

test('rejects topic/identity mismatches and stale or duplicate snapshots', () => {
  const normalized = normalizeLocalIntelligencePayload(
    envelope('cpslai2', '1.0', { classification: 'PHYSICAL' }), 'acsm/cpslai2/learning'
  );
  assert.equal(validateCognitiveEnvelope(normalized, 'acsm/cpslai3/learning').reason, 'cps_identity_mismatch');
  assert.equal(validateCognitiveEnvelope(normalized, 'acsm/cpslai2/reasoning').reason, 'unsupported_topic');
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: timestamp, lastCognitiveTimestamp: '2026-10-26T11:59:59.000Z' }), true);
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: timestamp, lastCognitiveTimestamp: timestamp }), false);
  assert.equal(shouldAcceptCognitiveSnapshot({ incomingTimestamp: '2026-10-26T11:59:59.000Z', lastCognitiveTimestamp: timestamp }), false);
});

test('shared payload is accepted unchanged by HCM registration and deduplicated', () => {
  const previous = process.env.HCM_STORE_PATH;
  const storePath = new URL('../tmp/cognitive-shared-module-hcm.json', import.meta.url);
  process.env.HCM_STORE_PATH = decodeURIComponent(storePath.pathname).replace(/^\/(.:)/, '$1');
  fs.mkdirSync(new URL('../tmp/', import.meta.url), { recursive: true });
  fs.writeFileSync(process.env.HCM_STORE_PATH, JSON.stringify({ episodes: [], events: [], decisions: [], effectiveness: [], knowledgeItems: [] }));
  try {
    const input = envelope('cpslai1', '1.1', { classification: 'PHYSICAL', reference: 'window-1' });
    const normalized = normalizeLocalIntelligencePayload(input, input.outputTopic);
    const payload = buildCognitiveHcmPayload({ normalized, topic: input.outputTopic, baselineEvidence: input.evidence });
    const first = registerKnowledgeItem(payload);
    const repeated = registerKnowledgeItem(payload);
    assert.deepEqual(first.knowledgeItem.originalKnowledge, payload.originalKnowledge);
    assert.equal(repeated.reused, true);
    assert.equal(repeated.knowledgeItem.knowledgeId, first.knowledgeItem.knowledgeId);
  } finally {
    fs.rmSync(process.env.HCM_STORE_PATH, { force: true });
    if (previous === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = previous;
  }
});

test('CPSContext delegates normalization, validation and HCM payload construction', () => {
  const source = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  assert.match(source, /normalizeLocalIntelligencePayload\(parsed, topic\)/);
  assert.match(source, /validateCognitiveEnvelope\(normalized, topic\)\.valid/);
  assert.match(source, /buildCognitiveHcmPayload\(\{/);
  assert.doesNotMatch(source, /const normalizeLocalIntelligencePayload\s*=/);
});
