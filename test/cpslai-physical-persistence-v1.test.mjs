import test from 'node:test';
import assert from 'node:assert/strict';
import { mapMessage as map2, TOPICS as topics2 } from '../services/cps-lai-02-mongodb/src/index.js';
import { contract as contract3 } from '../services/cps-lai-03-mongodb/src/index.js';

const batch = cpsId => ({ cpsId, eventType:'BATCH_SNAPSHOT', batchId:'same-batch', experimentId:`${cpsId}-trial`, collectedAt:'2026-12-21T12:00:00.000Z', samples:[{browseName:'sensor',value:true,statusCode:'Good'}] });

test('runtime physical batches are mapped idempotently outside operational_records', () => {
  const topic='cpslai2/physical/batch';
  const first=map2('physical',{topic,payload:batch('cpslai2')});
  const retry=map2('physical',{topic,payload:batch('cpslai2')});
  assert.equal(first._id,retry._id);
  assert.equal(first.evidenceOrigin,'PHYSICAL_OPCUA');
  assert.deepEqual(topics2.physical,[topic]);
  assert.equal(topics2.operational.includes(topic),false);
});

test('CPS-LAI-03 physical topics stay separated and derive repeatable raw IDs', () => {
  const topic='cpslai3/physical/batch';
  const first=contract3.mapMessage('physical',{topic,payload:batch('cpslai3')});
  const retry=contract3.mapMessage('physical',{topic,payload:batch('cpslai3')});
  assert.equal(first._id,retry._id);
  assert.equal(contract3.physicalTopics.includes(topic),true);
  assert.equal(contract3.topics.operational.includes(topic),false);
  assert.equal(contract3.topics.operational.includes('cpslai3/physical/oee'),true);
});

test('wrong CPS and unsupported physical event are rejected', () => {
  assert.throws(() => map2('physical',{topic:'cpslai2/physical/batch',payload:batch('cpslai3')}),/cps_id_mismatch/);
  assert.throws(() => contract3.mapMessage('physical',{topic:'cpslai3/physical/batch',payload:{...batch('cpslai3'),eventType:'UNKNOWN'}}),/unsupported_physical_event/);
});
