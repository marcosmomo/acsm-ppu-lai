import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  normalizeCpsLai1Health,
  normalizeCpsLai1Prediction,
} from '../lib/hcm/cpsLai1EpisodeContext.mjs';
import { buildCognitiveTrace } from '../lib/hcm/cognitiveTrace.mjs';

test('normalizes complete and partial Health without inventing missing values', () => {
  assert.deepEqual(normalizeCpsLai1Health({
    score: 0.82,
    healthState: 'DEGRADED',
    timestamp: '2026-10-22T10:00:00.000Z',
    healthType: 'OPERATIONAL',
    source: 'cpslai1/health',
    evidence: { evidenceStatus: 'MEASURED' },
  }), {
    value: 0.82,
    state: 'DEGRADED',
    timestamp: '2026-10-22T10:00:00.000Z',
    provenance: {
      classification: 'UNKNOWN',
      origin: 'cpslai1/health',
      timestamp: '2026-10-22T10:00:00.000Z',
    },
  });
  assert.deepEqual(normalizeCpsLai1Health({ label: 'UNKNOWN' }), {
    state: 'UNKNOWN',
    provenance: { classification: 'UNKNOWN' },
  });
  assert.equal(normalizeCpsLai1Health({ timestamp: '2026-10-22T10:00:00.000Z' }), null);
});

test('accepts only generated Prediction with at least one predicted numeric value', () => {
  const prediction = normalizeCpsLai1Prediction({
    state: 'generated',
    method: 'bounded-linear-time-trend',
    horizon: 'next_5_minutes',
    horizonMs: 300000,
    confidence: 0.81,
    expected: { oee: 0.73, availability: 0.9 },
    historicalWindow: { from: 'a', to: 'b', sampleCount: 5 },
  });
  assert.equal(prediction.expected.oee, 0.73);
  assert.equal(prediction.horizonMs, 300000);
  assert.equal(prediction.confidence, 0.81);
  assert.deepEqual(prediction.evidenceReferences, prediction.historicalWindow);
  assert.equal(normalizeCpsLai1Prediction({ state: 'not_generated', confidence: 0 }), null);
  assert.equal(normalizeCpsLai1Prediction({ state: 'generated', horizonMs: 300000 }), null);
});

test('persists and recovers Health and one deduplicated Prediction event in a temporary repository', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-health-prediction-'));
  process.env.HCM_STORE_PATH = path.join(directory, 'hcm-store.json');
  const service = await import(`../services/memory/cognitiveEpisodicMemoryService.js?health-prediction=${Date.now()}`);
  const health = normalizeCpsLai1Health({ score: 0.91, label: 'HEALTHY', ts: 1792663200000, source: 'cpslai1/health' });
  const prediction = normalizeCpsLai1Prediction({
    state: 'generated', horizon: 'next_5_minutes', horizonMs: 300000,
    expected: { oee: 0.77, performance: 0.8 }, confidence: 0.72,
    historicalWindow: { from: '2026-10-22T09:55:00.000Z', to: '2026-10-22T10:00:00.000Z' },
  });
  const opened = service.openEpisode({
    trigger: 'local_recommendation', targetCps: 'cpslai1', source: 'cps',
    recommendation: 'Inspect current evidence.', health, contextSnapshot: { cpsId: 'cpslai1', health },
  });
  const payload = { episodeId: opened.episode.episodeId, source: 'cps', eventType: 'prediction', content: prediction };
  const first = service.registerEvent(payload);
  const duplicate = service.registerEvent(payload);
  const recovered = service.getEpisode(opened.episode.episodeId);

  assert.equal(first.reused, undefined);
  assert.equal(duplicate.reused, true);
  assert.deepEqual(recovered.health, health);
  assert.equal(recovered.events.filter((event) => event.eventType === 'prediction').length, 1);
  assert.deepEqual(recovered.events.find((event) => event.eventType === 'prediction').content, prediction);
  delete process.env.HCM_STORE_PATH;
});

test('Cognitive Trace exposes new evidence and remains compatible with historical knowledge', () => {
  const historical = buildCognitiveTrace({
    knowledgeItems: [{
      timestamp: '2026-10-01T00:00:00.000Z',
      originalKnowledge: {
        health: { state: 'HISTORICAL' },
        forecast: { expected: { oee: 0.7 }, horizon: 'legacy' },
        learning: { state: 'monitoring' },
      },
    }],
    episode: null,
  });
  assert.deepEqual(historical.find((step) => step.label === 'Health').value, { state: 'HISTORICAL' });
  assert.deepEqual(historical.find((step) => step.label === 'Prediction').value, {
    expected: { oee: 0.7 }, horizon: 'legacy',
  });
});
