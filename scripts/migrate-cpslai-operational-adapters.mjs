import { readFileSync, writeFileSync } from 'node:fs';

const [sourcePath, outputPath] = process.argv.slice(2);
if (!sourcePath || !outputPath) throw new Error('usage: node migrate-cpslai-operational-adapters.mjs <flows.json> <output.json>');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));

const obsoleteLabels = new Set([
  'CPS-02-AdapterV2', 'CPS-03-AdapterV2',
  'CPS-LAI-02 | Operational Physical V1',
  'CPS-LAI-03 | Operational Physical V1',
  'CPS-LAI-02/03 | Physical OEE and Health V1',
  'CPS-LAI-02 | Operational Adapter',
  'CPS-LAI-03 | Operational Adapter',
]);
const obsoleteTabs = new Set(source.filter(n => n.type === 'tab' && obsoleteLabels.has(n.label)).map(n => n.id));
const flows = source.filter(n => !obsoleteTabs.has(n.id) && !obsoleteTabs.has(n.z));

const specs = {
  cpslai2: {
    formal: 'CPS-LAI-02', label: 'CPS-LAI-02 | Operational Adapter', asset: 'JoiningStationLAI',
    display: 'CPS-LAI-02 – Joining Station', endpoint: 'cpslai2_opcua_endpoint', interval: 1000,
    clientSource: 'c7400bfc154fa91c',
    tags: [
      ['G2BG1','%I0.0','Bool','Piece at start of conveyor G2'],['G2BG2','%I0.1','Bool','Piece at center of conveyor G2'],
      ['G2BG3','%I0.2','Bool','Piece at end of conveyor G2'],['G2BG4','%I0.3','Bool','Digital distance sensor'],
      ['G3BG1','%I0.4','Bool','Piece at start of conveyor G3'],['G3BG3','%I0.6','Bool','Piece at end of conveyor G3'],
      ['G1BG1','%I300.0','Bool','Slide retracted'],['G1BG2','%I300.1','Bool','Slide extended'],
      ['G1BG3','%I300.2','Bool','Suction cup at upper position'],['G1BP1','%I300.3','Bool','Vacuum sensor'],
      ['G1BG4','%M202.7','Bool','Gripper closed marker'],['G2BG4_A','%IW10','Int','Analog distance sensor'],
      ['GCT_0',null,'Bool','Initialization marker'],['sys_man',null,'Bool','Manual mode marker'],
      ['sys_man2',null,'Bool','Step-by-step mode marker'],['sys_sup',null,'Bool','Automatic mode marker'],
      ['sys_menu',null,'Bool','Menu mode marker'],['man_step_0',null,'Bool','Manual step 0 marker'],
      ['man_step_1',null,'Bool','Manual step 1 marker'],
    ], mode: { init:'GCT_0', manual:'sys_man', automatic:'sys_sup', step:'sys_man2' },
  },
  cpslai3: {
    formal: 'CPS-LAI-03', label: 'CPS-LAI-03 | Operational Adapter', asset: 'SortingStationLAI',
    display: 'CPS-LAI-03 – Sorting Station', endpoint: 'c3a0000000000015', interval: 500,
    clientSource: '0cb38ba4588a7065',
    tags: [
      ['G1BG1','%I0.0','Bool','Piece at beginning of conveyor'],['G1BG2','%I0.1','Bool','Separator 1 extended'],
      ['G1BG3','%I0.2','Bool','Ramp sensor'],['G1BG4','%I0.3','Bool','Separator 2 extended'],
      ['B1BG1','%I0.4','Bool','Fork-type optical barrier'],['B1BG2','%I0.5','Bool','Reflective optical sensor'],
      ['B1BG3','%I0.6','Bool','Inductive proximity sensor'],['iResultValue','%MW302','Int','Recognition result value'],
      ['G1KF1_A1','%Q0.0','Bool','Conveyor motor forward output (read only)'],
      ['G1MB1','%Q0.1','Bool','Separator 1 command output (read only)'],
      ['G1MB2','%Q0.2','Bool','Separator 2 command output (read only)'],
      ['G1MB3','%Q0.3','Bool','Stop retraction output (read only)'],['xSlideFull','%M202.2','Bool','Full ramp indicator'],
      ['GCT_0',null,'Bool','Initialization marker'],['sys_man',null,'Bool','Manual mode marker'],
      ['sys_sup',null,'Bool','Automatic mode marker'],['sys_man2',null,'Bool','Step-by-step mode marker'],
    ], mode: { init:'GCT_0', manual:'sys_man', automatic:'sys_sup', step:'sys_man2' },
  },
};

