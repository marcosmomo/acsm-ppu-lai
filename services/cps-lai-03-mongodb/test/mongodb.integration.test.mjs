import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateConfig } from '../src/config.js';
import { COLLECTIONS, GOVERNANCE_ACTION, TOPICS, createIngestion, initialize, mapMessage, prepareAdapters, storeIdempotent } from '../src/index.js';

test('CPS-LAI-03 persists five catalogs idempotently and recovers its spool', async () => {
  const database=`cpslai3_db_test_${Date.now()}_${process.pid}`;
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'cpslai3-mongodb-'));
  const config=validateConfig(loadConfig({MONGODB_URI:'mongodb://127.0.0.1:27017',MONGODB_DATABASE:database}),{test:true});
  let mongo;
  try {
    assert.equal(GOVERNANCE_ACTION,'ADJUST_SORTING_THRESHOLD');
    assert.deepEqual(Object.values(prepareAdapters(config).enabled),[false,false,false,false]);
    assert.deepEqual(TOPICS.operational,['cpslai3/data','cpslai3/status','cpslai3/health','cpslai3/sensordata','cpslai3/oee']);
    mongo=await initialize(config);const timestamp='2026-10-25T12:00:00.000Z';
    const operational=mapMessage('operational',{topic:'cpslai3/data',payload:{cpsId:'cpslai3',timestamp,evidenceOrigin:'SYNTHETIC_TEST',physicalValidation:false}});
    assert.equal((await storeIdempotent(mongo.db,'operational_records',operational)).created,true);
    assert.equal((await storeIdempotent(mongo.db,'operational_records',operational)).created,false);
    const cognitive=mapMessage('cognitive',{topic:'acsm/cpslai3/learning',payload:{cpsId:'cpslai3',timestamp,knowledgeId:'test-cognitive',learning:{ready:true},reasoning:{state:'available'},prediction:{state:'generated'},recommendation:{state:'generated'},evidenceWindow:{sampleCount:3,minimumSamples:3},evidence:{syntheticTest:true},sourceMetadata:{evidenceOrigin:'SYNTHETIC_TEST',physicalValidation:false}}});
    await storeIdempotent(mongo.db,'cognitive_knowledge',cognitive);
    await storeIdempotent(mongo.db,'ppu_events',mapMessage('ppu',{topic:'cpslai3/ppu/events',payload:{cpsId:'cpslai3',eventId:'test-ppu',operation:'PLAY',result:'FAILED',occurredAt:timestamp,correlationId:'test-correlation',commandId:'test-command',evidence:{syntheticTest:true}}}));
    await storeIdempotent(mongo.db,'hcm_episodes',mapMessage('hcm_episode',{topic:'hcm/cpslai3/episode',payload:{cpsId:'cpslai3',episodeId:'test-episode',status:'open',trigger:'synthetic_test',startedAt:timestamp,updatedAt:timestamp,knowledgeIds:['test-hcm-knowledge'],ppuEventIds:['test-ppu'],events:[],decisions:[]}}));
    await storeIdempotent(mongo.db,'hcm_knowledge',mapMessage('hcm_knowledge',{topic:'hcm/cpslai3/knowledge',payload:{cpsId:'cpslai3',knowledgeId:'test-hcm-knowledge',source:'synthetic_test',createdAt:timestamp,episodeId:'test-episode',originalKnowledge:{syntheticTest:true}}}));
    const pending=path.join(directory,'pending.jsonl'),dead=path.join(directory,'dead.jsonl');const first=new PersistentSpool(pending,dead);const recovery={cpsId:'cpslai3',timestamp:'2026-10-25T12:00:01.000Z',evidenceOrigin:'SYNTHETIC_TEST',physicalValidation:false};const mapped=mapMessage('operational',{topic:'cpslai3/status',payload:recovery,receivedAt:'2026-10-25T12:00:02.000Z'});await first.enqueue({topic:'cpslai3/status',payload:recovery,receivedAt:'2026-10-25T12:00:02.000Z',dedupeKey:mapped.dedupeKey});const reopened=new PersistentSpool(pending,dead);await createIngestion({kind:'operational',collection:'operational_records',db:mongo.db,spool:reopened}).drain();assert.equal(reopened.size(),0);
    for(const collection of COLLECTIONS)assert.ok(await mongo.db.collection(collection).findOne({cpsId:'cpslai3'}),collection);
    assert.equal(await mongo.db.collection('operational_records').countDocuments(),2);
  } finally {
    if(mongo){await mongo.db.dropDatabase();await mongo.client.close();}
    await fs.rm(directory,{recursive:true,force:true});
  }
});
