import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getPhysicalContractState,
  isPhysicalIndicatorContractTopic,
  mergePhysicalIndicatorContract,
  normalizePhysicalIndicatorContract,
} from '../lib/acsm/physicalIndicatorContracts.mjs';

test('physical indicator topics bypass the generic analytics suffix router', () => {
  for (const topic of [
    'cpslai2/physical/data', 'cpslai2/physical/status', 'cpslai2/physical/oee', 'cpslai2/physical/health',
    'cpslai3/physical/data', 'cpslai3/physical/status', 'cpslai3/physical/oee', 'cpslai3/physical/health',
  ]) assert.equal(isPhysicalIndicatorContractTopic(topic), true, topic);
  assert.equal(isPhysicalIndicatorContractTopic('cpslai2/oee'), false);
  assert.equal(isPhysicalIndicatorContractTopic('acsm/global/oee'), false);
});

test('CPS context routes canonical CPS-LAI-02/03 indicators through the qualified physical contract', () => {
  const contextSource = readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  assert.match(contextSource, /\^\(cpslai2\|cpslai3\)\\\/\(\?:physical\\\/\)\?\(data\|status\|oee\|health\)\$/);
});

test('real CPS-LAI-02 status and health contracts use evidence timestamps, not watchdog publication time', () => {
  const now = Date.parse('2026-12-22T12:00:02.000Z');
  const collectedAt = '2026-12-22T12:00:00.000Z';
  const status = normalizePhysicalIndicatorContract('status', {
    cpsId: 'cpslai2', operationalState: 'IDLE', timestamp: '2026-12-22T12:00:01.900Z',
    operationalStateEvidence: { communicationState: 'CONNECTED', acquisitionState: 'GOOD', acquisitionGap: false },
    provenance: { lastCollectedAt: collectedAt },
  }, now);
  const health = normalizePhysicalIndicatorContract('health', {
    cpsId: 'cpslai2', health: 100, healthState: 'INACTIVE_HOLD', timestamp: '2026-12-22T12:00:01.950Z',
    communication: { state: 'CONNECTED', lastBatchAt: collectedAt }, acquisition: { state: 'GOOD' },
    evidence: { evidenceStatus: 'PHYSICAL_OPERATIONAL_PROXY', mechanicalHealthAvailable: false },
  }, now);
  const physical = getPhysicalContractState({ status, health }, now);
  assert.equal(status.physicalEvidenceAt, collectedAt);
  assert.equal(status.publicationTimestamp, '2026-12-22T12:00:01.900Z');
  assert.equal(physical.fresh, true);
  assert.equal(physical.communicationState, 'CONNECTED');
  assert.equal(physical.acquisitionState, 'GOOD');
  assert.equal(physical.operationalState, 'IDLE');
  assert.equal(health.health, 100);
  assert.equal(health.healthState, 'INACTIVE_HOLD');
});

test('real PARTIAL OEE payload retains state, null components, counts and missing inputs', () => {
  const oee = normalizePhysicalIndicatorContract('oee', {
    cpsId: 'cpslai2', calculationState: 'PARTIAL',
    oee: { current: null, availability: null, performance: null, quality: null },
    production: { totalCount: 4, completedSequences: 4, incompleteSequences: 0, indeterminateSequences: 0, averageCycleTimeMs: 8746.5 },
    componentStatus: { availability: 'NOT_AVAILABLE', performance: 'NOT_AVAILABLE', quality: 'NOT_AVAILABLE' },
    missingInputs: ['PLANNED_PRODUCTION_TIME', 'IDEAL_CYCLE_TIME', 'INDEPENDENT_QUALITY_EVIDENCE'],
    provenance: { lastCollectedAt: '2026-12-22T12:00:00.000Z' }, timestamp: '2026-12-22T12:00:01.000Z',
  }, Date.parse('2026-12-22T12:00:01.000Z'));
  assert.equal(oee.calculationState, 'PARTIAL');
  assert.deepEqual(oee.oee, { current: null, availability: null, performance: null, quality: null });
  assert.equal(oee.production.completedSequences, 4);
  assert.equal(oee.production.averageCycleTimeMs, 8746.5);
  assert.deepEqual(oee.missingInputs, ['PLANNED_PRODUCTION_TIME', 'IDEAL_CYCLE_TIME', 'INDEPENDENT_QUALITY_EVIDENCE']);
});