const id = (cps, suffix) => `oper_${cps}_${suffix}`;
const tagsFor = spec => spec.tags.map(([browseName,plcAddress,documentedType,documentedMeaning]) => ({
  browseName, plcAddress, documentedType, documentedMeaning, nodeId:`ns=3;s="${browseName}"`,
}));

function buildReadCode(cps, spec) {
  return `const TAGS=${JSON.stringify(tagsFor(spec))};\nconst intervalMs=${spec.interval};const now=Date.now();const active=flow.get('inflight');if(active&&now<=active.expiresAt)return null;if(active){flow.set('inflight',null);const failure={topic:'${cps}/physical/batch',payload:{schemaVersion:'2.0',cpsId:'${cps}',eventType:'READ_FAILURE',reason:'BATCH_TIMEOUT_AUTO_RECOVERY',batchId:active.batchId,requestedAt:active.requestedAt,collectedAt:new Date(now).toISOString(),intervalMs,requestedCount:TAGS.length,receivedCount:0,goodCount:0,unavailableCount:TAGS.length,complete:false,evidenceOrigin:'PHYSICAL_OPCUA'}};return [null,failure];}const due=Number(flow.get('nextDueAt')||0);if(now<due)return null;const sequence=Number(flow.get('sampleNumber')||0)+1;flow.set('sampleNumber',sequence);const batchId='${cps}-operational-'+now+'-'+sequence;const ctx={batchId,sampleNumber:sequence,requestedAt:new Date(now).toISOString(),startedAt:now,expiresAt:now+Math.max(8000,intervalMs*4),intervalMs,tags:TAGS};flow.set('inflight',ctx);flow.set('nextDueAt',now+intervalMs);msg.topic='readmultiple';msg.payload=TAGS.map(t=>t.nodeId);msg._operational=ctx;return [msg,null];`;
}

