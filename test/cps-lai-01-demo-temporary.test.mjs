import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMessage } from '../services/cps-lai-01-persistence/src/contracts.js';
import { deriveProductionEdge, normalizeMessage } from '../services/cps-lai-01-persistence/src/normalize.js';
import { INPUT_TOPICS, normalizeOeePayload } from '../services/cps-lai-01-cognitive/contracts.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const flowPath = path.join(root, 'node-red', 'lai', 'flows', 'cps-lai-01-demo-temporary.json');
const flow = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
const byId = new Map(flow.map((node) => [node.id, node]));
const controller = byId.get('cpslai1_demo_temp_controller');
const snapshot = byId.get('cpslai1_demo_temp_snapshot');
const contextSource = fs.readFileSync(path.join(root, 'context', 'CPSContext.js'), 'utf8');
const dashboardSource = fs.readFileSync(path.join(root, 'components', 'CPSDashboard.js'), 'utf8');
const lifecycleSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'cpsLifecycleMqtt.mjs'), 'utf8');
const operationModeSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'cpsOperationMode.mjs'), 'utf8');
const presentationSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'cpsStatusPresentation.mjs'), 'utf8');
const apiCatalogSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'apiCatalog.mjs'), 'utf8');
const plugRouteSource = fs.readFileSync(path.join(root, 'app', 'api', 'acsm', 'plug', 'route.js'), 'utf8');
const playRouteSource = fs.readFileSync(path.join(root, 'app', 'api', 'acsm', 'play', 'route.js'), 'utf8');
const plugHandlerSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'plugPostHandler.mjs'), 'utf8');
const ppuBuilderSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'ppuEventBuilder.mjs'), 'utf8');
const operationalHealthSource = fs.readFileSync(path.join(root, 'lib', 'acsm', 'cpsOperationalHealth.mjs'), 'utf8');
const operationalEmulatorPath = path.join(root, 'node-red', 'lai', 'flows', 'cps-lai-01-synthetic-emulator.json');
const operationalEmulator = JSON.parse(fs.readFileSync(operationalEmulatorPath, 'utf8'));
const opcuaAdapter = JSON.parse(fs.readFileSync(path.join(root, 'node-red', 'lai', 'flows', 'cps-lai-01-opcua-mqtt.json'), 'utf8'));
const mqttSmoke = JSON.parse(fs.readFileSync(path.join(root, 'node-red', 'lai', 'flows', 'cps-lai-01-mqtt-smoke.json'), 'utf8'));

function context() {
  const values = new Map();
  return { values, get: (key) => values.get(key), set: (key, value) => values.set(key, value) };
}

function invoke(node, msg, state) {
  const nodeApi = { status() {} };
  return new Function('msg', 'flow', 'node', node.func)(msg, state, nodeApi);
}

function command(state, payload, at) {
  return invoke(controller, { payload, _demoNowMs: at }, state);
}

function startScenario(scenario, at = 1000) {
  const state = context();
  command(state, { command: 'reset' }, at - 2);
  command(state, { command: 'select', scenario }, at - 1);
  const trigger = command(state, { command: 'start' }, at);
  return { state, output: invoke(snapshot, trigger, state) };
}

const parse = (message) => JSON.parse(message.payload);

test('isolated disabled tab has one 2000 ms clock and manual-only startup', () => {
  const tab = flow.find((node) => node.type === 'tab');
  assert.equal(tab.label, 'DEMO TEMP — CPS-LAI-01 — ACSM PPU');
  assert.equal(tab.disabled, true);
  const timers = flow.filter((node) => node.type === 'inject' && node.repeat);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].repeat, '2');
  assert.equal(timers[0].once, false);
  const state = context();
  assert.deepEqual(invoke(snapshot, { _demoNowMs: 1000 }, state), [null, null, null, null]);
  command(state, { command: 'select', scenario: 'automatic_running' }, 1000);
  assert.deepEqual(invoke(snapshot, { _demoNowMs: 3000 }, state), [null, null, null, null]);
});

