import test from 'node:test';
import assert from 'node:assert/strict';
import { PhysicalRecommendationEngine } from '../physicalRecommendation.js';

const model = { modelVersion: 'learning-v1-42', modelStatus: 'READY' };
const reasoning = (state = 'NORMAL', id = 'reason-1', extra = {}) => ({
  contractVersion: 'CPSLAI1_PHYSICAL_REASONING_V1', cpsId: 'cpslai1', outputTopic: 'acsm/cpslai1/reasoning',
  reasoningId: id, reasoningState: state, timestamp: '2026-12-18T12:00:00.000Z', evaluatedAt: '2026-12-18T12:00:00.010Z',
  modelVersion: model.modelVersion, modelStatus: model.modelStatus, activityState: 'ACTIVE', communicationState: 'CURRENT',
  evidenceCount: 1, evidence: { references: [{ id: `evidence-${id}`, timestamp: '2026-12-18T12:00:00.000Z' }] },
  deviations: state === 'DEVIATION_DETECTED' ? [{ indicator: 'performance', zScore: 2.4, interpretation: 'statistical only' }] : [],
  limitations: [], ...extra,
});
const prediction = (extra = {}) => ({
  contractVersion: 'CPSLAI1_PHYSICAL_PREDICTION_V1', cpsId: 'cpslai1', outputTopic: 'acsm/cpslai1/prediction',
  predictionId: 'prediction-1', predictionState: 'PREDICTION_GENERATED', modelVersion: model.modelVersion, modelStatus: model.modelStatus,
  activityState: 'ACTIVE', communicationState: 'CURRENT', target: { measure: 'QUALIFIED_PHYSICAL_SEQUENCE_DURATION' },
  predictedValues: { nextCompleteCycleDurationMs: 2400 }, observedValues: { latestQualifiedSequenceDurationMs: 2100 },
  evidence: { evidenceCount: 10, references: [{ id: 'sequence-10', sequenceId: 'sequence-10', timestamp: '2026-12-18T11:59:00.000Z' }] },
  evaluationMetrics: { evaluatedForecastCount: 5 },
  ...extra,
});

test('normal qualified evidence yields no intervention', () => {
  const result = new PhysicalRecommendationEngine().evaluate({ model, reasoning: reasoning(), prediction: null });
  assert.equal(result.recommendationState, 'NO_ACTION_REQUIRED');
  assert.equal(result.action, 'MAINTAIN_OPERATIONAL_CONDITIONS');
  assert.equal(result.requiresHumanReview, false);
});

test('qualified deviations generate monitoring and repeated distinct deviations require human review', () => {
  const engine = new PhysicalRecommendationEngine();
  const first = engine.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'r-1'), prediction: null });
  const second = engine.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'r-2'), prediction: null });
  const third = engine.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'r-3'), prediction: null });
  assert.equal(first.recommendationState, 'RECOMMENDATION_GENERATED');
  assert.equal(second.requiresHumanReview, false);
  assert.equal(third.recommendationState, 'HUMAN_REVIEW_REQUIRED');
  assert.equal(third.reasoningId, 'r-3');
  assert.ok(third.evidence.references.some((item) => item.source === 'PHYSICAL_REASONING_DEVIATION'));

  const interrupted = new PhysicalRecommendationEngine();
  interrupted.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'i-1'), prediction: null });
  interrupted.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'i-2'), prediction: null });
  interrupted.evaluate({ model, reasoning: reasoning('INSUFFICIENT_EVIDENCE', 'i-gap'), prediction: null });
  const afterGap = interrupted.evaluate({ model, reasoning: reasoning('DEVIATION_DETECTED', 'i-3'), prediction: null });
  assert.equal(afterGap.recommendationState, 'RECOMMENDATION_GENERATED');
});

test('prediction supports monitoring only after five evaluated forecasts and uses its compatible physical target', () => {
  const engine = new PhysicalRecommendationEngine();
  const supported = engine.evaluate({ model, reasoning: reasoning(), prediction: prediction() });
  assert.equal(supported.action, 'MONITOR_NEXT_QUALIFIED_CYCLES');
  assert.equal(supported.predictionId, 'prediction-1');
  assert.ok(supported.evidence.references.some((item) => item.source === 'PHYSICAL_PREDICTION'));

  const insufficient = new PhysicalRecommendationEngine().evaluate({ model, reasoning: reasoning(), prediction: prediction({ evaluationMetrics: { evaluatedForecastCount: 2 } }) });
  assert.equal(insufficient.recommendationState, 'NO_ACTION_REQUIRED');
  const incompatible = new PhysicalRecommendationEngine().evaluate({ model, reasoning: reasoning(), prediction: prediction({ target: { measure: 'OEE' } }) });
  assert.equal(incompatible.recommendationState, 'NO_ACTION_REQUIRED');
});

test('insufficient evidence, inactivity, and lost then recovered communication remain distinct', () => {
  const insufficient = new PhysicalRecommendationEngine().evaluate({ model, reasoning: reasoning('INSUFFICIENT_EVIDENCE', 'r-insuff'), prediction: null });
  assert.equal(insufficient.recommendationState, 'INSUFFICIENT_EVIDENCE');
  assert.equal(insufficient.action, 'CONTINUE_ACQUISITION');

  const inactive = new PhysicalRecommendationEngine().evaluate({ model, reasoning: reasoning('INACTIVE', 'r-inactive', { activityState: 'INACTIVE' }), prediction: null });
  assert.equal(inactive.recommendationState, 'INACTIVE');
  assert.equal(inactive.action, 'NONE');

  const engine = new PhysicalRecommendationEngine();
  const lost = engine.evaluate({ model, reasoning: reasoning('COMMUNICATION_LOST', 'r-lost', { communicationState: 'COMMUNICATION_LOST' }), prediction: null });
  const recovered = engine.evaluate({ model, reasoning: reasoning('NORMAL', 'r-recovered'), prediction: null });
  assert.equal(lost.action, 'VERIFY_CONNECTIVITY');
  assert.equal(lost.recommendationState, 'COMMUNICATION_LOST');
  assert.equal(recovered.recommendationState, 'NO_ACTION_REQUIRED');
});

test('equivalent heartbeat context is deduplicated and output is traceable and non-actuating', () => {
  const input = { model, reasoning: reasoning(), prediction: prediction() };
  const engine = new PhysicalRecommendationEngine({ now: () => '2026-12-18T00:00:00.000Z' });
  const result = engine.evaluate(input);
  assert.equal(engine.evaluate(input), null);
  assert.equal(result.contractVersion, 'CPSLAI1_PHYSICAL_RECOMMENDATION_V1');
  assert.equal(result.cpsId, 'cpslai1');
  assert.equal(result.outputTopic, 'acsm/cpslai1/recommendation');
  assert.equal(result.modelVersion, model.modelVersion);
  assert.equal(result.reasoningId, 'reason-1');
  assert.equal(result.predictionId, 'prediction-1');
  assert.ok(result.recommendationId);
  assert.equal(result.timestamp, '2026-12-18T00:00:00.000Z');
  assert.equal(result.requiresHumanReview, false);
  assert.doesNotMatch(JSON.stringify(result), /cpslai1\/cmd|physicalCommand|governableAction/);
});
