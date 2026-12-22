import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = new URL('../node-red/lai/flows/cpslai-operational-runtime-candidate.json', import.meta.url);
const nodes = JSON.parse(readFileSync(file, 'utf8'));
const byId = new Map(nodes.map(node => [node.id, node]));

for (const spec of [
  { cps:'cpslai2', interval:'1', endpoint:'opc.tcp://192.168.1.20:4840', count:19, required:['G2BG2','G1BG1','G1BG2','G1BG3','G1BP1'] },
  { cps:'cpslai3', interval:'0.5', endpoint:'opc.tcp://192.168.1.30:4840', count:17, required:['G1BG1','G1BG2','G1BG3','G1BG4','B1BG1','B1BG2','B1BG3','iResultValue','G1KF1_A1','G1MB1','G1MB2','G1MB3','xSlideFull'] },
]) {
  test(`${spec.cps} is an enabled, automatic and independent operational adapter`, () => {
    const tab=byId.get(`oper_${spec.cps}_tab`);
    assert.equal(tab.disabled,false);
    assert.equal(byId.get(`oper_${spec.cps}_tick`).repeat,spec.interval);
    assert.equal(byId.get(`oper_${spec.cps}_init`).once,true);
    assert.equal(byId.get(`oper_${spec.cps}_watchdog`).repeat,'1');
    const engine=byId.get(`oper_${spec.cps}_engine`);
    assert.deepEqual(engine.libs,[{var:'physicalEngine',module:'cpslai-physical-oee-health-v2'}]);
    assert.equal(byId.get(`oper_${spec.cps}_watchdog`).topic,`watchdog/${spec.cps}`);
  });

  test(`${spec.cps} preserves its complete qualified read-only binding`, () => {
    const builder=byId.get(`oper_${spec.cps}_build_read`);
    assert.equal((builder.func.match(/"nodeId"/g)||[]).length,spec.count);
    for(const tag of spec.required)assert.match(builder.func,new RegExp(tag));
    assert.match(builder.func,/one request|inflight/i);
    assert.match(builder.func,/BATCH_TIMEOUT_AUTO_RECOVERY/);
    const client=byId.get(`oper_${spec.cps}_opcua`);
    assert.equal(client.action,'readmultiple');
    assert.doesNotMatch(JSON.stringify(nodes.filter(n=>n.z===`oper_${spec.cps}_tab`)).toLowerCase(),/"action":"(?:write|call|method)"/);
    const endpoint=byId.get(client.endpoint);
    assert.equal(endpoint.endpoint,spec.endpoint);
  });

  test(`${spec.cps} is the only canonical publisher for its four operational topics`, () => {
    for(const kind of ['data','status','oee','health']){
      const publishers=nodes.filter(n=>n.type==='mqtt out'&&n.topic===`${spec.cps}/${kind}`&&byId.get(n.z)?.disabled!==true);
      assert.equal(publishers.length,1,`${spec.cps}/${kind}`);
      assert.equal(publishers[0].broker,'acsm_mqtt_broker');
      assert.equal(publishers[0].retain,'false');
    }
    assert.equal(nodes.some(n=>n.type==='mqtt out'&&String(n.topic||'').startsWith(`${spec.cps}/physical/`)),false);
  });
}

test('all legacy and duplicate tabs were removed without modifying CPS-LAI-01', () => {
  const forbidden=new Set(['CPS-02-AdapterV2','CPS-03-AdapterV2','CPS-LAI-02 | Operational Physical V1','CPS-LAI-03 | Operational Physical V1','CPS-LAI-02/03 | Physical OEE and Health V1']);
  assert.equal(nodes.some(n=>n.type==='tab'&&forbidden.has(n.label)),false);
  assert.equal(byId.get('c1a4b733ad3484b6')?.label,'CPS-01-AdapterV2');
  assert.equal(byId.get('c1a4b733ad3484b6')?.disabled,false);
});

test('every operational function parses and all local wires resolve', () => {
  for(const node of nodes.filter(n=>n.type==='function'&&String(n.id).startsWith('oper_')))
    assert.doesNotThrow(()=>new Function('msg','flow','node','env','physicalEngine',node.func),node.name);
  for(const node of nodes.filter(n=>String(n.id).startsWith('oper_')))
    for(const target of (node.wires||[]).flat())assert.ok(byId.has(target),`${node.id} -> ${target}`);
});
