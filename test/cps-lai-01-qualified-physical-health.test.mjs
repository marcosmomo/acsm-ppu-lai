import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { validateCpsLai1PhysicalHealth } from '../lib/acsm/cpsLai1PhysicalHealth.mjs';
import { validateMessage } from '../services/cps-lai-01-persistence/src/contracts.js';
import { normalizeMessage } from '../services/cps-lai-01-persistence/src/normalize.js';

const flowPath = new URL('../node-red/lai/flows/cps-lai-01-adapter-v2-runtime-export-2026-12-16.json', import.meta.url);
const backupPath = new URL('../node-red/lai/flows/cps-lai-01-adapter-v2-runtime-export-2026-12-16.pre-qualified-physical-health-2026-12-17.json', import.meta.url);
const nodes = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
const backupNodes = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
const nodeByName = (name, source = nodes) => source.find((node) => node.name === name);

const compileFunction = (source) => vm.runInNewContext(
  `(function(msg, node, flow, global) {${source}\n})`,
  { Date }
);
const evaluate = compileFunction(nodeByName('Evaluate Qualified Physical Health').func);
const buildPublication = compileFunction(nodeByName('Build Qualified Physical Health Publication').func);

function harness() {
  const flowValues = new Map([['cpslai1_stopped_inactivity_threshold_ms', 5000]]);
  const globalValues = new Map();
  const context = (values) => ({ get: (key) => values.get(key), set: (key, value) => values.set(key, value) });
  const flow = context(flowValues);
  const global = context(globalValues);
  const node = { warn() {} };
  let clock = Date.parse('2026-12-17T12:00:00.000Z');
  const realNow = Date.now;
  Date.now = () => clock;
  const sample = (field, value, advanceMs = 100) => {
    clock += advanceMs;
    const timestamp = new Date(clock).toISOString();
    const latest = globalValues.get('cpslai1_latest') || {};
    latest[field] = { value, timestamp, evidenceStatus: 'FIELD_VALIDATED' };
    globalValues.set('cpslai1_latest', latest);
    globalValues.set('cpslai1_last_update_ms', clock);
    evaluate({ payload: { field, value, timestamp } }, node, flow, global);
    return timestamp;
  };
  return {
    flowValues, globalValues, flow, global, node, sample,
    tick(ms) { clock += ms; },
    build() { return buildPublication({}, node, flow, global); },
    restore() { Date.now = realNow; },
  };
}

test('OEE v3 and OPC UA acquisition nodes are byte-for-byte unchanged as node objects', () => {
  for (const name of [
    'Build CPS/MQTT snapshot',
    'PRODUCTION SUBSCRIBE READ ONLY 100 ms',
    'CPS-LAI-01 OPC UA READ',
    'CONTÍNUO 1 s - DIAGNÓSTICO',
    'Build Production Subscriptions',
    'Derive Production Metrics',
  ]) {
    assert.deepEqual(nodeByName(name), nodeByName(name, backupNodes), name);
  }
  assert.match(nodeByName('Build CPS/MQTT snapshot').func, /schemaVersion !== 3/);
  assert.match(nodeByName('Build CPS/MQTT snapshot').func, /plannedDemandRequired: false/);
  assert.doesNotMatch(nodeByName('Build CPS/MQTT snapshot').func, /CPSLAI1_OEE_DEMAND_CONTEXT/);
  const healthMqtt = nodeByName('MQTT cpslai1/health');
  assert.equal(healthMqtt.broker, 'acsm_mqtt_broker');
  assert.equal(healthMqtt.qos, '1');
  assert.equal(healthMqtt.retain, 'true');
});

test('initialization with current communication but no qualified sequence is unavailable', () => {
  const h = harness();
  try {
    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    const message = h.build();
    const payload = JSON.parse(message.payload);
    assert.equal(payload.score, null);
    assert.equal(payload.healthState, 'INSUFFICIENT_EVIDENCE');
    assert.equal(payload.criteria.counts.evaluated, 0);
  } finally { h.restore(); }
});