function normalizeCode(cps) {
  return `const ctx=msg._operational,active=flow.get('inflight');if(!ctx||!active||active.batchId!==ctx.batchId)return null;const values=Array.isArray(msg.payload)?msg.payload:[];const at=new Date().toISOString();const iso=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString()};const samples=[];let goodCount=0;for(let i=0;i<ctx.tags.length;i++){const tag=ctx.tags[i],dv=values[i]||{},statusCode=String(dv.statusCode?.name||dv.statusCode||'NOT_RETURNED'),available=i<values.length&&/^Good(?:\\b|\\s|\\()/i.test(statusCode),value=i<values.length?(dv.value?.value??null):null;if(available)goodCount++;samples.push({...tag,value:value===null||['boolean','number','string'].includes(typeof value)?value:JSON.parse(JSON.stringify(value)),statusCode,available,sourceTimestamp:iso(dv.sourceTimestamp),serverTimestamp:iso(dv.serverTimestamp),collectedAt:at,acquisitionReceivedAt:at,acquisitionSource:'OPC_UA_READ_RESPONSE'});}flow.set('inflight',null);flow.set('latestBatchAt',at);const previous=flow.get('previousSamples')||{};const transitions=[];for(const sample of samples){const prior=previous[sample.nodeId];if(!prior)transitions.push({eventType:sample.available?'FIRST_VALID_READ':'READ_FAILURE',browseName:sample.browseName,nodeId:sample.nodeId,previous:null,current:sample});else{if(prior.statusCode!==sample.statusCode)transitions.push({eventType:'QUALITY_CHANGE',browseName:sample.browseName,nodeId:sample.nodeId,previous:prior,current:sample});if(sample.available&&prior.available&&JSON.stringify(prior.value)!==JSON.stringify(sample.value))transitions.push({eventType:'VALUE_CHANGE',browseName:sample.browseName,nodeId:sample.nodeId,previous:prior,current:sample});if(sample.available&&!prior.available)transitions.push({eventType:'READ_RECOVERY',browseName:sample.browseName,nodeId:sample.nodeId,previous:prior,current:sample});if(!sample.available&&prior.available)transitions.push({eventType:'READ_FAILURE',browseName:sample.browseName,nodeId:sample.nodeId,previous:prior,current:sample});}previous[sample.nodeId]=sample;}flow.set('previousSamples',previous);msg.topic='${cps}/physical/batch';msg.payload={schemaVersion:'2.0',flowVersion:'OPERATIONAL_ADAPTER_V2',cpsId:'${cps}',eventType:'BATCH_SNAPSHOT',batchId:ctx.batchId,sampleNumber:ctx.sampleNumber,requestedAt:ctx.requestedAt,collectedAt:at,intervalMs:ctx.intervalMs,readDurationMs:Date.now()-ctx.startedAt,requestedCount:ctx.tags.length,receivedCount:values.length,goodCount,unavailableCount:ctx.tags.length-goodCount,complete:goodCount===ctx.tags.length,samples,transitions,evidenceOrigin:'PHYSICAL_OPCUA'};return msg;`;
}

function engineCode(cps, spec) {
  return `const result=physicalEngine.processMessage(flow.get('engineState')||null,msg,Date.now());if(result.state)flow.set('engineState',result.state);if(result.ignored||!result.outputs)return null;const state=result.state,latest=msg.payload?.eventType==='BATCH_SNAPSHOT'?msg.payload:(flow.get('latestBatch')||null);if(msg.payload?.eventType==='BATCH_SNAPSHOT')flow.set('latestBatch',msg.payload);const sampleMap={};for(const s of latest?.samples||[])sampleMap[s.browseName]=s;const valid=t=>sampleMap[t]?.available===true&&sampleMap[t]?.value===true;let operationMode='UNKNOWN',modeSource=null;const active=[['INIT','${spec.mode.init}'],['MANUAL','${spec.mode.manual}'],['AUTOMATIC','${spec.mode.automatic}'],['STEP_BY_STEP','${spec.mode.step}']].filter(([,t])=>valid(t));if(active.length===1)[operationMode,modeSource]=active[0];const now=new Date().toISOString(),lastAt=state.lastBatchAt,ageMs=lastAt?Math.max(0,Date.now()-Date.parse(lastAt)):null,connected=state.communication!=='COMMUNICATION_LOST'&&state.acquisition==='GOOD'&&latest?.complete===true;const evidence={};for(const [tag,s] of Object.entries(sampleMap))evidence[tag]=s;const data={schemaVersion:'2.0',cpsId:'${cps}',formalCpsId:'${spec.formal}',assetName:'${spec.asset}',displayName:'${spec.display}',source:'OPC_UA',endpoint:'${spec.endpoint === 'cpslai2_opcua_endpoint' ? 'opc.tcp://192.168.1.20:4840' : 'opc.tcp://192.168.1.30:4840'}',timestamp:now,publishedAt:now,acquiredAt:lastAt,evidenceOrigin:'PHYSICAL_OPCUA',operationMode,operationModeSource:modeSource,operationalState:state.operationalState,communication:{connected,dataFresh:connected&&ageMs!==null&&ageMs<=${spec.interval*4},state:state.communication,acquisitionState:state.acquisition,lastAcquisitionAt:lastAt,dataAgeMs:ageMs,nominalIntervalMs:${spec.interval}},snapshotComplete:latest?.complete===true,availableTagCount:latest?.goodCount??0,expectedTagCount:latest?.requestedCount??${spec.tags.length},data:Object.fromEntries(Object.entries(sampleMap).map(([k,v])=>[k,v.value])),evidence,physicalProductiveSequence:state.current||state.cycles.at(-1)||null,sequenceCounts:{total:state.totalSequences,completed:state.completedSequences,incomplete:state.incompleteSequences,indeterminate:state.indeterminateSequences}};const status={...result.outputs.status,timestamp:now,operationMode,operationModeSource:modeSource,communication:data.communication};const oee={...result.outputs.oee,timestamp:now};const health={...result.outputs.health,timestamp:now};flow.set('last_data',data);flow.set('last_status',status);flow.set('last_oee',oee);flow.set('last_health',health);const history=flow.get('history')||[];if(msg.payload?.eventType==='BATCH_SNAPSHOT'){history.push({timestamp:now,acquiredAt:lastAt,data,status,oee,health});flow.set('history',history.slice(-300));}const out=(topic,payload,qos)=>({topic,payload:JSON.stringify(payload),qos,retain:false});return [out('${cps}/data',data,0),out('${cps}/status',status,0),out('${cps}/oee',oee,0),out('${cps}/health',health,1)];`;
}

