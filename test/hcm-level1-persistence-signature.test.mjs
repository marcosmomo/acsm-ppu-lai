import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { buildLevel1PersistenceSignature } from '../lib/hcm/level1Persistence.mjs';
import {
  buildLevel1CategoricalSignature,
  evaluateLevel1Persistence,
  LEVEL1_MIN_PERSISTENCE_INTERVAL_MS,
} from '../lib/hcm/level1PersistencePolicy.mjs';

const knowledge = {
  oee: 0.6721,
  availability: 1,
  performance: 0.6721,
  quality: 1,
  riskLevel: 'medium',
  confidence: 0.949,
  dominantLoss: 'performance',
  learningPattern: 'stable_operation',
  recommendation: 'Continue controlled monitoring.',
  forecastOEE: 0.6719,
};

test('Level 1 persistence signature ignores rolling evidence-window metadata', () => {
  const first = buildLevel1PersistenceSignature({
    cpsId: 'cpslai1',
    knowledge: { ...knowledge, evidence: { rawSampleCount: 350, sourceTimestamps: ['a'] } },
  });
  const second = buildLevel1PersistenceSignature({
    cpsId: 'cpslai1',
    knowledge: { ...knowledge, evidence: { rawSampleCount: 351, sourceTimestamps: ['a', 'b'] } },
  });

  assert.equal(first, second);
});

test('Level 1 persistence signature changes for a meaningful cognitive change', () => {
  const first = buildLevel1PersistenceSignature({ cpsId: 'cpslai1', knowledge });
  const degraded = buildLevel1PersistenceSignature({
    cpsId: 'cpslai1',
    knowledge: { ...knowledge, oee: 0.61, performance: 0.61, riskLevel: 'high' },
  });

  assert.notEqual(first, degraded);
});

test('Level 1 persistence signature tolerates insignificant numeric jitter', () => {
  const first = buildLevel1PersistenceSignature({ cpsId: 'cpslai1', knowledge });
  const jitter = buildLevel1PersistenceSignature({
    cpsId: 'cpslai1',
    knowledge: { ...knowledge, oee: 0.6724, performance: 0.6724 },
  });

  assert.equal(first, jitter);
});

test('rapid numeric oscillations wait for the 30 second persistence window', () => {
  const result = evaluateLevel1Persistence({
    semanticSignature: 'numeric-state-b',
    categoricalSignature: 'category-a',
    lastSemanticSignature: 'numeric-state-a',
    lastCategoricalSignature: 'category-a',
    lastPersistedAt: 10_000,
    now: 10_250,
  });

  assert.deepEqual(result, {
    persist: false,
    reason: 'numeric_window_pending',
    delayMs: LEVEL1_MIN_PERSISTENCE_INTERVAL_MS - 250,
  });
});

test('latest numeric state is eligible when the persistence window elapses', () => {
  const result = evaluateLevel1Persistence({
    semanticSignature: 'numeric-state-b',
    categoricalSignature: 'category-a',
    lastSemanticSignature: 'numeric-state-a',
    lastCategoricalSignature: 'category-a',
    lastPersistedAt: 10_000,
    now: 40_000,
  });

  assert.equal(result.persist, true);
  assert.equal(result.reason, 'numeric_window_elapsed');
});

test('categorical changes persist immediately inside the numeric window', () => {
  const before = buildLevel1CategoricalSignature({
    analytics: { operationalState: 'RUNNING', anomaly: { detected: false } },
    knowledge: { learningPattern: 'stable', riskLevel: 'low', recommendation: 'Monitor.' },
  });
  const after = buildLevel1CategoricalSignature({
    analytics: { operationalState: 'STOPPED', anomaly: { detected: true } },
    knowledge: { learningPattern: 'anomaly', riskLevel: 'high', recommendation: 'Inspect.' },
  });
  const result = evaluateLevel1Persistence({
    semanticSignature: 'state-b',
    categoricalSignature: after,
    lastSemanticSignature: 'state-a',
    lastCategoricalSignature: before,
    lastPersistedAt: 10_000,
    now: 10_100,
  });

  assert.equal(result.persist, true);
  assert.equal(result.reason, 'categorical_change');
});

test('semantic duplicates are not persisted again after checkpoint recovery', () => {
  const result = evaluateLevel1Persistence({
    semanticSignature: 'same-state',
    categoricalSignature: 'same-category',
    lastSemanticSignature: 'same-state',
    lastCategoricalSignature: 'same-category',
    lastPersistedAt: 10_000,
    now: 100_000,
  });

  assert.equal(result.persist, false);
  assert.equal(result.reason, 'semantic_duplicate');
});

test('Analytics persistence uses a durable browser checkpoint and a deferred timer', () => {
  const source = fs.readFileSync('components/CPSAnalyticsFromContext.js', 'utf8');

  assert.match(source, /LEVEL1_CHECKPOINT_PREFIX/);
  assert.match(source, /window\.localStorage\.getItem/);
  assert.match(source, /window\.localStorage\.setItem/);
  assert.match(source, /deferredLevel1PersistenceTimerRef/);
  assert.match(source, /evaluateLevel1Persistence/);
  assert.match(
    source,
    /\}, \[\s*effectiveCpsId,\s*level1CategoricalSignature,\s*level1CognitiveSignature,\s*\]\);/
  );
});

test('Compose keeps the experimental cognitive service disabled unless explicitly enabled', () => {
  const compose = fs.readFileSync('docker-compose.yml', 'utf8');
  assert.match(compose, /CPSLAI1_COGNITIVE_ENABLED: "\$\{CPSLAI1_COGNITIVE_ENABLED:-false\}"/);
  assert.doesNotMatch(compose, /CPSLAI1_COGNITIVE_ENABLED: "true"/);
});
