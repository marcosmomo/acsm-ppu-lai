import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateSystemAnalytics } from '../lib/acsm/systemAnalyticsCore.mjs';

const mean = (values) => values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length;
const toNumber = (value, fallback = null) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const empty = () => ({ cpsCount: 0, globalOEE: {}, criticalityRanking: [], dominantLosses: [] });
const operations = {
  keepManagedValue: (value) => value || null,
  isKnowledgeEntryInPlay: (entry, registry) => registry[entry.cpsId]?.phase === 'play',
  getLatestPlaySnapshot: (entry) => [...entry.history].reverse().find((item) => item.lifecyclePhase === 'play'),
  buildGlobalCpsMetrics: (store, registry) => Object.values(store.cps)
    .filter((entry) => registry[entry.cpsId]?.phase === 'play')
    .map((entry) => ({ cpsId: entry.cpsId, oee: entry.history.at(-1).oee.oee })),
  emptySystemAnalytics: empty,
  nullableMean: (values) => {
    const valid = values.map(Number).filter(Number.isFinite);
    return valid.length ? mean(valid) : null;
  },
  filterContributionRanking: (items) => items,
  computeCriticalityFromSnapshot: (snapshot) => Number((1 - snapshot.oee.oee).toFixed(4)),
  toNumber,
  normalizeManagedArrayEntries: (items) => items,
  mean,
  classifyGlobalPattern: (oee, cascade, sync) => cascade ? 'propagating_loss_pattern' : sync ? 'desynchronization_pattern' : oee >= 0.85 ? 'stable_high_performance' : 'stable_moderate_performance',
  inferRiskLevel: (oee, predicted, critical, cascade) => cascade || critical >= 0.7 || oee < 0.55 ? 'high' : (predicted ?? oee) < oee || critical >= 0.45 ? 'medium' : 'low',
  normalizeSystemAnalytics: (value) => value,
  nowTs: () => 1_000,
  clampArray: (items, max) => items.slice(-max),
  buildSystemLearning: (history) => ({
    learningState: history.length >= 3 ? 'stable' : 'learning',
    learningPattern: history.length >= 3 ? 'stable_system' : 'insufficient_history',
    globalDriftScore: 0,
    predictedSystemOEE: history.at(-1)?.systemOEE ?? null,
    dominantChronicLoss: null,
    cpsContributionRanking: [], recommendation: null, confidence: 0.6,
    derivedLearning: {}, systemEvidence: {}, learningConsensus: null,
    fleetDriftIndex: 0, fleetAnomalyIndex: 0, stabilityIndex: 1,
    supportingSignals: [], riskDrivers: [], historySummary: { samples: history.length },
  }),
  buildSystemIntelligence: ({ criticalityRanking, predictedGlobalOEE, riskLevel }) => ({
    systemLearningModel: {}, systemEvidence: [], systemCausality: [], criticalityRanking,
    systemAnomaly: {}, systemForecast: { predictedGlobalOEE },
    systemReasoning: { riskLevel, recommendation: 'equivalent recommendation' }, trend: 'stable',
  }),
};

const snapshot = (cpsId, oee, cycleTimeMs) => ({
  cpsId, cpsName: cpsId, lifecyclePhase: 'play',
  oee: { oee, availability: oee, performance: oee, quality: oee },
  operationalData: { cycleTimeMs }, reasoning: { dominantLoss: 'performance' },
});

const run = ({ eligible = true, history = [] } = {}) => {
  const knowledgeStore = {
    cps: {
      cpslai1: { cpsId: 'cpslai1', history: [snapshot('cpslai1', 0.8, 100)] },
      cpslai2: { cpsId: 'cpslai2', history: [snapshot('cpslai2', 0.6, 200)] },
    },
    system: { snapshots: history, learningHistory: [] },
  };
  const registry = {
    cpslai1: { phase: eligible ? 'play' : 'plug' },
    cpslai2: { phase: eligible ? 'play' : 'plug' },
  };
  return { knowledgeStore, registry, result: calculateSystemAnalytics({
    knowledgeStore, registry,
    playStates: { cpslai1: registry.cpslai1.phase, cpslai2: registry.cpslai2.phase },
    oeeState: { cpslai1: 0.8, cpslai2: 0.6 },
    systemHistory: knowledgeStore.system, activeAcsm: { id: 'acsm1' },
    limits: { maxSystemSnapshots: 500, maxSystemLearningHistory: 500 }, operations,
  }) };
};

test('matches the previous formulas for multiple Play CPS and global OEE', () => {
  const { result } = run();
  assert.equal(result.empty, false);
  assert.equal(result.analytics.cpsCount, 2);
  assert.deepEqual(result.analytics.globalOEE, { availability: 0.7, performance: 0.7, quality: 0.7, oee: 0.7 });
  assert.equal(result.analytics.criticalCPS.cpsId, 'cpslai2');
  assert.equal(result.analytics.bottleneck.cpsId, 'cpslai2');
  assert.equal(result.analytics.synchronizationIssue, true);
  assert.equal(result.analytics.riskLevel, 'low');
});

test('uses only history from the same eligible CPS population for prediction', () => {
  const compatible = { participantCpsIds: ['cpslai1', 'cpslai2'], globalOEE: { oee: 0.65 } };
  const incompatible = { participantCpsIds: ['cpslai1'], globalOEE: { oee: 0.1 } };
  const { result } = run({ history: [incompatible, compatible] });
  assert.equal(result.analytics.predictedGlobalOEE, 0.65);
  assert.deepEqual(result.systemHistory.snapshots.at(-1).participantCpsIds, ['cpslai1', 'cpslai2']);
});

test('returns the legacy empty analytics when no CPS is eligible', () => {
  const { result } = run({ eligible: false });
  assert.equal(result.empty, true);
  assert.deepEqual(result.analytics, empty());
});

test('does not mutate knowledge, registry, Play, OEE or history inputs', () => {
  const { knowledgeStore, registry } = run();
  assert.equal(knowledgeStore.system.snapshots.length, 0);
  assert.equal(knowledgeStore.system.learningHistory.length, 0);
  assert.equal(registry.cpslai1.phase, 'play');
  assert.equal(knowledgeStore.cps.cpslai1.history[0].oee.oee, 0.8);
});

test('runs with shared default operations and no functions supplied by React', () => {
  const knowledgeStore = {
    cps: {
      cpslai1: { cpsId: 'cpslai1', history: [snapshot('cpslai1', 0.8, 100)] },
      cpslai2: { cpsId: 'cpslai2', history: [snapshot('cpslai2', 0.6, 200)] },
    },
    system: { snapshots: [], learningHistory: [] },
  };
  const result = calculateSystemAnalytics({
    knowledgeStore,
    registry: {
      cpslai1: { id: 'cpslai1', lifecycle: { phase: 'play' } },
      cpslai2: { id: 'cpslai2', lifecycle: { phase: 'play' } },
    },
    playStates: { cpslai1: 'play', cpslai2: 'play' },
    oeeState: { cpslai1: 0.8, cpslai2: 0.6 },
    systemHistory: knowledgeStore.system,
    activeAcsm: { id: 'acsm1', managedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'] },
  });
  assert.equal(result.analytics.cpsCount, 2);
  assert.equal(result.analytics.globalOEE.oee, 0.7);
  assert.equal(result.analytics.criticalCPS.cpsId, 'cpslai2');
  assert.equal(result.analytics.bottleneck.cpsId, 'cpslai2');
});