test('initialization before the first physical sample is insufficient, not a fabricated failure', () => {
  const h = harness();
  try {
    const payload = JSON.parse(h.build().payload);
    assert.equal(payload.healthState, 'INSUFFICIENT_EVIDENCE');
    assert.equal(payload.score, null);
    assert.equal(payload.communication.dataFresh, false);
  } finally { h.restore(); }
});

test('complete qualified sequence produces one unweighted conforming assessment', () => {
  const h = harness();
  try {
    for (const field of ['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit']) h.sample(field, false);
    h.sample('PieceAtEntry', true);
    h.sample('PieceAtMiddle', true);
    h.sample('PieceAtExit', true);
    const state = h.flowValues.get('cpslai1_health_state');
    assert.equal(state.currentAssessment.score, 100);
    assert.equal(state.currentAssessment.criteria.counts.evaluated, 1);
    assert.deepEqual([...state.currentAssessment.criteria.conforming], ['QUALIFIED_PRODUCTIVE_SEQUENCE']);
    assert.equal(state.currentAssessment.criteria.coverage.ratio, 0.5);

    const evaluationId = state.lastEvaluationId;
    const lastCalculatedAt = state.currentAssessment.calculatedAt;
    h.sample('PieceAtExit', true, 0);
    assert.equal(h.flowValues.get('cpslai1_health_state').lastEvaluationId, evaluationId);
    assert.equal(h.flowValues.get('cpslai1_health_state').currentAssessment.calculatedAt, lastCalculatedAt);
  } finally { h.restore(); }
});

test('incomplete and out-of-order cycles are inconclusive and do not erase last valid Health', () => {
  const h = harness();
  try {
    for (const field of ['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit']) h.sample(field, false);
    h.sample('PieceAtEntry', true); h.sample('PieceAtMiddle', true); h.sample('PieceAtExit', true);
    const valid = h.flowValues.get('cpslai1_health_state').lastValidHealth;
    h.sample('PieceAtEntry', false); h.sample('PieceAtEntry', true);
    h.sample('PieceAtExit', false); h.sample('PieceAtExit', true);
    const state = h.flowValues.get('cpslai1_health_state');
    assert.deepEqual(state.lastValidHealth, valid);
    assert.equal(state.currentAssessment.score, 100);
    assert.ok(state.observations.inconclusiveCycles >= 1);
  } finally { h.restore(); }
});

test('asynchronous slide true/true is observation-only and never adds a penalty', () => {
  const h = harness();
  try {
    h.sample('SlideRetracted', false); h.sample('SlideExtended', false);
    h.sample('SlideRetracted', true, 10); h.sample('SlideExtended', true, 900);
    const state = h.flowValues.get('cpslai1_health_state');
    assert.equal(state.observations.slide.simultaneousTrueObserved, true);
    assert.equal(state.observations.slide.criterionState, 'OBSERVATION_ONLY');
    assert.equal(state.currentAssessment, null);
  } finally { h.restore(); }
});

test('inactivity holds the last value, communication loss publishes null, and recovery resumes', () => {
  const h = harness();
  try {
    for (const field of ['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit']) h.sample(field, false);
    h.sample('PieceAtEntry', true); h.sample('PieceAtMiddle', true); h.sample('PieceAtExit', true);
    h.flowValues.set('cpslai1_last_physical_activity_ms', Date.now());
    let payload = JSON.parse(h.build().payload);
    assert.equal(payload.healthState, 'QUALIFIED_HEALTHY');
    const calculatedAt = payload.calculatedAt;

    h.tick(6000);
    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    payload = JSON.parse(h.build().payload);
    assert.equal(payload.healthState, 'INACTIVE_HOLD');
    assert.equal(payload.score, 100);
    assert.equal(payload.calculatedAt, calculatedAt);

    h.tick(6000);
    payload = JSON.parse(h.build().payload);
    assert.equal(payload.healthState, 'COMMUNICATION_LOST');
    assert.equal(payload.score, null);
    assert.equal(payload.calculatedAt, null);
    assert.equal(payload.lastValidHealth.score, 100);

    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    h.flowValues.set('cpslai1_last_physical_activity_ms', Date.now());
    payload = JSON.parse(h.build().payload);
    assert.equal(payload.healthState, 'QUALIFIED_HEALTHY');
    assert.equal(payload.score, 100);
  } finally { h.restore(); }
});