test('IDLE never supplies an operation mode and old physical evidence becomes stale despite fresh publication', () => {
  const now = Date.parse('2026-12-22T12:00:10.000Z');
  const status = normalizePhysicalIndicatorContract('status', {
    cpsId: 'cpslai3', operationalState: 'IDLE', timestamp: '2026-12-22T12:00:09.900Z',
    operationalStateEvidence: { communicationState: 'CONNECTED', acquisitionState: 'GOOD' },
    provenance: { lastCollectedAt: '2026-12-22T12:00:00.000Z' },
  }, now);
  const physical = getPhysicalContractState({ status }, now);
  assert.equal(physical.fresh, false);
  assert.equal(physical.communicationState, 'STALE');
  assert.equal(physical.operationalState, 'IDLE');
});

test('interleaved real MQTT envelopes compose cumulatively in every arrival order', () => {
  const collectedAt = '2026-12-22T12:00:00.000Z';
  const now = Date.parse('2026-12-22T12:00:02.000Z');
  const envelopes = {
    data: { cpsId: 'cpslai2', communicationState: 'CONNECTED', acquisitionState: 'GOOD', operationalState: 'IDLE', collectedAt, timestamp: '2026-12-22T12:00:01.700Z' },
    status: { cpsId: 'cpslai2', operationalState: 'IDLE', operationalStateEvidence: { communicationState: 'CONNECTED', acquisitionState: 'GOOD', acquisitionGap: false }, provenance: { lastCollectedAt: collectedAt }, timestamp: '2026-12-22T12:00:01.800Z' },
    oee: { cpsId: 'cpslai2', calculationState: 'PARTIAL', oee: { current: null, availability: null, performance: null, quality: null }, componentStatus: { availability: 'NOT_AVAILABLE', performance: 'NOT_AVAILABLE', quality: 'NOT_AVAILABLE' }, missingInputs: ['PLANNED_TIME', 'IDEAL_CYCLE', 'QUALITY_EVIDENCE'], production: { totalCount: 4, completedSequences: 4, incompleteSequences: 0, indeterminateSequences: 0, averageCycleTimeMs: 8746.5 }, provenance: { lastCollectedAt: collectedAt }, timestamp: '2026-12-22T12:00:01.900Z' },
    health: { cpsId: 'cpslai2', health: 100, healthState: 'INACTIVE_HOLD', communication: { state: 'CONNECTED', lastBatchAt: collectedAt }, acquisition: { state: 'GOOD' }, evidence: { evidenceStatus: 'PHYSICAL_OPERATIONAL_PROXY', mechanicalHealthAvailable: false }, timestamp: '2026-12-22T12:00:01.950Z' },
  };
  const permutations = (items) => items.length ? items.flatMap((item, i) => permutations(items.filter((_, index) => index !== i)).map((tail) => [item, ...tail])) : [[]];
  for (const order of permutations(Object.keys(envelopes))) {
    let monitoring = {};
    for (const kind of order) monitoring = mergePhysicalIndicatorContract(monitoring, kind, envelopes[kind], now);
    const state = getPhysicalContractState(monitoring, now);
    assert.deepEqual(Object.keys(monitoring).filter((key) => envelopes[key]).sort(), ['data', 'health', 'oee', 'status']);
    assert.equal(state.operationalState, 'IDLE');
    assert.equal(state.communicationState, 'CONNECTED');
    assert.equal(state.acquisitionState, 'GOOD');
    assert.equal(monitoring.oee.calculationState, 'PARTIAL');
    assert.deepEqual(monitoring.oee.missingInputs, envelopes.oee.missingInputs);
    assert.deepEqual(monitoring.oee.production, envelopes.oee.production);
    assert.equal(monitoring.health.health, 100);
    assert.equal(monitoring.health.healthState, 'INACTIVE_HOLD');
  }
});