function makeHttpNodes(cps, tab, spec) {
  const nodes=[]; const endpoints=['data','status','oee','health','summary','history','description'];
  endpoints.forEach((kind,index)=>{
    const input=id(cps,`http_${kind}`), fn=id(cps,`http_${kind}_fn`), response=id(cps,`http_${kind}_response`);
    let body=`const value=flow.get('last_${kind}')||null;msg.statusCode=value?200:503;msg.payload=value||{schemaVersion:'2.0',cpsId:'${cps}',timestamp:new Date().toISOString(),state:'INSUFFICIENT_EVIDENCE'};`;
    if(kind==='summary') body=`msg.payload={schemaVersion:'2.0',cpsId:'${cps}',timestamp:new Date().toISOString(),data:flow.get('last_data')||null,status:flow.get('last_status')||null,oee:flow.get('last_oee')||null,health:flow.get('last_health')||null};msg.statusCode=200;`;
    if(kind==='history') body=`msg.payload={schemaVersion:'2.0',cpsId:'${cps}',timestamp:new Date().toISOString(),items:flow.get('history')||[]};msg.statusCode=200;`;
    if(kind==='description') body=`msg.payload={schemaVersion:'2.0',cpsId:'${cps}',formalCpsId:'${spec.formal}',assetName:'${spec.asset}',displayName:'${spec.display}',integration:{adapter:'Node-RED',opcUaEndpoint:'${cps==='cpslai2'?'opc.tcp://192.168.1.20:4840':'opc.tcp://192.168.1.30:4840'}',mqttBroker:'localhost:1883',accessMode:'READ_ONLY'},timestamp:new Date().toISOString()};msg.statusCode=200;`;
    body += `msg.headers={'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};return msg;`;
    nodes.push({id:input,type:'http in',z:tab,name:`GET /${cps}/${kind}`,url:`/${cps}/${kind}`,method:'get',upload:false,swaggerDoc:'',x:120,y:560+index*40,wires:[[fn]]},{id:fn,type:'function',z:tab,name:`Build ${kind.toUpperCase()} response`,func:body,outputs:1,noerr:0,initialize:'',finalize:'',libs:[],x:390,y:560+index*40,wires:[[response]]},{id:response,type:'http response',z:tab,name:`HTTP ${kind}`,statusCode:'',headers:{},x:650,y:560+index*40,wires:[]});
  }); return nodes;
}

