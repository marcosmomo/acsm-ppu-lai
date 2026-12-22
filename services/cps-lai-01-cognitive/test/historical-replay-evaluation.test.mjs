import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPrediction, classifySequence, predictionMetrics, subtractPeriods } from '../historicalReplayEvaluation.mjs';

test('classifies forecasts relative to target entry while requiring issue before exit', () => {
  assert.equal(classifyPrediction({ issuedAt: '2026-01-01T00:00:00Z', entryAt: '2026-01-01T00:00:01Z', exitAt: '2026-01-01T00:00:03Z' }), 'PRE_CYCLE_FORECAST');
  assert.equal(classifyPrediction({ issuedAt: '2026-01-01T00:00:01Z', entryAt: '2026-01-01T00:00:01Z', exitAt: '2026-01-01T00:00:03Z' }), 'IN_CYCLE_ESTIMATE');
  assert.equal(classifyPrediction({ issuedAt: '2026-01-01T00:00:03Z', entryAt: '2026-01-01T00:00:01Z', exitAt: '2026-01-01T00:00:03Z' }), 'INVALID_TEMPORAL_RELATION');
});

test('computes paired metrics without removing extremes', () => {
  const metrics = predictionMetrics([{ absoluteErrorMs: 1, persistenceAbsoluteErrorMs: 2 }, { absoluteErrorMs: 10, persistenceAbsoluteErrorMs: 5 }, { absoluteErrorMs: 3, persistenceAbsoluteErrorMs: 3 }]);
  assert.equal(metrics.count, 3); assert.equal(metrics.model.maeMs, 14 / 3);
  assert.deepEqual(metrics.pairedComparison, { modelWins: 1, modelLosses: 1, ties: 1 });
});

test('gaps and communication take precedence over physical inactivity', () => {
  const inactive = [{ from: '2026-01-01T00:00:00Z', to: '2026-01-01T00:00:20Z' }];
  const gaps = [{ from: '2026-01-01T00:00:05Z', to: '2026-01-01T00:00:10Z' }];
  const result = subtractPeriods(inactive, gaps);
  assert.deepEqual(result.map((item) => item.durationMs), [5000, 10000]);
});

test('sequence duration alone never proves a pause', () => {
  const sequence = { entryAt: '2026-01-01T00:00:00Z', exitAt: '2026-01-01T01:00:00Z' };
  assert.equal(classifySequence(sequence, { NO_ACQUISITION_GAP: [], COMMUNICATION_LOST: [], INACTIVE_PHYSICAL: [] }).classification, 'CONTINUOUS_PRODUCTIVE_SEQUENCE');
  assert.equal(classifySequence(sequence, { NO_ACQUISITION_GAP: [], COMMUNICATION_LOST: [], INACTIVE_PHYSICAL: [{ from: '2026-01-01T00:30:00Z', to: '2026-01-01T00:31:00Z' }] }).classification, 'SEQUENCE_WITH_CONFIRMED_PAUSE_OR_WAIT');
  assert.equal(classifySequence(sequence, { NO_ACQUISITION_GAP: [{ from: '2026-01-01T00:30:00Z', to: '2026-01-01T00:31:00Z' }], COMMUNICATION_LOST: [], INACTIVE_PHYSICAL: [] }).classification, 'SEQUENCE_CONDITION_UNDETERMINED');
});
