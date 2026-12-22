import { createRequire } from 'node:module';
import { loadConfig } from './config.js'; import { initialize, prepareAdapters, createIngestion, TOPICS } from './index.js';
const require = createRequire(new URL('../../cps-lai-01-mongodb/package.json', import.meta.url));
const mqtt = require('mqtt');
const specs={ operational:{flag:'operationalEnabled',collection:'operational_records',topics:TOPICS.operational}, physical:{flag:'physicalEnabled',collection:'physical_validation_records',topics:TOPICS.physical}, cognitive:{flag:'cognitiveEnabled',collection:'cognitive_knowledge',topics:[TOPICS.cognitive]}, ppu:{flag:'ppuEnabled',collection:'ppu_events',topics:[TOPICS.ppu]} };
export async function startConsumer(kind, config=loadConfig(), dependencies={}) {
  const s=specs[kind]; if(!s) throw new Error('unsupported_consumer'); if(!config[s.flag]) throw new Error(`${kind} consumer is disabled.`); if(!config.mqttUrl) throw new Error('CPSLAI2_MQTT_URL is required.');
  const owned=!dependencies.db; const mongo=owned?await initialize(config):null; const db=dependencies.db||mongo.db; const spool=dependencies.spool||prepareAdapters(config).spools[kind]; const ingestion=createIngestion({kind,collection:s.collection,db,spool}); await ingestion.drain();
  const connect=dependencies.mqttConnect||mqtt.connect; const client=connect(config.mqttUrl,{clientId:config.clientIds[kind],clean:false,protocolVersion:5,customHandleAcks(topic,payload,packet,done){ingestion.accept({topic,payload,qos:packet.qos,retain:packet.retain}).then(()=>done(null,0),e=>done(e,128));}});
  client.on('connect',()=>client.subscribe(s.topics,{qos:1}));
  client.on('message',(topic,payload,packet)=>{if(Number(packet?.qos)!==0)return;void ingestion.accept({topic,payload,qos:0,retain:packet?.retain===true});});
  return {client,ingestion,async close(){await new Promise(r=>client.end(false,{},r));await ingestion.drain();if(owned)await mongo.client.close();}};
}
