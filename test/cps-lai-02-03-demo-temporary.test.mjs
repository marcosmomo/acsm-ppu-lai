import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCpsSyntheticIndicator } from '../lib/acsm/cpsLai3SyntheticIndicators.mjs';
import { MANAGED_CPS_BY_ACSM, CPS_DISPLAY_NAME_BY_ID } from '../lib/acsm/config.js';
import { getCpsLai2PhysicalOperationMode } from '../lib/acsm/cpsTelemetry.mjs';
import { deriveCpsLai3PhysicalOperationMode } from '../lib/acsm/cpsLai3OperationMode.mjs';
import {
  getOperationalStateForPresentation,
  operationalStateCardClass,
} from '../lib/acsm/cpsStatusPresentation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const specs = [
  {
    id: 'cpslai2', num: '02', station: 'JoiningStationLAI',
    tab: 'DEMO TEMP — CPS-LAI-02 — JOINING', producer: 'CPS_LAI_02_TEMP_DEMO',
    seed: { total: 135, good: 132, reject: 3 }, cycle: 5000,
  },
  {
    id: 'cpslai3', num: '03', station: 'SortingStationLAI',
    tab: 'DEMO TEMP — CPS-LAI-03 — SORTING', producer: 'CPS_LAI_03_TEMP_DEMO',
    seed: { total: 118, good: 115, reject: 3 }, cycle: 5500,
  },
];

const load = (spec) => {
  const file = path.join(root, 'node-red', 'lai', 'flows', `cps-lai-${spec.num}-demo-temporary.json`);
  const flow = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...spec, file, flow, byId: new Map(flow.map(node => [node.id, node])) };
};
const fixtures = specs.map(load);
const context = () => {
  const values = new Map();
  return { values, get: key => values.get(key), set: (key, value) => values.set(key, value) };
};
const invoke = (node, msg, state) =>
  new Function('msg', 'flow', 'node', node.func)(msg, state, { status() {} });
const parse = message => JSON.parse(message.payload);
const command = (fixture, state, payload, at) =>
  invoke(fixture.byId.get(`${fixture.id}_demo_temp_controller`), { payload, _demoNowMs: at }, state);
const completeContracts = (fixture, output, state) => {
  const completed = [...output];
  for (const [index, suffix] of [[1, 'status_contract'], [4, 'synthetic_oee_contract'], [5, 'synthetic_health_contract']]) {
    completed[index] = invoke(fixture.byId.get(`${fixture.id}_demo_temp_${suffix}`), completed[index], state);
  }
  return completed;
};
const startScenario = (fixture, scenario, at = 1000) => {
  const state = context();
  command(fixture, state, { command: 'reset' }, at - 2);
  command(fixture, state, { command: 'select', scenario }, at - 1);
  const trigger = command(fixture, state, { command: 'start' }, at);
  const output = completeContracts(
    fixture,
    invoke(fixture.byId.get(`${fixture.id}_demo_temp_snapshot`), trigger, state),
    state
  );
  return { state, output };
};