test('sparse same-contract updates do not erase previously valid fields', () => {
  const now = Date.parse('2026-12-22T12:00:02.000Z');
  let monitoring = {};
  monitoring = mergePhysicalIndicatorContract(monitoring, 'status', {
    cpsId: 'cpslai3', operationalState: 'IDLE', operationalStateEvidence: { communicationState: 'CONNECTED', acquisitionState: 'GOOD' }, provenance: { lastCollectedAt: '2026-12-22T12:00:00.000Z' },
  }, now);
  monitoring = mergePhysicalIndicatorContract(monitoring, 'status', { cpsId: 'cpslai3', timestamp: '2026-12-22T12:00:01.900Z' }, now);
  monitoring = mergePhysicalIndicatorContract(monitoring, 'oee', {
    cpsId: 'cpslai3', calculationState: 'PARTIAL', oee: { current: null }, missingInputs: ['IDEAL_CYCLE'], production: { completedSequences: 2 },
  }, now);
  monitoring = mergePhysicalIndicatorContract(monitoring, 'oee', { cpsId: 'cpslai3', oee: { availability: null } }, now);
  assert.equal(monitoring.status.operationalState, 'IDLE');
  assert.equal(monitoring.status.operationalStateEvidence.communicationState, 'CONNECTED');
  assert.equal(monitoring.oee.calculationState, 'PARTIAL');
  assert.equal(monitoring.oee.oee.current, null);
  assert.deepEqual(monitoring.oee.missingInputs, ['IDEAL_CYCLE']);
  assert.deepEqual(monitoring.oee.production, { completedSequences: 2 });
});


test('Operational OEE snapshot replaces previous calculation metadata', async () => {

  const { mergePhysicalIndicatorContract: merge } =
    await import('../lib/acsm/physicalIndicatorContracts.mjs');

  const at = Date.UTC(2026, 11, 22, 10, 0, 0);

  const first = {
    cpsId: 'cpslai2',
    timestamp: new Date(at).toISOString(),
    provenance: {
      lastCollectedAt: new Date(at).toISOString()
    },
    operationalOee: {
      calculationType: 'OPERATIONAL_OEE_PROXY',
      calculationState: 'OPERATIONAL_OEE_PROXY',
      oee: {
        current: 0.6,
        availability: 0.8,
        performance: 0.75,
        quality: 1
      },
      timing: {
        productiveTimeMs: 8000
      }
    }
  };

  const state = merge({}, 'oee', first, at);

  const next = {
    ...first,
    timestamp: new Date(at + 1000).toISOString(),
    operationalOee: {
      calculationType: 'OPERATIONAL_OEE_PROXY',
      calculationState: 'INSUFFICIENT_ACQUISITION',
      oee: {
        current: null,
        availability: null,
        performance: null,
        quality: null
      }
    }
  };

  const result = merge(state, 'oee', next, at + 1000);

  assert.deepEqual(
    result.oee.operationalOee,
    next.operationalOee
  );

  assert.equal(
    result.oee.operationalOee.timing,
    undefined
  );
});

test('Operational OEE does not resurrect missing qualified snapshot', async () => {

  const { mergePhysicalIndicatorContract: merge } =
    await import('../lib/acsm/physicalIndicatorContracts.mjs');

  const at = Date.UTC(2026, 11, 22, 10, 0, 0);
  const timestamp = new Date(at).toISOString();

  const state = merge({}, 'oee', {
    cpsId: 'cpslai2',
    timestamp,
    provenance: { lastCollectedAt: timestamp },
    operationalOee: {
      calculationType: 'OPERATIONAL_OEE_PROXY',
      oee: { current: 0.6 }
    }
  }, at);

  const result = merge(state, 'oee', {
    cpsId: 'cpslai2',
    timestamp: new Date(at + 1000).toISOString(),
    provenance: { lastCollectedAt: timestamp },
    calculationState: 'PARTIAL',
    oee: { current: null }
  }, at + 1000);

  assert.equal(
    result.oee.operationalOee,
    undefined
  );

  assert.equal(result.oee.oee.current, null);
});