test('flow uses unique local context, core nodes, existing broker and no automatic PPU path', () => {
  assert.equal(new Set(flow.map((node) => node.id)).size, flow.length);
  assert.equal(flow.every((node) => node.id.startsWith('cpslai1_demo_temp_')), true);
  assert.equal(flow.every((node) => ['tab', 'comment', 'inject', 'function', 'debug', 'mqtt out', 'mqtt-broker'].includes(node.type)), true);
  assert.equal(flow.some((node) => /http request|mqtt in|opcua/i.test(node.type)), false);
  const executableText = flow.filter((node) => node.type === 'function').map((node) => node.func).join('\n');
  assert.doesNotMatch(executableText, /global\.(?:get|set)|cpslai1\/ppu|\/api\/.*(?:plug|play|stop|maintenance|return|unplug)/i);
  for (const node of flow.filter((item) => item.type === 'function')) {
    for (const match of node.func.matchAll(/flow\.(?:get|set)\((?:P\+)?['"]([^'"]+)/g)) {
      if (!node.func.includes("const P='cpslai1_demo_temp_';")) assert.match(match[1], /^cpslai1_demo_temp_/);
    }
  }
  const broker = flow.find((node) => node.type === 'mqtt-broker');
  assert.equal(broker.broker, '127.0.0.1');
  assert.equal(broker.port, '1883');
  assert.equal('credentials' in broker, false);
  assert.equal(flow.filter((node) => node.type === 'debug').every((node) => node.active === false), true);
});

test('four publishers use operational topics, QoS 1 and no retained messages', () => {
  const publishers = flow.filter((node) => node.type === 'mqtt out');
  assert.deepEqual(publishers.map((node) => node.topic).sort(), [
    'cpslai1/data', 'cpslai1/health', 'cpslai1/oee', 'cpslai1/status',
  ]);
  assert.equal(publishers.every((node) => node.qos === '1' && node.retain === 'false'), true);
});

for (const [scenario, mode, operationalState, healthState] of [
  ['automatic_running', 'AUTOMATIC', 'RUNNING', 'HEALTHY'],
  ['automatic_stopped', 'AUTOMATIC', 'STOPPED', 'DEGRADED'],
  ['step_maintenance', 'STEP_BY_STEP', 'MAINTENANCE', 'MAINTENANCE'],
  ['manual_stopped', 'MANUAL', 'STOPPED', 'DEGRADED'],
]) {
  test(`${scenario} produces coherent status, Health and current MQTT contracts`, () => {
    const { output } = startScenario(scenario);
    assert.equal(output.length, 4);
    const [data, status, oee, health] = output.map(parse);
    assert.equal(status.operationMode, mode);
    assert.equal(status.operationalState, operationalState);
    assert.equal(health.healthState, healthState);
    assert.equal(health.communication.dataFresh, true);
    assert.equal(data.cpsId, 'cpslai1');
    for (const payload of [data, status, oee, health]) {
      assert.equal(payload.producerComponent, 'CPS_LAI_01_TEMP_DEMO');
      assert.equal(payload.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
    }
    for (const message of output) assert.equal(validateMessage(message.topic, message.payload).ok, true);
    const normalized = normalizeOeePayload(output[2].payload);
    assert.equal(normalized.indicatorsUnavailable, operationalState === 'MAINTENANCE');
  });
}

test('running advances production and normalized OEE equals A × P × Q', () => {
  const { state } = startScenario('automatic_running');
  const before = state.get('cpslai1_demo_temp_totalCount');
  const output = invoke(snapshot, { _demoNowMs: 5000 }, state);
  const oee = parse(output[2]);
  assert.ok(oee.production.totalCount > before);
  for (const key of ['availability', 'performance', 'quality', 'current']) {
    assert.ok(oee.oee[key] >= 0 && oee.oee[key] <= 1);
  }
  assert.equal(oee.oee.current, oee.oee.availability * oee.oee.performance * oee.oee.quality);
  assert.equal(oee.time.plannedProductionTimeMs, oee.time.runTimeMs + oee.time.stoppedTimeMs);
  assert.equal(oee.production.totalCount, oee.production.goodCount + oee.production.rejectCount);
});

test('STOPPED scenarios accrue stop time but never production', () => {
  for (const scenario of ['automatic_stopped', 'manual_stopped']) {
    const { state } = startScenario(scenario);
    const count = state.get('cpslai1_demo_temp_totalCount');
    const stop = state.get('cpslai1_demo_temp_stopMs');
    invoke(snapshot, { _demoNowMs: 5000 }, state);
    assert.equal(state.get('cpslai1_demo_temp_totalCount'), count);
    assert.ok(state.get('cpslai1_demo_temp_stopMs') > stop);
  }
});

test('maintenance excludes elapsed time from planned production and reports partial null OEE', () => {
  const { state } = startScenario('step_maintenance');
  const planned = state.get('cpslai1_demo_temp_plannedMs');
  const count = state.get('cpslai1_demo_temp_totalCount');
  const output = invoke(snapshot, { _demoNowMs: 5000 }, state);
  const oee = parse(output[2]);
  assert.equal(state.get('cpslai1_demo_temp_plannedMs'), planned);
  assert.equal(state.get('cpslai1_demo_temp_totalCount'), count);
  assert.equal(oee.calculationState, 'PARTIAL');
  assert.deepEqual(oee.oee, { current: null, availability: null, performance: null, quality: null });
  assert.ok(oee.time.maintenanceTimeMs > 0);
});

test('scenario transition publishes immediately only while active and does not create another timer', () => {
  const { state } = startScenario('automatic_running');
  const trigger = command(state, { command: 'select', scenario: 'manual_stopped' }, 1500);
  assert.equal(trigger._demoCause, 'SCENARIO_TRANSITION');
  assert.equal(parse(invoke(snapshot, trigger, state)[1]).operationMode, 'MANUAL');
  assert.equal(flow.filter((node) => node.type === 'inject' && node.repeat).length, 1);
});

test('STOP blocks later ticks; RESET blocks ticks and restores the seed state', () => {
  const { state } = startScenario('automatic_running');
  command(state, { command: 'stop' }, 1500);
  assert.deepEqual(invoke(snapshot, { _demoNowMs: 3000 }, state), [null, null, null, null]);
  command(state, { command: 'start' }, 4000);
  invoke(snapshot, { _demoNowMs: 6000 }, state);
  command(state, { command: 'reset' }, 7000);
  assert.equal(state.get('cpslai1_demo_temp_active'), false);
  assert.equal(state.get('cpslai1_demo_temp_totalCount'), 270);
  assert.equal(state.get('cpslai1_demo_temp_plannedMs'), 600000);
  assert.deepEqual(invoke(snapshot, { _demoNowMs: 9000 }, state), [null, null, null, null]);
});

test('the temporary delivery does not alter or depend on the operational emulator flow', () => {
  const operationalPath = path.join(root, 'node-red', 'lai', 'flows', 'cps-lai-01-synthetic-emulator.json');
  const operational = JSON.parse(fs.readFileSync(operationalPath, 'utf8'));
  const operationalIds = new Set(operational.map((node) => node.id));
  assert.equal(flow.some((node) => operationalIds.has(node.id)), false);
  assert.equal(flow.some((node) => node.z && operationalIds.has(node.z)), false);
});

test('periodicity is exactly 2000 ms', () => {
  const clock = byId.get('cpslai1_demo_temp_tick');
  assert.equal(Number(clock.repeat) * 1000, 2000);
});

test('manual START is the only command that activates publication', () => {
  const state = context();
  for (const scenario of ['automatic_running', 'automatic_stopped', 'step_maintenance', 'manual_stopped']) {
    command(state, { command: 'select', scenario }, 1000);
    assert.notEqual(state.get('cpslai1_demo_temp_active'), true);
  }
  command(state, { command: 'start' }, 1001);
  assert.equal(state.get('cpslai1_demo_temp_active'), true);
});

test('RESET restores all documented counters and timing fields', () => {
  const { state } = startScenario('automatic_running');
  invoke(snapshot, { _demoNowMs: 9000 }, state);
  command(state, { command: 'reset' }, 10000);
  assert.deepEqual({
    planned: state.get('cpslai1_demo_temp_plannedMs'),
    run: state.get('cpslai1_demo_temp_runMs'),
    stop: state.get('cpslai1_demo_temp_stopMs'),
    maintenance: state.get('cpslai1_demo_temp_maintenanceMs'),
    total: state.get('cpslai1_demo_temp_totalCount'),
    good: state.get('cpslai1_demo_temp_goodCount'),
    reject: state.get('cpslai1_demo_temp_rejectCount'),
  }, { planned: 600000, run: 570000, stop: 30000, maintenance: 0, total: 270, good: 267, reject: 3 });
});

test('Health is operational, distinct from OEE, and keeps communication healthy while stopped', () => {
  const { output } = startScenario('automatic_stopped');
  const oee = parse(output[2]);
  const health = parse(output[3]);
  assert.equal(health.healthType, 'OPERATIONAL_HEALTH');
  assert.equal(health.communication.state, 'CONNECTED');
  assert.notEqual(health.score, oee.oee.current);
});

test('every emitted message carries demonstrative provenance', () => {
  const { output } = startScenario('automatic_running');
  for (const message of output) {
    const payload = parse(message);
    assert.equal(payload.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
    assert.equal(payload.producerComponent, 'CPS_LAI_01_TEMP_DEMO');
  }
});

test('all emitted topics pass the live persistence contract validators', () => {
  for (const scenario of ['automatic_running', 'automatic_stopped', 'step_maintenance', 'manual_stopped']) {
    const { output } = startScenario(scenario);
    for (const message of output) assert.deepEqual(validateMessage(message.topic, message.payload).errors, undefined);
  }
});

test('CPS identity and operation contracts stay canonical and separate from PPU lifecycle', () => {
  const expected = {
    automatic_running: ['AUTOMATIC', 'RUNNING'],
    automatic_stopped: ['AUTOMATIC', 'STOPPED'],
    step_maintenance: ['STEP_BY_STEP', 'MAINTENANCE'],
    manual_stopped: ['MANUAL', 'STOPPED'],
  };
  for (const [scenario, [mode, state]] of Object.entries(expected)) {
    const { output } = startScenario(scenario);
    for (const message of output) {
      const payload = parse(message);
      assert.equal(payload.cpsId, 'cpslai1');
      assert.equal('lifecyclePhase' in payload, false);
    }
    const data = parse(output[0]);
    const status = parse(output[1]);
    assert.equal(data.cpsName, 'DistributionConveyorStationLAI');
    assert.equal(status.operationMode, mode);
    assert.equal(status.operationalState, state);
    assert.equal(status.operationModeEvidence.evidenceStatus, 'DEMONSTRATION_SELECTION');
    assert.equal(status.operationalStateEvidence.evidenceStatus, 'DEMONSTRATION_SELECTION');
  }
});

test('disabling the tab leaves no startup, shutdown or external side-effect hook', () => {
  const tab = byId.get('cpslai1_demo_temp_tab');
  assert.equal(tab.disabled, true);
  assert.equal(flow.filter((node) => node.type === 'function').every((node) => !node.initialize && !node.finalize), true);
  assert.equal(flow.filter((node) => node.type === 'inject').every((node) => node.once !== true), true);
});

test('Analytics-required OEE and Health display fields are present and normalized', () => {
  const { output } = startScenario('automatic_running');
  const oee = parse(output[2]);
  const health = parse(output[3]);
  assert.equal(oee.calculationState, 'OPERATIONAL_OEE_PROXY');
  for (const field of ['current', 'availability', 'performance', 'quality']) {
    assert.equal(Number.isFinite(oee.oee[field]), true);
    assert.ok(oee.oee[field] >= 0 && oee.oee[field] <= 1);
  }
  for (const field of ['plannedProductionTimeMs', 'runTimeMs', 'stoppedTimeMs', 'stopTimeMs', 'maintenanceTimeMs']) {
    assert.equal(Number.isFinite(oee.time[field]), true);
  }
  for (const field of ['totalCount', 'completedCycles', 'goodCount', 'rejectCount', 'averageCycleTimeMs']) {
    assert.equal(Number.isFinite(oee.production[field]), true);
  }
  assert.equal(Number.isFinite(health.score), true);
  assert.equal(typeof health.healthState, 'string');
  assert.equal(health.healthType, 'OPERATIONAL_HEALTH');
  assert.equal(health.communication.dataFresh, true);
});

test('Analytics audit tracks the exact dashboard field paths and current CPS-LAI-01 OEE gate', () => {
  for (const label of ['OEE', 'Availability', 'Performance', 'Quality']) {
    assert.match(dashboardSource, new RegExp(`label: '${label}'`));
  }
  for (const path of ['cps.health.score', 'cps.health.label', 'cps.health.lastUpdate']) {
    assert.ok(dashboardSource.includes(`'${path}'`));
  }
  assert.match(contextSource, /calculationState \|\| ''\)\.toUpperCase\(\) !== 'OPERATIONAL_OEE_PROXY'/);
  assert.match(contextSource, /if \(!isCpsInPlay\(owner\)\) return false;/);
  assert.match(contextSource, /\['current', 'availability', 'performance', 'quality'\]\.every/);
});

test('maintenance preserves the Analytics contract by reporting unavailable metrics instead of fabricated cards', () => {
  const { output } = startScenario('step_maintenance');
  const oee = parse(output[2]);
  assert.equal(oee.calculationState, 'PARTIAL');
  assert.deepEqual(oee.oee, { current: null, availability: null, performance: null, quality: null });
  assert.match(oee.note, /no new operational OEE/i);
});

test('ACSM lifecycle contract is lowercase plug/play/unplug and owned outside the demo flow', () => {
  assert.match(lifecycleSource, /new Set\(\[\s*'plug',\s*'play',\s*'unplug'/);
  assert.match(lifecycleSource, /source: 'ACSM'/);
  assert.match(lifecycleSource, /String\(phase \|\| ''\)\.trim\(\)\.toLowerCase\(\)/);
  const executable = flow.filter((node) => node.type === 'function').map((node) => node.func).join('\n');
  assert.doesNotMatch(executable, /lifecyclePhase|acsm\/cpslai1\/lifecycle/);
});

test('ACSM physical operation mode contract is uppercase and distinct from operational state', () => {
  for (const mode of ['INIT', 'MANUAL', 'STEP_BY_STEP', 'AUTOMATIC', 'UNKNOWN']) {
    assert.ok(operationModeSource.includes(`'${mode}'`));
  }
  assert.match(operationModeSource, /operationalData:[\s\S]*operationMode/);
  assert.match(presentationSource, /normalizeOperationalState/);
  assert.match(presentationSource, /normalizePhysicalOperationMode/);
});

test('ACSM models Stop, Maintenance and Return without inventing canonical lifecycle phases', () => {
  assert.match(apiCatalogSource, /stop:[\s\S]*lifecycle phase remains Play/);
  assert.match(apiCatalogSource, /maintenance:[\s\S]*no consolidated phase service currently exists/);
  assert.match(apiCatalogSource, /return:[\s\S]*returning the CPS directly to Play/);
  assert.doesNotMatch(lifecycleSource, /'stop'|'maintenance'|'return'/);
  assert.match(contextSource, /operationalState: 'stopped',[\s\S]*lifecyclePhase: 'play'/);
  assert.match(contextSource, /operationalState: 'unplugged',[\s\S]*lifecyclePhase: 'unplug'/);
});

test('existing Plug API owns Plug/Unplug transitions and governance outbox preparation', () => {
  assert.match(plugRouteSource, /export async function GET/);
  assert.match(plugRouteSource, /export async function POST/);
  assert.match(plugHandlerSource, /normalizedPhase === 'plug'/);
  assert.match(plugHandlerSource, /createGovernanceProfileForPlug/);
  assert.match(plugHandlerSource, /enqueuePpuOutboxEvent/);
  assert.match(plugHandlerSource, /\['unplug', 'unplugged'\]/);
});

test('Play facade is a snapshot API while governed Play and Stop use existing ACSM controls', () => {
  assert.match(playRouteSource, /getPlayState/);
  assert.match(playRouteSource, /updatePlaySnapshot/);
  assert.match(contextSource, /\/play-gate/);
  assert.match(contextSource, /publishLifecycleCommand\(governedCps, 'play'\)/);
  assert.match(contextSource, /publishLifecycleCommand\(cps, 'stop'\)/);
  assert.match(contextSource, /const cmdTopic = joinTopic\(cps\.topic, COMMAND_TOPIC_SUFFIX\)/);
});

test('PPU event mechanism preserves actor, human decision, correlation and evidence', () => {
  for (const field of ['operation', 'result', 'actor', 'humanDecision', 'correlationId', 'evidence']) {
    assert.match(ppuBuilderSource, new RegExp(`\\b${field}\\b`));
  }
  assert.match(ppuBuilderSource, /operation: 'PLUG'/);
  assert.match(ppuBuilderSource, /result: 'REQUESTED'/);
  assert.match(ppuBuilderSource, /type: 'HUMAN'/);
});

test('temporary flow cannot invoke any existing PPU API, command, ACK, event or lifecycle topic', () => {
  const executable = flow.filter((node) => node.type !== 'comment' && node.type !== 'tab');
  const text = JSON.stringify(executable);
  for (const forbidden of [
    '/api/acsm/plug', '/api/acsm/play', '/api/governance', 'cpslai1/cmd', 'cpslai1/ack',
    'cpslai1/ppu/events', 'acsm/cpslai1/lifecycle', 'acsm1/lifecycle/unplug_request',
    'acsm1/lifecycle/update_functions',
  ]) assert.equal(text.includes(forbidden), false, `forbidden PPU integration in demo: ${forbidden}`);
  assert.equal(flow.some((node) => node.type === 'http request'), false);
});

test('demonstration Health matches the ACSM operational Health derivation exactly', () => {
  const expected = {
    automatic_running: [100, 'HEALTHY', 'AUTOMATIC', 'RUNNING'],
    automatic_stopped: [70, 'DEGRADED', 'AUTOMATIC', 'STOPPED'],
    step_maintenance: [60, 'MAINTENANCE', 'STEP_BY_STEP', 'MAINTENANCE'],
    manual_stopped: [70, 'DEGRADED', 'MANUAL', 'STOPPED'],
  };
  for (const [scenario, [score, state, mode, operationalState]] of Object.entries(expected)) {
    const health = parse(startScenario(scenario).output[3]);
    assert.equal(health.score, score);
    assert.equal(health.health, score);
    assert.equal(health.current, score);
    assert.equal(health.healthState, state);
    assert.equal(health.state, state);
    assert.equal(health.evidence.operationMode, mode);
    assert.equal(health.evidence.operationalState, operationalState);
  }
  for (const contract of [
    "RUNNING: { health: 100, healthState: 'HEALTHY' }",
    "STOPPED: { health: 70, healthState: 'DEGRADED' }",
    "MAINTENANCE: { health: 60, healthState: 'MAINTENANCE' }",
  ]) assert.ok(operationalHealthSource.includes(contract));
});

test('OEE and Health use their distinct contract scales and aliases', () => {
  const { output } = startScenario('automatic_running');
  const oee = parse(output[2]);
  const health = parse(output[3]);
  assert.ok(Object.values(oee.oee).every((value) => value >= 0 && value <= 1));
  assert.ok(health.score >= 0 && health.score <= 100);
  assert.equal(health.health, health.current);
  assert.equal(health.current, health.score);
  assert.equal(oee.oee.current, oee.oee.availability * oee.oee.performance * oee.oee.quality);
});

test('persistence keeps the complete demonstrative payload and its provenance', () => {
  const { output } = startScenario('automatic_running');
  for (const message of output) {
    const normalized = normalizeMessage({
      topic: message.topic,
      payload: message.payload,
      receivedAt: new Date('2026-01-01T00:00:02.000Z'),
      qos: 1,
      retain: false,
    });
    assert.equal(normalized.record.payload.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
    assert.equal(normalized.record.payload.producerComponent, 'CPS_LAI_01_TEMP_DEMO');
    assert.equal(JSON.parse(normalized.record.rawPayloadText).evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
  }
});

test('demonstration OEE passes the persistence guard without claiming physical evidence', () => {
  for (const scenario of ['automatic_running', 'automatic_stopped', 'step_maintenance', 'manual_stopped']) {
    const oeeMessage = startScenario(scenario).output[2];
    const payload = parse(oeeMessage);
    assert.doesNotMatch(payload.calculationState, /SYNTHETIC/i);
    assert.doesNotMatch(payload.evidenceStatus, /SYNTHETIC/i);
    assert.equal(payload.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
    assert.equal(validateMessage(oeeMessage.topic, oeeMessage.payload).ok, true);
  }
});

test('synthetic telemetry cannot create a persistence physical production edge', () => {
  const edge = deriveProductionEdge({
    previousValue: false,
    previousTimestamp: new Date('2026-01-01T00:00:00.000Z'),
    sample: {
      signalKey: 'PieceAtExit', valueBool: true, isFresh: true,
      evidenceStatus: 'SYNTHETIC_FOR_SCREENSHOT',
      sourceTimestamp: new Date('2026-01-01T00:00:02.000Z'),
      sampleTimestamp: new Date('2026-01-01T00:00:02.000Z'),
      receivedAt: new Date('2026-01-01T00:00:02.100Z'), tag: 'demo',
    },
  });
  assert.equal(edge, null);
});

test('cognitive service consumes OEE/status/data but not the independent Health topic', () => {
  assert.deepEqual([...INPUT_TOPICS], [
    'cpslai1/oee', 'cpslai1/status', 'cpslai1/data', 'cpslai1/intervention',
  ]);
  assert.equal(INPUT_TOPICS.includes('cpslai1/health'), false);
});

test('cognitive normalization retains demo provenance in raw input but not in projected provenance', () => {
  const oee = parse(startScenario('automatic_running').output[2]);
  const normalized = normalizeOeePayload(oee);
  assert.equal(normalized.raw.evidenceOrigin, 'DEMONSTRATION_SYNTHETIC');
  assert.equal(normalized.raw.producerComponent, 'CPS_LAI_01_TEMP_DEMO');
  assert.equal('evidenceOrigin' in normalized.provenance, false);
  assert.equal('producerComponent' in normalized.provenance, false);
  assert.equal(normalized.provenance.evidenceStatus, 'DEMONSTRATION_DERIVED_OPERATIONAL_OEE');
});

test('known Node-RED producers that can collide with the demo are inventoried', () => {
  const operationalTopics = new Set(['cpslai1/data', 'cpslai1/status', 'cpslai1/oee', 'cpslai1/health']);
  const emulatorTopics = operationalEmulator
    .filter((node) => node.type === 'mqtt out' && operationalTopics.has(node.topic))
    .map((node) => node.topic).sort();
  assert.deepEqual(emulatorTopics, [...operationalTopics].sort());

  const adapterText = JSON.stringify(opcuaAdapter);
  for (const topic of ['cpslai1/data', 'cpslai1/status', 'cpslai1/health']) assert.ok(adapterText.includes(topic));
  assert.match(adapterText, /birthTopic/);
  assert.match(adapterText, /willTopic/);

  const smokeFunctions = mqttSmoke.filter((node) => node.type === 'function').map((node) => node.func).join('\n');
  assert.match(smokeFunctions, /MQTT_BASE_TOPIC/);
  assert.match(smokeFunctions, /\/data/);
});

test('known competing Node-RED flows have no automatic telemetry inject while disabled', () => {
  assert.equal(operationalEmulator.find((node) => node.type === 'tab').disabled, true);
  assert.equal(opcuaAdapter.find((node) => node.type === 'tab').disabled, true);
  assert.equal(mqttSmoke.filter((node) => node.type === 'inject').every((node) => !node.repeat && node.once === false), true);
});

test('ACSM status handling no longer publishes a competing CPS-LAI-01 Health', () => {
  assert.doesNotMatch(contextSource, /publishCpsOperationalHealth\(/);
  assert.match(contextSource, /validateCpsLai1PhysicalHealth\(/);
  assert.match(operationalHealthSource, /client\.publish\(topic, JSON\.stringify\(payload\), \{ qos: 1, retain: true \}\)/);
  const demoHealth = flow.find((node) => node.type === 'mqtt out' && node.topic === 'cpslai1/health');
  assert.equal(demoHealth.retain, 'false');
});
