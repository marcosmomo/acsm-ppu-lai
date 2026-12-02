import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzeHistory } from '../services/cps-lai-01-cognitive/temporalCognitiveAnalysis.js';

const root = new URL('../', import.meta.url);
const compose = readFileSync(new URL('docker-compose.yml', root), 'utf8');
const flow = JSON.parse(readFileSync(new URL('node-red/lai/flows/cps-lai-01-synthetic-emulator.json', root), 'utf8'));
const byId = new Map(flow.map((node) => [node.id, node]));

test('normal runtime keeps the CPS-LAI-01 cognitive subscriber explicitly opt-in', () => {
  assert.match(compose, /^  cps-lai-01-cognitive:\s*$/m);
  assert.match(compose, /CPSLAI1_COGNITIVE_ENABLED: "\$\{CPSLAI1_COGNITIVE_ENABLED:-false\}"/);
  assert.match(compose, /MQTT_URL: mqtt:\/\/acsm-mosquitto:1883/);
  assert.match(compose, /COGNITIVE_OBSERVATION_WINDOW_MS: "3000"/);
  assert.match(compose, /context: \.\/services\/cps-lai-01-cognitive/);
  assert.match(compose, /container_name: acsm-cps-lai-01-cognitive/);
});

test('operational emulator retains nine manual controls, 250 ms clock and 3 second normal cycle', () => {
  const controls = flow.filter((node) => node.type === 'inject' && node.id.startsWith('cpslai1_synthetic_start_'));
  assert.equal(controls.length, 8);
  assert.ok(byId.get('cpslai1_synthetic_stop'));
  const clock = byId.get('cpslai1_synthetic_tick');
  assert.equal(clock.repeat, '0.25');
  assert.equal(clock.once, false);
  assert.match(byId.get('cpslai1_synthetic_generator').func, /normal:\{cycle:3000,/);
});

test('emulator uses a snapshot publication gate and reaches all four operational MQTT outputs', () => {
  const tabId = byId.get('cpslai1_synthetic_tab').id;
  assert.deepEqual(flow.filter((node) => node.z === tabId && node.type === 'delay'), []);
  const snapshot = byId.get('cpslai1_synthetic_snapshot');
  const gate = byId.get('cpslai1_synthetic_publish_gate');
  assert.ok(gate);
  assert.match(gate.name, /2000 ms/);
  assert.match(gate.func, /INTERVAL_MS=2000/);
  assert.equal(snapshot.wires.slice(0, 3).every((wires) => wires.includes(gate.id)), true);
  assert.deepEqual(gate.wires, [['cpslai1_operational_contract_adapter']]);
  const adapter = byId.get('cpslai1_operational_contract_adapter');
  assert.deepEqual(adapter.wires.flat(), [
    'cpslai1_synthetic_mqtt_data',
    'cpslai1_synthetic_mqtt_status',
    'cpslai1_synthetic_mqtt_oee',
    'cpslai1_synthetic_mqtt_events',
  ]);
  assert.deepEqual(adapter.wires.flat().map((id) => byId.get(id).topic), [
    'cpslai1/data', 'cpslai1/status', 'cpslai1/oee', 'cpslai1/health',
  ]);
  for (const id of adapter.wires.flat()) {
    const output = byId.get(id);
    assert.equal(output.qos, '1');
    assert.equal(output.broker, 'cpslai1_synthetic_mqtt_broker');
  }
});

test('saved consolidated flow does not masquerade as the operational emulator', () => {
  const consolidated = JSON.parse(readFileSync(new URL('node-red/flows/node-red-lai-2026-10-11.sanitized.json', root), 'utf8'));
  assert.equal(consolidated.some((node) => node.id === 'cpslai1_synthetic_tab'), false);
});

test('cognitive temporal analysis becomes ready with 2 second OEE publications and unchanged thresholds', () => {
  const base = Date.parse('2026-10-20T12:00:00.000Z');
  const oee = Array.from({ length: 7 }, (_, index) => ({
    schemaVersion: '1.0',
    cpsId: 'cpslai1',
    timestamp: new Date(base + index * 2000).toISOString(),
    calculationState: 'OPERATIONAL_OEE_PROXY',
    evidenceStatus: 'SENSOR_DERIVED_OPERATIONAL_OEE',
    source: 'NODE_RED_OPERATIONAL_EMULATOR',
    oee: { availability: 0.9, performance: 0.75, quality: 1, current: 0.675 },
    production: { totalCount: index + 1, lastCycleTimeMs: 2020 },
    reference: { cycleTimeMs: 2020, evidenceStatus: 'EXPERIMENTAL_REFERENCE_PROVISIONAL' },
    performance: { formula: 'referenceCycleTimeMs * totalCount / runTimeMs' },
    quality: { type: 'ASSUMED_CONFORMING_OUTPUT', productQualityValidated: false, evidenceStatus: 'NO_VALIDATED_REJECT_SIGNAL' },
  }));
  const result = analyzeHistory({ oee }, { minimumSamples: 5, bucketMs: 3000 });
  assert.equal(result.learning.ready, true);
  assert.equal(result.learning.sampleCount, 5);
  assert.equal(result.evidence.window.durationMs, 12000);
  assert.equal(result.evidence.window.medianIntervalMs, 2000);
});