for (const [cps,spec] of Object.entries(specs)) {
  const tab=id(cps,'tab'), init=id(cps,'init'), tick=id(cps,'tick'), build=id(cps,'build_read'), client=id(cps,'opcua'), normalize=id(cps,'normalize'), engine=id(cps,'engine'), watchdog=id(cps,'watchdog');
  const sourceClient=source.find(n=>n.id===spec.clientSource) || source.find(n=>n.id===id(cps,'opcua')); if(!sourceClient)throw new Error(`missing source client ${spec.clientSource}`);
  flows.push({id:tab,type:'tab',label:spec.label,disabled:false,info:`Automatic, continuous, read-only operational adapter. Nominal acquisition ${spec.interval} ms.`});
  flows.push({id:init,type:'inject',z:tab,name:'Initialize automatic acquisition',props:[{p:'payload'}],repeat:'',crontab:'',once:true,onceDelay:0.5,topic:'',payload:'',payloadType:'date',x:170,y:80,wires:[[id(cps,'init_fn')]]},{id:id(cps,'init_fn'),type:'function',z:tab,name:'Initialize clean operational state',func:`flow.set('inflight',null);flow.set('nextDueAt',0);flow.set('sampleNumber',0);flow.set('engineState',null);flow.set('latestBatch',null);return msg;`,outputs:1,noerr:0,initialize:'',finalize:'',libs:[],x:450,y:80,wires:[[build]]});
  flows.push({id:tick,type:'inject',z:tab,name:`Acquisition scheduler ${spec.interval} ms`,props:[{p:'payload'}],repeat:String(spec.interval/1000),crontab:'',once:true,onceDelay:1,topic:'',payload:'',payloadType:'date',x:180,y:140,wires:[[build]]},{id:build,type:'function',z:tab,name:'Guarded READ MULTIPLE (one request in flight)',func:buildReadCode(cps,spec),outputs:2,noerr:0,initialize:'',finalize:'',libs:[],x:500,y:140,wires:[[client],[engine]]});
  flows.push({...sourceClient,id:client,z:tab,name:`${spec.formal} OPC UA READ ONLY`,endpoint:spec.endpoint,action:'readmultiple',wires:[[],[id(cps,'client_status')],[normalize]]});
  flows.push({id:normalize,type:'function',z:tab,name:'Validate and normalize complete physical batch',func:normalizeCode(cps),outputs:1,noerr:0,initialize:'',finalize:'',libs:[],x:500,y:260,wires:[[engine]]},{id:id(cps,'client_status'),type:'debug',z:tab,name:'OPC UA session diagnostics',active:false,tosidebar:true,console:false,tostatus:false,complete:'true',targetType:'full',statusVal:'',statusType:'auto',x:820,y:320,wires:[]});
  flows.push({id:watchdog,type:'inject',z:tab,name:'Physical acquisition watchdog',props:[{p:'topic'},{p:'payload'}],repeat:'1',crontab:'',once:true,onceDelay:2,topic:`watchdog/${cps}`,payload:'',payloadType:'date',x:190,y:380,wires:[[engine]]},{id:engine,type:'function',z:tab,name:'Independent physical sequence + OEE + Health',func:engineCode(cps,spec),outputs:4,noerr:0,initialize:'',finalize:'',libs:[{var:'physicalEngine',module:'cpslai-physical-oee-health-v2'}],x:520,y:380,wires:[[id(cps,'mqtt_data')],[id(cps,'mqtt_status')],[id(cps,'mqtt_oee')],[id(cps,'mqtt_health')]]});
  for(const [kind,qos] of [['data','0'],['status','0'],['oee','0'],['health','1']])flows.push({id:id(cps,`mqtt_${kind}`),type:'mqtt out',z:tab,name:`MQTT ${cps}/${kind}`,topic:`${cps}/${kind}`,qos,retain:'false',respTopic:'',contentType:'',userProps:'',correl:'',expiry:'',broker:'acsm_mqtt_broker',x:850,y:350+[['data','status','oee','health'].indexOf(kind)]*40,wires:[]});
  flows.push(...makeHttpNodes(cps,tab,spec));
}

writeFileSync(outputPath, `${JSON.stringify(flows,null,4)}\n`, 'utf8');
console.log(JSON.stringify({outputPath,nodeCount:flows.length,removedTabs:[...obsoleteTabs],newTabs:Object.keys(specs).map(c=>id(c,'tab'))},null,2));