test('unchanged evidence is not republished before the bounded heartbeat', () => {
  const h = harness();
  try {
    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    assert.ok(h.build());
    h.tick(1000);
    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    assert.equal(h.build(), null);
    h.tick(29_000);
    h.globalValues.set('cpslai1_last_update_ms', Date.now());
    assert.ok(h.build());
  } finally { h.restore(); }
});

const validPayload = (overrides = {}) => ({
  schemaVersion: '1.0', cpsId: 'cpslai1', timestamp: '2026-12-17T12:00:00.000Z',
  calculatedAt: '2026-12-17T11:59:59.000Z', lastEvidenceAt: '2026-12-17T11:59:59.000Z',
  lastValidAt: '2026-12-17T11:59:59.000Z', healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
  producerComponent: 'CPS_LAI_01_NODE_RED_ADAPTER', source: 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE',
  method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1', health: 0, current: 0, score: 0,
  healthState: 'QUALIFIED_DEGRADED', evaluationState: 'ACTIVE', criteria: { counts: { evaluated: 1 } },
  communication: { dataFresh: true }, evidence: { evidenceStatus: 'QUALIFIED_PHYSICAL_EVIDENCE' },
  lastValidHealth: { score: 0 }, ...overrides,
});

test('ACSM accepts qualified zero, rejects operational/synthetic identity, and rejects stale retained data', () => {
  const now = Date.parse('2026-12-17T12:00:05.000Z');
  const accepted = validateCpsLai1PhysicalHealth(validPayload(), { now });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.value.score, 0);

  assert.equal(validateCpsLai1PhysicalHealth(validPayload({ healthType: 'OPERATIONAL_HEALTH' }), { now }).ok, false);
  assert.equal(validateCpsLai1PhysicalHealth(validPayload({ source: 'SYNTHETIC_EMULATOR' }), { now }).ok, false);
  assert.equal(validateCpsLai1PhysicalHealth(validPayload({ timestamp: '2026-12-17T11:59:00.000Z' }), { now }).ok, false);
  assert.equal(validateCpsLai1PhysicalHealth(validPayload({ health: 0, current: null, score: 0 }), { now }).ok, false);
});

test('unavailable physical Health is accepted by ACSM and persistence keeps physical provenance', () => {
  const payload = validPayload({
    health: null, current: null, score: null, healthState: 'COMMUNICATION_LOST',
    evaluationState: 'UNAVAILABLE', calculatedAt: null, communication: { dataFresh: false },
  });
  const now = Date.parse('2026-12-17T12:00:05.000Z');
  assert.equal(validateCpsLai1PhysicalHealth(payload, { now }).ok, true);
  assert.equal(validateMessage('cpslai1/health', payload).ok, true);
  const normalized = normalizeMessage({ topic: 'cpslai1/health', payload, receivedAt: new Date(now) });
  assert.equal(normalized.projection.kind, 'health');
  assert.equal(normalized.projection.healthType, 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH');
  assert.equal(normalized.projection.producerComponent, 'CPS_LAI_01_NODE_RED_ADAPTER');
  assert.equal(normalized.projection.score, null);
  assert.equal(normalized.record.payload.source, 'LOCAL_REAL_TIME_OPC_UA_PHYSICAL_EVIDENCE');
});

test('ACSM source no longer derives or publishes cpslai1 Health from status', () => {
  const source = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /buildCpsOperationalHealth/);
  assert.doesNotMatch(source, /publishCpsOperationalHealth/);
  assert.match(source, /validateCpsLai1PhysicalHealth/);
});