for (const fixture of fixtures) {
  test(`${fixture.id}: disabled, manual controls have no schedule, and exactly one 2000 ms clock exists`, () => {
    const tab = fixture.flow.find(node => node.type === 'tab');
    assert.equal(tab.label, fixture.tab);
    assert.equal(tab.disabled, true);
    const controls = fixture.flow.filter(node =>
      node.type === 'inject' && node.id !== `${fixture.id}_demo_temp_tick`
    );
    assert.equal(controls.length, 7);
    assert.equal(controls.every(node => node.repeat === '' && node.once === false), true);
    const clocks = fixture.flow.filter(node => node.type === 'inject' && node.repeat);
    assert.equal(clocks.length, 1);
    assert.equal(clocks[0].repeat, '2');
    assert.equal(clocks[0].once, false);
  });

  test(`${fixture.id}: only manual START activates continuous snapshots`, () => {
    const state = context();
    const snapshot = fixture.byId.get(`${fixture.id}_demo_temp_snapshot`);
    assert.deepEqual(invoke(snapshot, { _demoNowMs: 1000 }, state), [null, null, null, null, null, null]);
    command(fixture, state, { command: 'select', scenario: 'automatic_running' }, 1100);
    assert.deepEqual(invoke(snapshot, { _demoNowMs: 3000 }, state), [null, null, null, null, null, null]);
    command(fixture, state, { command: 'start' }, 3100);
    assert.equal(invoke(snapshot, { _demoNowMs: 5100 }, state).filter(Boolean).length, 6);
    assert.equal(invoke(snapshot, { _demoNowMs: 7100 }, state).filter(Boolean).length, 6);
  });

  for (const [scenario, mode, operationalState] of [
    ['automatic_running', 'AUTOMATIC', 'RUNNING'],
    ['automatic_stopped', 'AUTOMATIC', 'STOPPED'],
    ['step_maintenance', 'STEP_BY_STEP', 'MAINTENANCE'],
    ['manual_stopped', 'MANUAL', 'STOPPED'],
  ]) {
    test(`${fixture.id}: ${scenario} has coherent identity, state, OEE and Health`, () => {
      const { output } = startScenario(fixture, scenario);
      assert.equal(output.length, 6);
      const [data, status, oee, health, syntheticOee, syntheticHealth] = output.map(parse);
      for (const payload of [data, status, oee, health, syntheticOee, syntheticHealth]) {
        assert.equal(payload.cpsId, fixture.id);
        assert.equal(payload.producerComponent, fixture.producer);
        assert.equal(payload.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
        assert.equal('lifecyclePhase' in payload, false);
      }
      assert.equal(data.cpsName, fixture.station);
      assert.equal(status.operationMode, mode);
      assert.equal(status.operationalState, operationalState);
      assert.equal(status.state, operationalState);
      assert.equal(status.status, operationalState);
      assert.equal(status.ts, status.timestamp);
      assert.equal(status.physicalValidation, false);
      assert.equal(data.evidence.demonstration.physicalValidation, false);
      if (operationalState === 'MAINTENANCE') {
        assert.equal(oee.calculationState, 'PARTIAL');
        assert.deepEqual(oee.oee, { current: null, availability: null, performance: null, quality: null });
        assert.equal(syntheticOee.calculationState, 'NOT_COMPUTED');
      } else {
        assert.equal(oee.calculationState, 'OPERATIONAL_OEE_PROXY');
        assert.equal(oee.oee.current, oee.oee.availability * oee.oee.performance * oee.oee.quality);
        assert.ok(Object.values(oee.oee).every(value => value >= 0 && value <= 1));
        assert.equal(syntheticOee.calculationState, 'SYNTHETIC');
        assert.equal(syntheticOee.oee.current, oee.oee.current * 100);
      }
      assert.equal(health.communication.dataFresh, true);
      assert.ok(health.score >= 0 && health.score <= 100);
      assert.ok(normalizeCpsSyntheticIndicator('oee', syntheticOee, 1000, 10000, fixture.id));
      assert.ok(normalizeCpsSyntheticIndicator('health', syntheticHealth, 1000, 10000, fixture.id));
      assert.equal(syntheticOee.currentMode, mode);
      assert.equal(syntheticHealth.currentMode, mode);
      assert.equal(syntheticOee.physicalValidation, false);
      assert.equal(syntheticHealth.physicalValidation, false);
    });
  }

  test(`${fixture.id}: STOP blocks all outputs and RESET restores only local seed counters`, () => {
    const { state } = startScenario(fixture, 'automatic_running');
    const snapshot = fixture.byId.get(`${fixture.id}_demo_temp_snapshot`);
    invoke(snapshot, { _demoNowMs: 7000 }, state);
    command(fixture, state, { command: 'stop' }, 8000);
    assert.deepEqual(invoke(snapshot, { _demoNowMs: 9000 }, state), [null, null, null, null, null, null]);
    command(fixture, state, { command: 'reset' }, 10000);
    const prefix = `${fixture.id}_demo_temp_`;
    assert.equal(state.get(prefix + 'active'), false);
    assert.equal(state.get(prefix + 'totalCount'), fixture.seed.total);
    assert.equal(state.get(prefix + 'goodCount'), fixture.seed.good);
    assert.equal(state.get(prefix + 'rejectCount'), fixture.seed.reject);
    assert.equal(state.get(prefix + 'plannedMs'), 600000);
  });

  test(`${fixture.id}: stopped and maintenance never increase production`, () => {
    for (const scenario of ['automatic_stopped', 'step_maintenance', 'manual_stopped']) {
      const { state } = startScenario(fixture, scenario);
      const prefix = `${fixture.id}_demo_temp_`;
      const before = state.get(prefix + 'totalCount');
      invoke(fixture.byId.get(prefix + 'snapshot'), { _demoNowMs: 7000 }, state);
      assert.equal(state.get(prefix + 'totalCount'), before);
    }
  });

  test(`${fixture.id}: scenario changes publish immediately without adding timers`, () => {
    const { state } = startScenario(fixture, 'automatic_running');
    const trigger = command(fixture, state, { command: 'select', scenario: 'manual_stopped' }, 1500);
    assert.equal(trigger._demoCause, 'SCENARIO_TRANSITION');
    const output = invoke(fixture.byId.get(`${fixture.id}_demo_temp_snapshot`), trigger, state);
    assert.equal(parse(output[1]).operationMode, 'MANUAL');
    assert.equal(fixture.flow.filter(node => node.type === 'inject' && node.repeat).length, 1);
  });

  test(`${fixture.id}: exact operational and established synthetic topics are non-retained`, () => {
    const topics = fixture.flow.filter(node => node.type === 'mqtt out').map(node => node.topic).sort();
    assert.deepEqual(topics, [
      `${fixture.id}/data`, `${fixture.id}/health`, `${fixture.id}/oee`, `${fixture.id}/status`,
      `${fixture.id}/synthetic-health`, `${fixture.id}/synthetic-oee`,
    ].sort());
    assert.equal(fixture.flow.filter(node => node.type === 'mqtt out')
      .every(node => node.qos === '1' && node.retain === 'false'), true);
  });

  test(`${fixture.id}: no PPU automation, OPC UA nodes, physical marker claims or foreign CPS references`, () => {
    const executable = fixture.flow.filter(node => !['comment', 'tab'].includes(node.type));
    const text = JSON.stringify(executable);
    assert.equal(fixture.flow.some(node => /opcua|http request|mqtt in/i.test(node.type)), false);
    assert.doesNotMatch(text, /\/api\/|\/cmd|\/ack|ppu\/events|lifecyclePhase/);
    assert.doesNotMatch(text, /sys_man|sys_sup|sys_man2|GCT_0|ns=\d+;/);
    assert.equal(text.includes('cpslai1'), false);
    assert.equal(text.includes(fixture.id === 'cpslai2' ? 'cpslai3' : 'cpslai2'), false);
  });

  test(`${fixture.id}: identifiers and local context are unique`, () => {
    assert.equal(new Set(fixture.flow.map(node => node.id)).size, fixture.flow.length);
    assert.equal(fixture.flow.every(node => node.id.startsWith(`${fixture.id}_demo_temp_`)), true);
    const functions = fixture.flow.filter(node => node.type === 'function').map(node => node.func).join('\n');
    assert.doesNotMatch(functions, /global\.(?:get|set)/);
    assert.match(functions, new RegExp(`const P='${fixture.id}_demo_temp_'`));
    const ids = new Set(fixture.flow.map(node => node.id));
    for (const node of fixture.flow) {
      for (const targets of node.wires || []) {
        for (const target of targets) assert.equal(ids.has(target), true, `missing wire target ${target}`);
      }
      if (node.type === 'mqtt out') assert.equal(ids.has(node.broker), true, `missing broker ${node.broker}`);
    }
  });
}

test('CPS-LAI-02 and CPS-LAI-03 flows are mutually independent and do not reuse CPS-LAI-01 IDs', () => {
  const allIds = fixtures.flatMap(fixture => fixture.flow.map(node => node.id));
  assert.equal(new Set(allIds).size, allIds.length);
  assert.equal(allIds.some(id => id.startsWith('cpslai1_')), false);
  const brokers = fixtures.map(fixture => fixture.flow.find(node => node.type === 'mqtt-broker'));
  assert.equal(brokers.every(node => node.broker === '127.0.0.1' && node.port === '1883'), true);
  assert.equal(new Set(brokers.map(node => node.clientid)).size, 2);
});

test('AAS and ACSM catalog recognize both stations and their operational topics', () => {
  assert.deepEqual(MANAGED_CPS_BY_ACSM.acsm1, ['cpslai1', 'cpslai2', 'cpslai3']);
  for (const fixture of fixtures) {
    const aasText = fs.readFileSync(path.join(root, 'cps-defs', `cps-lai-${fixture.num}-aas-acsm-compatible-revised.json`), 'utf8');
    assert.ok(aasText.includes(`"value": "${fixture.id}"`));
    for (const suffix of ['data', 'status', 'oee', 'health']) {
      assert.ok(aasText.includes(`"value": "${fixture.id}/${suffix}"`));
    }
    assert.ok(CPS_DISPLAY_NAME_BY_ID[fixture.id]);
  }
});

test('current ACSM display contract incompatibilities are detected instead of hidden', () => {
  const contextSource = fs.readFileSync(path.join(root, 'context', 'CPSContext.js'), 'utf8');
  const playSource = fs.readFileSync(path.join(root, 'components', 'PlayFase.js'), 'utf8');
  assert.match(contextSource, /'cpslai2\/synthetic-oee': 'oee'/);
  assert.match(contextSource, /'cpslai3\/synthetic-health': 'health'/);
  assert.match(contextSource, /if \(healthOwnerId === 'cpslai2' \|\| healthOwnerId === 'cpslai3'\) return;/);
  assert.match(playSource, /const usesSyntheticIndicators = isCpsLai2 \|\| isCpsLai3;/);
  assert.match(playSource, /syntheticOeePayload\?\.oee\?\.availability/);
});

test('root cause: existing physical-evidence calculators reject DEMO data and emit MODE_UNKNOWN_OR_INVALID_TELEMETRY', () => {
  for (const fixture of fixtures) {
    const existingPath = path.join(root, 'node-red', 'lai', 'flows', `cps-lai-${fixture.num}-synthetic-oee-health.json`);
    const existing = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
    const calculator = existing.find(node => node.type === 'function' && /evidence-gated synthetic OEE/i.test(node.name));
    const { output } = startScenario(fixture, 'automatic_running', Date.now());
    const generated = invoke(calculator, { topic: `${fixture.id}/data`, payload: output[0].payload }, context());
    assert.equal(parse(generated[0]).calculationState, 'NOT_COMPUTED');
    assert.equal(parse(generated[0]).reason, 'MODE_UNKNOWN_OR_INVALID_TELEMETRY');
    assert.equal(parse(generated[1]).reason, 'MODE_UNKNOWN_OR_INVALID_TELEMETRY');
  }
});

test('physical Operation Mode validators legitimately keep synthetic DEMO evidence UNKNOWN', () => {
  const cps2Data = parse(startScenario(fixtures[0], 'automatic_running', Date.now()).output[0]);
  const cps3Data = parse(startScenario(fixtures[1], 'automatic_running', Date.now()).output[0]);
  assert.equal(getCpsLai2PhysicalOperationMode(cps2Data, true), 'UNKNOWN');
  assert.equal(deriveCpsLai3PhysicalOperationMode({
    cpsId: 'cpslai3', evidence: cps3Data, communication: { dataFresh: true },
  }).operationMode, 'UNKNOWN');
  for (const payload of [cps2Data, cps3Data]) {
    assert.equal(payload.evidence.demonstration.physicalValidation, false);
    assert.equal(JSON.stringify(payload).includes('PHYSICALLY_VALIDATED'), false);
  }
});

test('Play Phase presentation gate consequently forces State and card color to unknown', () => {
  for (const [index, fixture] of fixtures.entries()) {
    const data = parse(startScenario(fixture, 'automatic_running', Date.now()).output[0]);
    const cps = { id: fixture.id };
    const state = index === 0
      ? getOperationalStateForPresentation(cps, 'RUNNING', {
          operationMode: getCpsLai2PhysicalOperationMode(data, true), valid: false,
        })
      : getOperationalStateForPresentation(cps, 'RUNNING', {
          modeEvidence: data, communication: { dataFresh: true },
        });
    assert.equal(state, 'unknown');
    assert.match(operationalStateCardClass(state, fixture.id), /status-unknown/);
  }
});

test('each DEMO has its own tab z; a shared z can only result from combined import placement outside these files', () => {
  const tabs = fixtures.map(fixture => fixture.flow.find(node => node.type === 'tab').id);
  assert.equal(new Set(tabs).size, 2);
  fixtures.forEach((fixture, index) => {
    assert.equal(fixture.flow.filter(node => node.type !== 'mqtt-broker' && node.type !== 'tab')
      .every(node => node.z === tabs[index]), true);
  });
});

test('all JSON flow files parse and no existing flow path is part of this delivery', () => {
  for (const fixture of fixtures) assert.doesNotThrow(() => JSON.parse(fs.readFileSync(fixture.file, 'utf8')));
  assert.equal(fixtures.some(fixture => fixture.file.endsWith('cps-lai-01-demo-temporary.json')), false);
});