test('Qualified Health snapshot replaces previous assessment', async () => {

  const { mergePhysicalIndicatorContract: merge } =
    await import('../lib/acsm/physicalIndicatorContracts.mjs');

  const at = Date.UTC(2026, 11, 22, 10, 0, 0);
  const timestamp = new Date(at).toISOString();

  const first = {
    cpsId: 'cpslai3',
    timestamp,
    healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
    method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
    health: 100,
    score: 100,
    healthState: 'QUALIFIED_HEALTHY',
    communication: {
      state: 'CONNECTED',
      lastBatchAt: timestamp
    },
    acquisition: { state: 'GOOD' },
    criteria: {
      coverage: { ratio: 0.5 }
    }
  };

  const state = merge({}, 'health', first, at);

  const next = {
    ...first,
    timestamp: new Date(at + 1000).toISOString(),
    health: null,
    score: null,
    healthState: 'COMMUNICATION_LOST',
    communication: {
      state: 'COMMUNICATION_LOST',
      lastBatchAt: timestamp
    },
    acquisition: {
      state: 'COMMUNICATION_LOST'
    }
  };

  delete next.criteria;

  const result = merge(state, 'health', next, at + 1000);

  assert.equal(result.health.health, null);
  assert.equal(result.health.score, null);
  assert.equal(result.health.criteria, undefined);

  assert.equal(
    result.communicationState,
    'COMMUNICATION_LOST'
  );
});

test('Physical contract rejects older publication for same evidence', async () => {

  const { mergePhysicalIndicatorContract: merge } =
    await import('../lib/acsm/physicalIndicatorContracts.mjs');

  const at = Date.UTC(2026, 11, 22, 10, 0, 0);
  const timestamp = new Date(at).toISOString();

  const first = {
    cpsId: 'cpslai2',
    timestamp: new Date(at + 2000).toISOString(),
    provenance: { lastCollectedAt: timestamp },
    operationalOee: {
      calculationType: 'OPERATIONAL_OEE_PROXY',
      oee: { current: null }
    }
  };

  const state = merge({}, 'oee', first, at + 2000);

  const older = {
    ...first,
    timestamp: new Date(at + 1000).toISOString(),
    operationalOee: {
      calculationType: 'OPERATIONAL_OEE_PROXY',
      oee: { current: 0.6 }
    }
  };

  const result = merge(state, 'oee', older, at + 3000);

  assert.strictEqual(result, state);

  assert.equal(
    result.oee.operationalOee.oee.current,
    null
  );
});

test('Latest watchdog publication overrides older connected status', async () => {

  const { mergePhysicalIndicatorContract: merge } =
    await import('../lib/acsm/physicalIndicatorContracts.mjs');

  const at = Date.UTC(2026, 11, 22, 10, 0, 0);
  const timestamp = new Date(at).toISOString();

  const state = merge({}, 'status', {
    cpsId: 'cpslai3',
    timestamp,
    provenance: { lastCollectedAt: timestamp },
    operationalStateEvidence: {
      communicationState: 'CONNECTED',
      acquisitionState: 'GOOD'
    }
  }, at);

  const result = merge(state, 'health', {
    cpsId: 'cpslai3',
    timestamp: new Date(at + 1000).toISOString(),
    healthType: 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',
    method: 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',
    health: null,
    communication: {
      state: 'COMMUNICATION_LOST',
      lastBatchAt: timestamp
    },
    acquisition: {
      state: 'COMMUNICATION_LOST'
    }
  }, at + 1000);

  assert.equal(result.fresh, false);

  assert.equal(
    result.communicationState,
    'COMMUNICATION_LOST'
  );

  assert.equal(
    result.acquisitionState,
    'COMMUNICATION_LOST'
  );
});
