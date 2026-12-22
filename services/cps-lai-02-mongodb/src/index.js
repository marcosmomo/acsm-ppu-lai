import { createHash, randomUUID } from 'node:crypto';
import mongodb from '../../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateConfig } from './config.js';
const { MongoClient } = mongodb;

export const CPS_ID = 'cpslai2';
export const COLLECTIONS = Object.freeze(['operational_records','cognitive_knowledge','ppu_events','hcm_episodes','hcm_knowledge']);
const required = {
  operational_records: ['cpsId','recordId','recordType','topic','sourceTimestamp','receivedAt','dedupeKey','payload','dataSpace'],
  cognitive_knowledge: ['cpsId','knowledgeId','generatedAt','originalPayload','contentHash','dataSpace'],
  ppu_events: ['cpsId','eventId','operation','result','occurredAt','eventHash','dataSpace'],
  hcm_episodes: ['cpsId','episodeId','status','trigger','startedAt','updatedAt','originalSnapshot','dataSpace'],
  hcm_knowledge: ['cpsId','knowledgeId','source','createdAt','originalKnowledge','dataSpace'],
};
const validatorFor = (name) => ({ $jsonSchema: { bsonType:'object', required:required[name], properties:{ cpsId:{enum:[CPS_ID]}, dataSpace:{bsonType:'object'} } } });
export const TOPICS = Object.freeze({ operational: ['cpslai2/data','cpslai2/status','cpslai2/oee','cpslai2/health'], physical: ['cpslai2/physical/batch'], cognitive: 'acsm/cpslai2/learning', ppu: 'cpslai2/ppu/events' });
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const date = (v) => { const d = new Date(v); if (!v || !Number.isFinite(d.getTime())) throw new Error('invalid_timestamp'); return d; };
const assertCps = (v) => { if (String(v).toLowerCase() !== CPS_ID) throw new Error('cps_id_mismatch'); };
export function mapMessage(kind, { topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
  const raw = Buffer.isBuffer(payload) ? payload.toString('utf8') : payload;
  const body = typeof raw === 'string' ? JSON.parse(raw) : structuredClone(raw);
  assertCps(body.cpsId); const recordedAt = date(receivedAt); const contentHash = hash(body);
  const common = { cpsId: CPS_ID, payload: body, contentHash, provenance: { sourceTopic: topic, transport: { protocol: 'mqtt', qos, retained: Boolean(retain) } }, recordedAt };
  if (kind === 'operational') {
    if (!TOPICS.operational.includes(topic)) throw new Error('unsupported_topic');
    const sourceTimestamp = date(body.timestamp || body.publishedAt);
    return { ...common, recordId: randomUUID(), recordType: topic.split('/').at(-1), topic, sourceTimestamp, receivedAt: recordedAt, dedupeKey: hash([CPS_ID, topic, sourceTimestamp.toISOString(), contentHash]), projection: body.operationalState !== undefined ? { operationalState: body.operationalState } : {}, dataSpace: asset('operational', contentHash, sourceTimestamp) };
  }
  if (kind === 'physical') {
    if (!TOPICS.physical.includes(topic) || !['BATCH_SNAPSHOT','READ_FAILURE'].includes(body.eventType)) throw new Error('unsupported_physical_topic_or_event');
    const identity=String(body.batchId||body.eventId||contentHash);
    return { _id: hash([CPS_ID,topic,identity]), cpsId:CPS_ID, experimentId:body.experimentId||null, eventType:body.eventType, batchId:body.batchId||null, collectedAt:body.collectedAt||null, receivedAt:recordedAt, evidenceOrigin:'PHYSICAL_OPCUA', sourceTopic:topic, contentHash, record:body };
  }
  if (kind === 'cognitive') {
    const samples=Number(body.evidenceWindow?.sampleCount||0), minimum=Number(body.evidenceWindow?.minimumSamples||1);
    if(body.learning?.ready!==true||samples<minimum||body.reasoning?.state!=='available'||body.prediction?.state!=='generated'||body.recommendation?.state!=='generated') throw new Error('insufficient_cognitive_evidence');
    return { ...common, knowledgeId: body.knowledgeId || `cognitive_${contentHash}`, generatedAt: date(body.timestamp || body.generatedAt), modelVersion:String(body.modelVersion||''), learning:structuredClone(body.learning), reasoning:structuredClone(body.reasoning), prediction:structuredClone(body.prediction), recommendation:structuredClone(body.recommendation), evidence:structuredClone(body.evidence||{}), evidenceWindow:structuredClone(body.evidenceWindow), sourceMetadata:structuredClone(body.sourceMetadata||{}), functionalImpact:structuredClone(body.functionalImpact||{}), originalPayload: body, correlationId: body.correlationId || null, episodeId: body.episodeId || null, ppuCorrelationIds: [...new Set(body.ppuCorrelationIds || [])], provenance:{...common.provenance,...structuredClone(body.sourceMetadata||{})}, dataSpace: asset('cognitive', contentHash, recordedAt) };
  }
  if (kind === 'ppu') return { ...common, eventId: String(body.eventId), operation: body.operation, result: body.result, occurredAt: date(body.occurredAt), correlationId: body.correlationId || null, commandId: body.commandId || null, previousState: body.previousState ?? null, newState: body.newState ?? null, evidence: structuredClone(body.evidence || {}), eventHash: contentHash, dataSpace: asset('ppu-lifecycle', contentHash, recordedAt) };
  if (kind === 'hcm_episode') return { ...common, provenance: { ...common.provenance, ...structuredClone(body.provenance || {}), ingestion: 'LOCAL_HCM_STORE' }, episodeId: String(body.episodeId), status: body.status, trigger: body.trigger, startedAt: date(body.startedAt), updatedAt: date(body.updatedAt || receivedAt), revision: Number(body.revision || 1), expectedRevision: Number(body.expectedRevision || 0), knowledgeIds: [...new Set(body.knowledgeIds || [])], ppuEventIds: [...new Set(body.ppuEventIds || [])], events: structuredClone(body.events || []), decisions: structuredClone(body.decisions || []), effectiveness: structuredClone(body.effectiveness || []), originalSnapshot: body, dataSpace: asset('hcm-local', contentHash, recordedAt) };
  if (kind === 'hcm_knowledge') return { ...common, provenance: { ...common.provenance, ...structuredClone(body.provenance || {}), ingestion: 'LOCAL_HCM_STORE' }, knowledgeId: String(body.knowledgeId), source: body.source, createdAt: date(body.createdAt || body.timestamp), revision: Number(body.revision || 1), expectedRevision: Number(body.expectedRevision || 0), originalKnowledge: structuredClone(body.originalKnowledge), originalKnowledgeHash: hash(body.originalKnowledge), episodeId: body.episodeId || null, associatedAt: body.associatedAt ? date(body.associatedAt) : null, ppuCorrelationIds: [...new Set(body.ppuCorrelationIds || [])], humanCuration: structuredClone(body.humanCuration || null), curationHistory: structuredClone(body.curationHistory || []), dataSpace: asset('hcm-local', contentHash, recordedAt) };
  throw new Error('unsupported_kind');
}
const asset = (catalog, contentHash, at) => ({ assetId: 'urn:acsm:cps:cpslai2', resourceId: `urn:acsm:cps:cpslai2:${catalog}:${contentHash}`, catalog, schemaVersion: '1.0', createdAt: at, contentHash });
export async function initialize(config = loadConfig(), { clientFactory = (u,o) => new MongoClient(u,o) } = {}) {
  validateConfig(config); const client = clientFactory(config.uri, { appName: config.appName }); await client.connect(); const db = client.db(config.database);
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(x => x.name));
  for (const name of COLLECTIONS) {
    const validator=validatorFor(name);
    if (!existing.has(name)) await db.createCollection(name,{validator,validationLevel:'strict',validationAction:'error'});
  }
  const definitions=[['operational_records',{cpsId:1,topic:1,dedupeKey:1}],['cognitive_knowledge',{cpsId:1,contentHash:1}],['ppu_events',{cpsId:1,eventId:1}],['hcm_episodes',{episodeId:1}],['hcm_knowledge',{knowledgeId:1}]];
  for(const[name,key]of definitions){const collection=db.collection(name);const indexes=await collection.listIndexes().toArray();if(indexes.some(index=>JSON.stringify(index.key)===JSON.stringify(key)))continue;await collection.createIndex(key,{unique:true});}
  const operational=db.collection('operational_records');
  const queryKey={cpsId:1,sourceTimestamp:-1,recordId:-1};
  const operationalIndexes=await operational.listIndexes().toArray();
  if(!operationalIndexes.some(index=>JSON.stringify(index.key)===JSON.stringify(queryKey)))await operational.createIndex(queryKey,{unique:false});
  return { client, db };
}
export function prepareAdapters(config = loadConfig()) {
  return Object.freeze({ enabled: { operational: config.operationalEnabled, physical: config.physicalEnabled, cognitive: config.cognitiveEnabled, ppu: config.ppuEnabled, hcm: config.hcmEnabled }, topics: TOPICS,
    spools: Object.fromEntries(Object.keys(config.spool).map(k => [k, new PersistentSpool(config.spool[k], config.deadLetter[k])])) });
}
const identity = { operational_records: d => ({ cpsId:d.cpsId,topic:d.topic,dedupeKey:d.dedupeKey }), cognitive_knowledge: d => ({ cpsId:d.cpsId,contentHash:d.contentHash }), ppu_events: d => ({ cpsId:d.cpsId,eventId:d.eventId }), hcm_episodes: d => ({ episodeId:d.episodeId }), hcm_knowledge: d => ({ knowledgeId:d.knowledgeId }) };
export async function storeIdempotent(db, collection, document) {
  if (collection === 'hcm_episodes' || collection === 'hcm_knowledge') {
    const key = identity[collection](document); const existing = await db.collection(collection).findOne(key);
    if (!existing) { await db.collection(collection).insertOne(document); return { created: true, document }; }
    if (collection === 'hcm_knowledge' && existing.originalKnowledgeHash !== document.originalKnowledgeHash) throw Object.assign(new Error('Immutable HCM knowledge content conflict.'), { code: 'MONGODB_HCM_IMMUTABLE_CONFLICT' });
    if (document.revision <= Number(existing.revision || 1)) return { created: false, document: existing };
    if (document.expectedRevision !== Number(existing.revision || 1)) throw Object.assign(new Error('HCM revision conflict.'), { code: 'MONGODB_HCM_REVISION_CONFLICT' });
    await db.collection(collection).replaceOne(key, document); return { created: false, updated: true, document };
  }
  const key=collection==='physical_validation_records'?{_id:document._id}:identity[collection](document); const result=await db.collection(collection).updateOne(key,{$setOnInsert:document},{upsert:true});
  return { created: result.upsertedCount===1, document: await db.collection(collection).findOne(key) };
}
export function createIngestion({ kind, collection, db, spool }) {
  return { async accept(envelope) { const document=mapMessage(kind,envelope); const dedupeKey=document._id|| (kind==='operational'?document.dedupeKey:document.eventId||document.knowledgeId||document.episodeId); await spool.enqueue({ ...envelope, payload: Buffer.isBuffer(envelope.payload)?envelope.payload.toString('utf8'):envelope.payload, receivedAt:new Date(envelope.receivedAt||Date.now()).toISOString(), dedupeKey }); await this.drain(); return document; },
    async drain(){ for(const entry of await spool.load()){ const document=mapMessage(kind,entry); await storeIdempotent(db,collection,document); await spool.acknowledge(entry.dedupeKey); } } };
}
