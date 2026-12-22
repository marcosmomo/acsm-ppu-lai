import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const loadFlow = (name) => JSON.parse(readFileSync(new URL(`../node-red/lai/flows/${name}`, import.meta.url), 'utf8'));

const executeRepair = (node, payload, cacheKey) => {
  const values = new Map([[cacheKey, {}]]);
  const flow = { get: (key) => values.get(key), set: (key, value) => values.set(key, value) };
  const output = Function('msg', 'flow', node.func)({ payload }, flow);
  return { output, cache: values.get(cacheKey) };
};

const sample = (browseName, value) => ({
  browseName,
  nodeId: `ns=3;s="${browseName}"`,
  value,
  dataType: 'Boolean',
  statusCode: 'Good',
  available: true,
  collectedAt: '2026-12-22T12:00:00.000Z',
});

test('CPS-LAI-02 consolidated batch preserves each qualified marker identity', () => {
  const nodes = loadFlow('cps-lai-02-operational-physical-v1.json');
  const processor = nodes.find((node) => node.id === 'cpslai2_sensorv2_process');
  const repair = nodes.find((node) => node.id === 'cpslai2_mode_cache_identity_fix');
  assert.deepEqual(processor.wires, [['cpslai2_mode_cache_identity_fix']]);
  const samples = [sample('GCT_0', false), sample('sys_man', false), sample('sys_sup', true), sample('sys_man2', false)];
  const { output, cache } = executeRepair(repair, { batchId: 'b2', requestedAt: samples[0].collectedAt, samples }, 'cpslai2_samples');
  assert.ok(output);
  assert.equal(cache.GCT_0.nodeId, 'ns=3;s="GCT_0"');
  assert.equal(cache.sys_man.nodeId, 'ns=3;s="sys_man"');
  assert.equal(cache.sys_sup.nodeId, 'ns=3;s="sys_sup"');
  assert.equal(cache.sys_sup.value, true);
  assert.equal(cache.sys_man2.nodeId, 'ns=3;s="sys_man2"');
});

test('CPS-LAI-03 consolidated batch preserves each qualified marker identity', () => {
  const nodes = loadFlow('cps-lai-03-operational-physical-v1.json');
  const processor = nodes.find((node) => node.id === 'cpslai3_sensorv1_process');
  const repair = nodes.find((node) => node.id === 'cpslai3_mode_cache_identity_fix');
  assert.deepEqual(processor.wires, [['cpslai3_mode_cache_identity_fix']]);
  const samples = [sample('GCT_0', false), sample('sys_man', false), sample('sys_sup', true), sample('sys_man2', false)];
  const { output, cache } = executeRepair(repair, { batchId: 'b3', requestedAt: samples[0].collectedAt, samples }, 'cpslai3_mode_samples');
  assert.ok(output);
  for (const entry of samples) assert.equal(cache[entry.browseName].nodeId, entry.nodeId);
  assert.equal(cache.sys_sup.value, true);
  assert.equal(cache.sys_sup.semanticMappingStatus, 'PHYSICALLY_VALIDATED_MODE_MARKER');
  assert.equal(cache.GCT_0.semanticMappingStatus, 'PHYSICALLY_VALIDATED_INIT_MARKER');
});
