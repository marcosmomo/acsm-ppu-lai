'use strict';

const ALLOWED_EVENTS = new Set(['BATCH_SNAPSHOT', 'READ_FAILURE']);
const ALLOWED_CLASSIFICATIONS = new Set(['SILVER', 'RED', 'BLACK']);
const LIMITS = {
  cpslai2: { intervalMs: 1000, empiricalCycleMs: { mean: 8996.4, min: 8099, max: 9389, boundaryUncertaintyMs: 1000, durationUncertaintyMs: 2000 } },
  cpslai3: { intervalMs: 500, empiricalCycleMs: { mean: 4976.8, min: 4661, max: 5174, boundaryUncertaintyMs: 500, durationUncertaintyMs: 1000 } },
};

const OPERATIONAL_OEE_REFERENCES = Object.freeze({
  cpslai2: Object.freeze({
    referenceTimeMs: 4173,
    method: 'EMPIRICAL_MEDIAN',
    temporalBasis: 'OBSERVED_PROCESSING_TIME',
    evidenceOrigin: 'PHYSICAL_VALIDATION',
    qualification: 'EXPERIMENTAL_REFERENCE',
    calibration: Object.freeze({
      experiments: ['cpslai2-sensors-v2-joining-002'],
      sequenceCount: 10,
      acquisitionIntervalMs: 1000,
      meanMs: 4451.8,
      medianMs: 4173,
      minMs: 4061,
      maxMs: 5207,
      standardDeviationMs: 492.17,
      coefficientOfVariationPercent: 11.06
    }),
    idealCycleTimeValidated: false
  }),

  cpslai3: Object.freeze({
    referenceTimeMs: 4088,
    method: 'EMPIRICAL_MEDIAN',
    temporalBasis: 'OBSERVED_TRANSPORT_MOTOR_ACTIVE_TIME',
    evidenceOrigin: 'PHYSICAL_VALIDATION',
    qualification: 'EXPERIMENTAL_REFERENCE',
    calibration: Object.freeze({
      experiments: [
        'cpslai3-sensors-v1-sorting-003',
        'cpslai3-sorting-mixed-005',
        'cpslai3-sorting-black-001'
      ],
      sequenceCount: 13,
      acquisitionIntervalMs: 500,
      meanMs: 3970.69,
      medianMs: 4088,
      minMs: 2550,
      maxMs: 7211,
      standardDeviationMs: 1116.97,
      coefficientOfVariationPercent: 28.13
    }),
    idealCycleTimeValidated: false
  })
});

const OPERATIONAL_OEE_STATE_VERSION = 2;
const OPERATIONAL_HEALTH_STATE_VERSION = 2;

const emptyOperationalHealthState = () => ({
  schemaVersion: OPERATIONAL_HEALTH_STATE_VERSION,
  lastEvaluationId: null,
  lastAssessment: null,
  lastValidHealth: null,
  qualifiedEvaluations: 0,
  inconclusiveEvaluations: 0
});

const emptyOperationalOeeState = () => ({
  schemaVersion: OPERATIONAL_OEE_STATE_VERSION,
  startedAt: null,
  updatedAt: null,

  sequenceBaseline: null,

  qualifiedProductiveTimeMs: 0,
  qualifiedWaitingTimeMs: 0,
  qualifiedPausedTimeMs: 0,
  qualifiedConfirmationTimeMs: 0,

  completedSequences: 0,
  conformingSequences: 0,
  nonConformingSequences: 0,
  indeterminateSequences: 0,
  excludedSequences: 0,
  excludedNonConformingSequences: 0,
  qualifiedIndeterminateSequences: 0,

  lastQualifiedAt: null,
  lastQualifiedSequenceId: null,
  lastValidIndicators: null
});

const emptyOperationalTiming = () => ({
  schemaVersion: 1,
  startedAt: null,
  lastAccountedAt: null,
  productiveTimeMs: 0,
  waitingTimeMs: 0,
  pausedTimeMs: 0,
  confirmationTimeMs: 0,
  inactiveTimeMs: 0,
  noAcquisitionTimeMs: 0,
  communicationLostTimeMs: 0,
  pendingQuietTimeMs: 0,
  lastValidIndicators: null
});

const emptyState = () => ({
  schemaVersion: 1, processed: [], lastBatchAt: null, lastBatchId: null,
  communication: 'UNKNOWN', acquisition: 'UNKNOWN', operationalState: 'IDLE',
  current: null, waiting: null, totalSequences: 0, completedSequences: 0,
  incompleteSequences: 0, indeterminateSequences: 0, cycles: [],
  categoryCounts: { SILVER: 0, RED: 0, BLACK: 0, UNKNOWN_CLASSIFICATION: 0, INSUFFICIENT_EVIDENCE: 0 },
  config: { plannedRestIntervals: [], coverageConfirmed: false, idealCycleTimeMs: null, idealCycleTimeSource: null, qualityMode: null },
  evaluationWindow: null, windowHistory: [], qualityConfirmations: [],
  lastSnapshot: null,
  operationalTiming: emptyOperationalTiming(),
  operationalOeeState: emptyOperationalOeeState(),
  operationalHealthState: emptyOperationalHealthState(),
});

function ensureState(state) {
  state.config ||= {};
  state.config.plannedRestIntervals ||= [];
  state.evaluationWindow ||= null;
  state.windowHistory ||= [];
  state.qualityConfirmations ||= [];
  state.operationalTiming ||= emptyOperationalTiming();
  const oeeCompatible =
    state.operationalOeeState?.schemaVersion ===
      OPERATIONAL_OEE_STATE_VERSION;

  const healthCompatible =
    state.operationalHealthState?.schemaVersion ===
      OPERATIONAL_HEALTH_STATE_VERSION;

  if (!oeeCompatible || !healthCompatible) {

    state.indicatorMigrationHistory ||= [];

    state.indicatorMigrationHistory.push({
      reason: 'INDICATOR_METHODOLOGY_VERSION_CHANGE',
      effectiveAfterBatchId: state.lastBatchId ?? null,
      effectiveAfterCollectedAt: state.lastBatchAt ?? null,
      previousOeeVersion:
        state.operationalOeeState?.schemaVersion ?? null,
      previousHealthVersion:
        state.operationalHealthState?.schemaVersion ?? null,
      targetOeeVersion: OPERATIONAL_OEE_STATE_VERSION,
      targetHealthVersion: OPERATIONAL_HEALTH_STATE_VERSION,
      archivedOeeState: !oeeCompatible &&
        state.operationalOeeState
          ? JSON.parse(JSON.stringify(state.operationalOeeState))
          : null,
      archivedHealthState: !healthCompatible &&
        state.operationalHealthState
          ? JSON.parse(JSON.stringify(state.operationalHealthState))
          : null,
      interruptedSequenceId: state.current?.sequenceId ?? null
    });

    if (!oeeCompatible) {
      state.operationalOeeState = emptyOperationalOeeState();
    }

    if (!healthCompatible) {
      state.operationalHealthState = emptyOperationalHealthState();
    }

    if (state.current) {
      state.current.coverageAdequate = false;
    }
  }

  return state;
}

function sampleMap(batch) {
  const out = {};
  for (const s of Array.isArray(batch?.samples) ? batch.samples : []) {
    if (s && typeof s.browseName === 'string' && !Object.hasOwn(out, s.browseName)) out[s.browseName] = s;
  }
  return out;
}
function good(s) { return !!s && s.available === true && /^Good(?:\b|\s|\()/i.test(String(s.statusCode || '')) && s.value !== null && s.value !== undefined; }
function isBool(s) { return good(s) && typeof s.value === 'boolean'; }
function rising(prev, curr, tag) { return isBool(prev?.[tag]) && isBool(curr?.[tag]) && prev[tag].value === false && curr[tag].value === true; }
function falling(prev, curr, tag) { return isBool(prev?.[tag]) && isBool(curr?.[tag]) && prev[tag].value === true && curr[tag].value === false; }
function iso(ms) { return Number.isFinite(ms) ? new Date(ms).toISOString() : null; }
function median(xs) { const a = [...xs].sort((x,y)=>x-y); return a.length ? (a.length%2 ? a[(a.length-1)/2] : (a[a.length/2-1]+a[a.length/2])/2) : null; }
function mean(xs) { return xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null; }
function dateMs(value) { const n=Date.parse(value); return Number.isFinite(n)?n:null; }
function signatureTag(samples, tag) { return samples[tag] && isBool(samples[tag]) ? samples[tag].value === true : null; }
function classifySorting(samples, windowGood, coverageAdequate) {
  const observed = typeof samples.B1BG2ObservedTrue === 'boolean' && typeof samples.B1BG3ObservedTrue === 'boolean';
  const direct = isBool(samples.B1BG2) && isBool(samples.B1BG3);
  if (!windowGood || !coverageAdequate || (!observed && !direct)) return { classification: 'INSUFFICIENT_EVIDENCE', reason: !windowGood ? 'BAD_OR_UNAVAILABLE_REQUIRED_SIGNAL' : !coverageAdequate ? 'COVERAGE_GAP' : 'CLASSIFIER_SIGNAL_INVALID' };
  const b2 = observed ? samples.B1BG2ObservedTrue : samples.B1BG2.value === true, b3 = observed ? samples.B1BG3ObservedTrue : samples.B1BG3.value === true;
  if (b2 && b3) return { classification: 'SILVER', reason: 'B1BG2_AND_B1BG3_ACTIVATION_OBSERVED', sampledActivation: { B1BG2: true, B1BG3: true } };
  if (b2 && !b3) return { classification: 'RED', reason: 'B1BG2_ACTIVATION_AND_NO_SAMPLED_B1BG3_ACTIVATION', sampledActivation: { B1BG2: true, B1BG3: false } };
  if (!b2 && !b3) return { classification: 'BLACK', reason: 'NO_SAMPLED_ACTIVATION_OF_EITHER_CLASSIFIER_SENSOR', sampledActivation: { B1BG2: false, B1BG3: false } };
  return { classification: 'UNKNOWN_CLASSIFICATION', reason: 'UNQUALIFIED_SENSOR_COMBINATION', sampledActivation: { B1BG2: b2, B1BG3: b3 } };
}

function closeSequence(state, nowMs, reason) {
  const c = state.current;
  if (!c) return null;
  const durationMs = c.processingStartedAtMs !== null ? Math.max(0, nowMs - c.processingStartedAtMs) : null;
  let result;
  if (c.cpsId === 'cpslai2') {
    const required = c.slideExcursion && c.vacuumActivated && c.returnedToRest;
    if (!c.windowGood || !c.coverageAdequate) {
      result = { sequenceStatus: 'INDETERMINATE_SEQUENCE', conformity: null, category: null, reason: 'INSUFFICIENT_ACQUISITION_EVIDENCE' };
    } else
    result = { sequenceStatus: required ? 'COMPLETED' : 'INCOMPLETE_SEQUENCE', conformity: required, category: null, reason: required ? 'QUALIFIED_JOINING_OBSERVATIONAL_CRITERIA' : 'REQUIRED_JOINING_EVIDENCE_MISSING' };
  } else {
    const validWindow = c.windowGood && c.coverageAdequate;
    const sig = classifySorting(c.observedSignals || {}, validWindow, c.coverageAdequate);
    result = { sequenceStatus: validWindow ? 'COMPLETED' : 'INDETERMINATE_SEQUENCE', conformity: validWindow, category: validWindow ? sig.classification : 'INSUFFICIENT_EVIDENCE', classificationReason: sig.reason, sampledActivation: sig.sampledActivation || null };
  }
  const item = { cpsId: c.cpsId, sequenceId: c.sequenceId, detectionAt: c.detectionAt, processingStartedAt: iso(c.processingStartedAtMs), completedAt: iso(nowMs), durationMs, durationDefinition: c.cpsId === 'cpslai3' ? 'TRANSPORT_START_TO_CANDIDATE_COMPLETION; PRE_TRANSPORT_WAIT_EXCLUDED' : 'JOINING_DETECTION_TO_RETURN_TO_REST', boundaryUncertaintyMs: LIMITS[c.cpsId].empiricalCycleMs.boundaryUncertaintyMs, durationUncertaintyMs: LIMITS[c.cpsId].empiricalCycleMs.durationUncertaintyMs, pauseCount: c.pauseCount || 0, pauses: c.pauses || [], ...result, evidenceBatchIds: c.evidenceBatchIds };
  state.totalSequences += 1;
  if (item.sequenceStatus === 'COMPLETED') state.completedSequences += 1;
  else if (item.sequenceStatus === 'INCOMPLETE_SEQUENCE') state.incompleteSequences += 1;
  else state.indeterminateSequences += 1;
  if (c.cpsId === 'cpslai3' && item.category) state.categoryCounts[item.category] = (state.categoryCounts[item.category] || 0) + 1;
  state.cycles.push(item); state.cycles = state.cycles.slice(-512); state.current = null; state.operationalState = item.sequenceStatus;
  return item;
}

function initializeCurrent(state, cpsId, batch, samples, timestamp, kind, gap) {
  state.current = { cpsId, sequenceId: `${cpsId}-${batch.batchId}`, detectionAt: timestamp, detectionKind: kind, processingStartedAtMs: cpsId === 'cpslai2' ? dateMs(timestamp) : null, firstTransportAtMs: null, samples: {}, observedSignals: { B1BG2ObservedTrue: false, B1BG3ObservedTrue: false }, evidenceBatchIds: [batch.batchId], windowGood: true, coverageAdequate: !gap, slideExcursion: false, vacuumActivated: false, returnedToRest: false, motorActive: false, quietSinceMs: null, pauseCount: 0, pauses: [], lastMotorFallMs: null, lastSample: null };
  for (const [k,v] of Object.entries(samples)) state.current.samples[k] = v;
  state.operationalState = cpsId === 'cpslai3' ? 'WAITING' : 'PROCESSING';
}

function processCps02(state, batch, samples, prevSamples, nowMs, gap) {
  const ts = dateMs(batch.collectedAt) ?? nowMs;
  if (!state.current && rising(prevSamples, samples, 'G2BG2')) initializeCurrent(state, 'cpslai2', batch, samples, batch.collectedAt, 'G2BG2_RISING', gap);
  const c = state.current; if (!c) { state.operationalState = 'IDLE'; return null; }
  c.evidenceBatchIds.push(batch.batchId); c.coverageAdequate = c.coverageAdequate && !gap; c.windowGood = c.windowGood && ['G2BG2','G1BG1','G1BG2','G1BG3','G1BP1'].every(t=>isBool(samples[t]));
  for (const t of ['G2BG2','G1BG1','G1BG2','G1BG3','G1BP1']) if (samples[t]) c.samples[t] = samples[t];
  if (isBool(samples.G1BG1) && samples.G1BG1.value === false) c.slideExcursion = true;
  if (isBool(samples.G1BP1) && samples.G1BP1.value === true) c.vacuumActivated = true;
  const rest = isBool(samples.G1BG1) && samples.G1BG1.value === true && isBool(samples.G1BG2) && samples.G1BG2.value === false && isBool(samples.G1BG3) && samples.G1BG3.value === true && isBool(samples.G1BP1) && samples.G1BP1.value === false;
  if (rest && c.slideExcursion && c.vacuumActivated) { c.returnedToRest = true; return closeSequence(state, ts, 'RETURN_TO_REST'); }
  state.operationalState = c.slideExcursion || c.vacuumActivated ? 'PROCESSING' : 'WAITING';
  return null;
}

function processCps03(state, batch, samples, prevSamples, nowMs, gap) {
  const ts = dateMs(batch.collectedAt) ?? nowMs;
  const detected = ['G1BG1','B1BG1','B1BG2','B1BG3'].some(t=>rising(prevSamples,samples,t));
  if (!state.current && detected) {
    initializeCurrent(state,'cpslai3',batch,samples,batch.collectedAt,'PRESENCE_SENSOR_RISING',gap);
    state.current.processingStartedAtMs = null; state.current.detectionMs = ts;
  }
  const c=state.current; if(!c){state.operationalState='IDLE';return null;}
  c.evidenceBatchIds.push(batch.batchId); c.coverageAdequate=c.coverageAdequate&&!gap;
  c.windowGood=c.windowGood&&['B1BG2','B1BG3','G1KF1_A1','G1MB3'].every(t=>isBool(samples[t]));
  for(const [k,v] of Object.entries(samples)) c.samples[k]=v;
  c.observedSignals.B1BG2ObservedTrue ||= isBool(samples.B1BG2) && samples.B1BG2.value === true;
  c.observedSignals.B1BG3ObservedTrue ||= isBool(samples.B1BG3) && samples.B1BG3.value === true;
  const motor= isBool(samples.G1KF1_A1) ? samples.G1KF1_A1.value : null;
  if(motor===true){
    if(c.processingStartedAtMs===null){c.processingStartedAtMs=ts;c.firstTransportAtMs=ts;state.operationalState='PROCESSING';}
    else if(c.quietSinceMs!==null){c.pauses.push({startAt:iso(c.quietSinceMs),endAt:iso(ts),durationMs:ts-c.quietSinceMs});c.pauseCount++;c.quietSinceMs=null;}
    c.motorActive=true;
  } else if(motor===false && c.processingStartedAtMs!==null){
    c.motorActive=false;
    if(c.quietSinceMs===null)c.quietSinceMs=ts;
    if(ts-c.quietSinceMs>=3000)return closeSequence(state,ts,'MOTOR_QUIET_3000MS_AFTER_EXPLICIT_FALSE_SNAPSHOTS');
  }
  state.operationalState=c.processingStartedAtMs===null?'WAITING':'PROCESSING';
  return null;
}

function configure(state, payload) {
  const p=payload||{};
  if(state.evaluationWindow?.status==='ACTIVE'&&(p.idealCycleTimeMs!==undefined||p.plannedRestIntervals!==undefined||p.qualityMode!==undefined||p.joiningQualityMode!==undefined))return {accepted:false,reason:'ACTIVE_WINDOW_CONFIGURATION_IS_LOCKED'};
  if(p.plannedProductionTimeMs!==undefined)return {accepted:false,reason:'EXPLICIT_EVALUATION_WINDOW_REQUIRED'};
  if(p.coverageConfirmed!==undefined){if(typeof p.coverageConfirmed!=='boolean')return {accepted:false,reason:'COVERAGE_CONFIRMED_MUST_BE_BOOLEAN'};state.config.coverageConfirmed=p.coverageConfirmed;}
  if(p.idealCycleTimeMs!==undefined){const i=Number(p.idealCycleTimeMs);if(!Number.isFinite(i)||i<=0)return {accepted:false,reason:'IDEAL_CYCLE_TIME_MUST_BE_POSITIVE'};state.config.idealCycleTimeMs=i;state.config.idealCycleTimeSource=String(p.idealCycleTimeSource||'USER_CONFIGURED_REFERENCE');}
  const qualityMode=p.qualityMode!==undefined?p.qualityMode:p.joiningQualityMode;
  if(qualityMode!==undefined){if(!['OPERATIONAL_CONFORMANCE_PROXY',null].includes(qualityMode)&&qualityMode!=='SEQUENCE_CONFORMANCE_PROXY')return {accepted:false,reason:'UNSUPPORTED_QUALITY_MODE'};state.config.qualityMode=qualityMode==='SEQUENCE_CONFORMANCE_PROXY'?'OPERATIONAL_CONFORMANCE_PROXY':qualityMode;}
  if(p.plannedRestIntervals!==undefined){
    if(!Array.isArray(p.plannedRestIntervals))return {accepted:false,reason:'PLANNED_REST_INTERVALS_MUST_BE_ARRAY'};
    const valid=p.plannedRestIntervals.every(r=>dateMs(r?.startAt)!==null&&dateMs(r?.endAt)!==null&&dateMs(r.endAt)>dateMs(r.startAt));
    if(!valid)return {accepted:false,reason:'PLANNED_REST_INTERVAL_INVALID'};
    state.config.plannedRestIntervals=p.plannedRestIntervals.map(r=>({startAt:iso(dateMs(r.startAt)),endAt:iso(dateMs(r.endAt)),reason:r.reason?String(r.reason):null}));
  }
  return {accepted:true,config:state.config};
}

function startWindow(state,p,cpsId,nowMs){
  if(state.evaluationWindow?.status==='ACTIVE')return {accepted:false,reason:'EVALUATION_WINDOW_ALREADY_ACTIVE'};
  const windowId=String(p.windowId||'').trim();if(!windowId)return {accepted:false,reason:'WINDOW_ID_REQUIRED'};
  if(state.windowHistory.some(w=>w.windowId===windowId)||state.evaluationWindow?.windowId===windowId)return {accepted:false,reason:'WINDOW_ID_ALREADY_EXISTS'};
  const startedAtMs=p.startedAt===undefined?nowMs:dateMs(p.startedAt);if(startedAtMs===null||startedAtMs>nowMs)return {accepted:false,reason:'WINDOW_START_INVALID'};
  state.evaluationWindow={windowId,cpsId,status:'ACTIVE',startedAt:iso(startedAtMs),endedAt:null,batchId:p.batchId?String(p.batchId):null,operationId:p.operationId?String(p.operationId):null,configuration:{idealCycleTimeMs:state.config.idealCycleTimeMs,idealCycleTimeSource:state.config.idealCycleTimeSource,plannedRestIntervals:JSON.parse(JSON.stringify(state.config.plannedRestIntervals||[]))},time:{productiveMs:0,waitingMs:0,stoppedMs:0,plannedRestMs:0,communicationLostMs:0,noAcquisitionMs:0,observedMs:0},startedBy:p.actor?String(p.actor):null};
  state.config.coverageConfirmed=false;
  return {accepted:true,action:'START_EVALUATION_WINDOW',window:state.evaluationWindow};
}
function endWindow(state,p,nowMs){
  const w=state.evaluationWindow;if(!w||w.status!=='ACTIVE')return {accepted:false,reason:'NO_ACTIVE_EVALUATION_WINDOW'};
  if(p.windowId&&String(p.windowId)!==w.windowId)return {accepted:false,reason:'WINDOW_ID_MISMATCH'};
  const endedAtMs=p.endedAt===undefined?nowMs:dateMs(p.endedAt);if(endedAtMs===null||endedAtMs<Date.parse(w.startedAt)||endedAtMs>nowMs)return {accepted:false,reason:'WINDOW_END_INVALID'};
  w.status='COMPLETED';w.endedAt=iso(endedAtMs);w.endedBy=p.actor?String(p.actor):null;
  state.windowHistory.push(JSON.parse(JSON.stringify(w)));state.windowHistory=state.windowHistory.slice(-128);
  return {accepted:true,action:'END_EVALUATION_WINDOW',window:w};
}
function recordQuality(state,p,cpsId,nowMs){
  const w=state.evaluationWindow;const evidenceId=String(p.evidenceId||'').trim();
  if(!w||!w.windowId)return {accepted:false,reason:'EVALUATION_WINDOW_REQUIRED'};
  if(String(p.windowId||'')!==w.windowId)return {accepted:false,reason:'WINDOW_ID_MISMATCH'};
  if(!evidenceId)return {accepted:false,reason:'QUALITY_EVIDENCE_ID_REQUIRED'};
  if(state.qualityConfirmations.some(e=>e.evidenceId===evidenceId))return {accepted:false,reason:'QUALITY_EVIDENCE_ID_ALREADY_EXISTS'};
  if(typeof p.conforming!=='boolean')return {accepted:false,reason:'QUALITY_CONFORMITY_MUST_BE_BOOLEAN'};
  const evidenceType=String(p.evidenceType||'').toUpperCase();
  if(!['SENSOR_INDEPENDENT','HUMAN_IN_PERSON'].includes(evidenceType))return {accepted:false,reason:'QUALITY_EVIDENCE_TYPE_UNSUPPORTED'};
  const item={evidenceId,windowId:w.windowId,cpsId,conforming:p.conforming,evidenceType,scopeType:String(p.scopeType||'WINDOW').toUpperCase(),scopeId:p.scopeId?String(p.scopeId):w.windowId,confirmedAt:p.confirmedAt&&dateMs(p.confirmedAt)!==null?p.confirmedAt:iso(nowMs),confirmedBy:p.confirmedBy?String(p.confirmedBy):null,evidenceRef:p.evidenceRef?String(p.evidenceRef):null};
  state.qualityConfirmations.push(item);state.qualityConfirmations=state.qualityConfirmations.slice(-2048);
  return {accepted:true,action:'RECORD_QUALITY_EVIDENCE',qualityEvidence:item};
}
function applyControl(state,p,cpsId,nowMs){
  const action=String(p.action||'CONFIGURE').toUpperCase();
  if(action==='CONFIGURE')return configure(state,p);
  if(action==='START_EVALUATION_WINDOW')return startWindow(state,p,cpsId,nowMs);
  if(action==='END_EVALUATION_WINDOW')return endWindow(state,p,nowMs);
  if(action==='RECORD_QUALITY_EVIDENCE')return recordQuality(state,p,cpsId,nowMs);
  return {accepted:false,reason:'UNSUPPORTED_CONTROL_ACTION'};
}

function accountOperationalInterval(state, cpsId, atMs, gap, nextAcquisition) {
  const timing = state.operationalTiming;

  if (timing.startedAt === null) {
    timing.startedAt = iso(atMs);
  }

  const previousAt = dateMs(timing.lastAccountedAt);
  timing.lastAccountedAt = iso(atMs);

  if (previousAt === null || atMs <= previousAt) return;

  const duration = atMs - previousAt;

  if (state.communication === 'COMMUNICATION_LOST') {
    timing.noAcquisitionTimeMs += timing.pendingQuietTimeMs;
    timing.pendingQuietTimeMs = 0;
    timing.communicationLostTimeMs += duration;
    return;
  }

  if (
    gap ||
    
    state.acquisition !== 'GOOD' ||
    nextAcquisition !== 'GOOD'
  ) {
    timing.noAcquisitionTimeMs += timing.pendingQuietTimeMs;
    timing.pendingQuietTimeMs = 0;
    timing.noAcquisitionTimeMs += duration;
    return;
  }

  const current = state.current;

  if (!current) {
    timing.inactiveTimeMs += duration;
    return;
  }

  if (cpsId === 'cpslai2') {
    if (state.operationalState === 'PROCESSING') {
      timing.productiveTimeMs += duration;
    } else {
      timing.waitingTimeMs += duration;
    }
    return;
  }

  if (current.processingStartedAtMs === null) {
    timing.waitingTimeMs += duration;
  } else if (current.motorActive === true) {
    timing.productiveTimeMs += duration;
  } else {
    timing.pendingQuietTimeMs += duration;
  }
}

function resolveOperationalQuietTime(state, cpsId, completed) {
  if (cpsId !== 'cpslai3') return;

  const timing = state.operationalTiming;

  if (timing.pendingQuietTimeMs <= 0) return;

  if (completed) {
    if (completed.sequenceStatus === 'COMPLETED') {
      timing.confirmationTimeMs += timing.pendingQuietTimeMs;
    } else {
      timing.noAcquisitionTimeMs += timing.pendingQuietTimeMs;
    }
    timing.pendingQuietTimeMs = 0;
  } else if (state.current?.motorActive === true) {
    timing.pausedTimeMs += timing.pendingQuietTimeMs;
    timing.pendingQuietTimeMs = 0;
  }
}

function accumulateQualifiedOperationalSequence(
  state, hadSequence, completed, atMs
) {
  const acc = state.operationalOeeState;
  const timing = state.operationalTiming;

  if (!hadSequence && state.current) {
    acc.sequenceBaseline = {
      sequenceId: state.current.sequenceId,
      startedAt: iso(atMs),
      productiveTimeMs: timing.productiveTimeMs,
      waitingTimeMs: timing.waitingTimeMs,
      pausedTimeMs: timing.pausedTimeMs,
      confirmationTimeMs: timing.confirmationTimeMs,
      noAcquisitionTimeMs: timing.noAcquisitionTimeMs,
      communicationLostTimeMs: timing.communicationLostTimeMs
    };
  }

  if (!completed) return;

  const baseline = acc.sequenceBaseline;
  acc.sequenceBaseline = null;
  acc.updatedAt = iso(atMs);

  if (
    !baseline ||
    baseline.sequenceId !== completed.sequenceId
  ) {
    acc.excludedSequences++;
    return;
  }

  const productive =
    timing.productiveTimeMs - baseline.productiveTimeMs;

  const waiting =
    timing.waitingTimeMs - baseline.waitingTimeMs;

  const paused =
    timing.pausedTimeMs - baseline.pausedTimeMs;

  const confirmation =
    timing.confirmationTimeMs - baseline.confirmationTimeMs;

  const acquisitionGap =
    timing.noAcquisitionTimeMs - baseline.noAcquisitionTimeMs;

  const communicationLoss =
    timing.communicationLostTimeMs -
    baseline.communicationLostTimeMs;

  if (
    completed.sequenceStatus === 'INDETERMINATE_SEQUENCE' ||
    acquisitionGap !== 0 ||
    communicationLoss !== 0 ||
    completed.conformity === null
  ) {
    acc.indeterminateSequences++;
    acc.excludedSequences++;
    return;
  }

  if (completed.sequenceStatus !== 'COMPLETED') {
    if (completed.conformity === false) {
      acc.excludedNonConformingSequences =
        (acc.excludedNonConformingSequences ?? 0) + 1;
    }
    acc.excludedSequences++;
    return;
  }

  if (
    ![productive, waiting, paused, confirmation]
      .every(v => Number.isFinite(v) && v >= 0) ||
    productive <= 0
  ) {
    acc.excludedSequences++;
    return;
  }

  if (!acc.startedAt) {
    acc.startedAt = baseline.startedAt;
  }

  acc.qualifiedProductiveTimeMs += productive;
  acc.qualifiedWaitingTimeMs += waiting;
  acc.qualifiedPausedTimeMs += paused;
  acc.qualifiedConfirmationTimeMs += confirmation;

  acc.completedSequences++;

  if (
    completed.conformity === true &&
    completed.category !== 'UNKNOWN_CLASSIFICATION' &&
    completed.category !== 'INSUFFICIENT_EVIDENCE'
  ) {
    acc.conformingSequences++;
  } else if (completed.conformity === false) {
    acc.nonConformingSequences++;
  } else {
    acc.indeterminateSequences++;
    acc.qualifiedIndeterminateSequences =
      (acc.qualifiedIndeterminateSequences ?? 0) + 1;
  }

  acc.lastQualifiedAt = iso(atMs);
  acc.lastQualifiedSequenceId = completed.sequenceId;
}

function accountWindowInterval(state,atMs,gap,currentAcquisition){
  const w=state.evaluationWindow;if(!w||w.status!=='ACTIVE'||!state.lastBatchAt)return;
  const previousAt=dateMs(state.lastBatchAt);if(previousAt===null||atMs<=previousAt)return;
  const intervalStart=Math.max(previousAt,dateMs(w.startedAt));const duration=atMs-intervalStart;if(duration<=0)return;
  if(gap){w.time.noAcquisitionMs+=duration;return;}
  if(state.communication==='COMMUNICATION_LOST'){w.time.communicationLostMs+=duration;return;}
  if(state.acquisition!=='GOOD'||currentAcquisition!=='GOOD'){w.time.noAcquisitionMs+=duration;return;}
  if(state.operationalState==='PROCESSING')w.time.productiveMs+=duration;
  else if(state.operationalState==='WAITING')w.time.waitingMs+=duration;
  else w.time.stoppedMs+=duration;
  w.time.observedMs+=duration;
}

function buildOperationalOee(state, cpsId) {
  const acc = state.operationalOeeState;
  const reference = OPERATIONAL_OEE_REFERENCES[cpsId];

  const productive = acc.qualifiedProductiveTimeMs;
  const waiting = acc.qualifiedWaitingTimeMs;
  const paused = acc.qualifiedPausedTimeMs;

  const operationalTime = productive + waiting + paused;

  const completed = acc.completedSequences;
  const conforming = acc.conformingSequences;
  const nonConforming = acc.nonConformingSequences;

  const evaluated = conforming + nonConforming;

  const availability = operationalTime > 0
    ? productive / operationalTime
    : null;

  const rawPerformance =
    reference && productive > 0 && completed > 0
      ? reference.referenceTimeMs * completed / productive
      : null;

  const performance = rawPerformance !== null
    ? Math.min(1, Math.max(0, rawPerformance))
    : null;

  const conformityComplete =
    completed > 0 &&
    evaluated === completed;

  const quality = conformityComplete
    ? conforming / evaluated
    : null;

  const current =
    availability !== null &&
    performance !== null &&
    quality !== null
      ? availability * performance * quality
      : null;

  const totalClosed =
    completed + acc.excludedSequences;

  const temporalCoverage = totalClosed > 0
    ? completed / totalClosed
    : null;

  const conformityCoverage = totalClosed > 0
    ? evaluated / totalClosed
    : null;

  return {
    schemaVersion: '1.0',
    cpsId,

    calculationType: 'OPERATIONAL_OEE_PROXY',

    calculationState: current === null
      ? 'INSUFFICIENT_EVIDENCE'
      : 'OPERATIONAL_OEE_PROXY',

    evidenceOrigin: 'PHYSICAL_OPCUA',

    source: 'QUALIFIED_PHYSICAL_OPERATIONAL_SEQUENCES',

    oee: {
      current,
      availability,
      performance,
      quality
    },

    performanceEvidence: {
      reference,
      rawPerformance,
      capped: rawPerformance !== null &&
        rawPerformance > 1
    },

    qualityEvidence: {
      type: 'OBSERVATIONAL_SEQUENCE_CONFORMITY',
      productQualityValidated: false,
      conforming,
      nonConforming,
      evaluated,
      qualifiedPopulation: completed,
      conformityComplete,
      qualifiedConformityCoverage:
        completed > 0 ? evaluated / completed : null
    },

    timing: {
      productiveTimeMs: productive,
      waitingTimeMs: waiting,
      pausedTimeMs: paused,
      confirmationTimeMs:
        acc.qualifiedConfirmationTimeMs,
      operationalTimeMs: operationalTime,

      externalInactivityExcluded: true,
      confirmationTimeExcluded: true,
      acquisitionGapsExcluded: true
    },

    sequenceCounts: {
      completed,
      conforming,
      nonConforming,
      indeterminate: acc.indeterminateSequences,
      excluded: acc.excludedSequences,
      excludedNonConforming:
        acc.excludedNonConformingSequences ?? 0,
      qualifiedIndeterminate:
        acc.qualifiedIndeterminateSequences ?? 0
    },

    coverage: {
      totalClosedSequences: totalClosed,
      temporalCoverage,
      conformityCoverage
    },

    measurementWindow: {
      startedAt: acc.startedAt,
      updatedAt: acc.updatedAt,
      lastQualifiedAt: acc.lastQualifiedAt ?? null,
      basis: 'QUALIFIED_OPERATIONAL_SEQUENCES',
      plannedDemandRequired: false,
      lifecyclePhaseUsed: false,
      operationModeUsed: false
    },

    communication: {
      state: state.communication,
      acquisition: state.acquisition,
      lastBatchAt: state.lastBatchAt
    },

    lastQualifiedSequenceId:
      acc.lastQualifiedSequenceId
  };
}

function resolveOperationalOee(state, cpsId) {
  const acc = state.operationalOeeState;
  const result = buildOperationalOee(state, cpsId);

  const communicationReady =
    state.communication === 'CONNECTED';

  const acquisitionReady =
    state.acquisition === 'GOOD';

  const hasValidIndicators =
    Number.isFinite(result.oee.current);

  const previous = acc.lastValidIndicators;

  const newQualifiedSequence =
    Boolean(acc.lastQualifiedSequenceId) &&
    acc.lastQualifiedSequenceId !==
      previous?.lastQualifiedSequenceId;

  const canUpdate =
    communicationReady &&
    acquisitionReady &&
    hasValidIndicators &&
    newQualifiedSequence;

  if (canUpdate) {
    acc.lastValidIndicators = {
      snapshotVersion: 2,
      ...JSON.parse(JSON.stringify(result)),
      calculatedAt:
        acc.lastQualifiedAt ?? acc.updatedAt,
      lastQualifiedSequenceId:
        acc.lastQualifiedSequenceId
    };
  }

  const retained =
    acc.lastValidIndicators?.snapshotVersion === 2
      ? acc.lastValidIndicators
      : null;

  const latestInconclusive =
    Boolean(retained) &&
    !hasValidIndicators;

  let indicatorState;

  if (state.communication === 'COMMUNICATION_LOST') {
    indicatorState = 'COMMUNICATION_LOST';
  } else if (!communicationReady || !acquisitionReady) {
    indicatorState = 'INSUFFICIENT_ACQUISITION';
  } else if (!retained) {
    indicatorState = 'INSUFFICIENT_EVIDENCE';
  } else if (canUpdate) {
    indicatorState = 'OPERATIONAL_OEE_PROXY';
  } else if (latestInconclusive) {
    indicatorState = 'INCONCLUSIVE_HOLD';
  } else if (state.current) {
    indicatorState = 'ACTIVE_HOLD';
  } else {
    indicatorState = 'INACTIVE_HOLD';
  }

  const evidenceCurrent =
    communicationReady && acquisitionReady;

  const unavailable = {
    current: null,
    availability: null,
    performance: null,
    quality: null
  };

  return {
    ...result,

    performanceEvidence: JSON.parse(JSON.stringify(
      retained?.performanceEvidence ??
      result.performanceEvidence
    )),

    qualityEvidence: JSON.parse(JSON.stringify(
      retained?.qualityEvidence ??
      result.qualityEvidence
    )),

    timing: JSON.parse(JSON.stringify(
      retained?.timing ?? result.timing
    )),

    sequenceCounts: JSON.parse(JSON.stringify(
      retained?.sequenceCounts ??
      result.sequenceCounts
    )),

    measurementWindow: JSON.parse(JSON.stringify(
      retained?.measurementWindow ??
      result.measurementWindow
    )),

    lastQualifiedSequenceId:
      retained?.lastQualifiedSequenceId ??
      result.lastQualifiedSequenceId,

    currentAccumulatedEvidence:
      JSON.parse(JSON.stringify(result)),

    calculationState: indicatorState,

    coverage: retained
      ? { ...retained.coverage }
      : { ...result.coverage },

    currentEvidenceCoverage: {
      ...result.coverage
    },

    coverageBasis: retained
      ? 'LAST_VALID_INDICATORS'
      : 'CURRENT_ACCUMULATED_EVIDENCE',

    oee: evidenceCurrent && retained
      ? { ...retained.oee }
      : unavailable,

    lastValidIndicators: retained
      ? JSON.parse(JSON.stringify(retained))
      : null,

    validity: {
      state: indicatorState,
      communicationReady,
      acquisitionReady,
      evidenceCurrent,
      indicatorsUpdated: canUpdate,
      retained: Boolean(retained) && !canUpdate,
      latestInconclusive,
      calculatedAt: retained?.calculatedAt ?? null,
      lastBatchAt: state.lastBatchAt,
      awaitingSequenceCompletion:
        Boolean(state.current)
    }
  };
}

function evaluateOperationalHealth(sequence) {

  if (!sequence) return null;

  const cpsId = sequence.cpsId;

  if (!['cpslai2', 'cpslai3'].includes(cpsId)) {
    return null;
  }

  const detection = dateMs(sequence.detectionAt);
  const processing = dateMs(sequence.processingStartedAt);
  const completion = dateMs(sequence.completedAt);

  const timestampsValid =
    detection !== null &&
    processing !== null &&
    completion !== null;

  const ordered =
    timestampsValid &&
    detection <= processing &&
    processing < completion;

  const positiveDuration =
    Number.isFinite(sequence.durationMs) &&
    sequence.durationMs > 0;

  const durationConsistent =
    ordered &&
    positiveDuration &&
    sequence.durationMs === completion - processing;

  const temporalChecks = {
    timestampsValid,
    ordered,
    positiveDuration,
    durationConsistent
  };

  const additionalCriterion =
    cpsId === 'cpslai2'
      ? {
          id: 'ACTUATOR_PHYSICAL_CONSISTENCY',
          reason: 'PHYSICAL_RULE_NOT_YET_QUALIFIED'
        }
      : {
          id: 'PHYSICAL_DESTINATION_CONFIRMATION',
          reason: 'INDEPENDENT_DESTINATION_EVIDENCE_UNAVAILABLE'
        };

  let criterionState = 'NOT_EVALUATED';
  let reason = 'INSUFFICIENT_PHYSICAL_EVIDENCE';

  if (
    sequence.sequenceStatus === 'INDETERMINATE_SEQUENCE'
  ) {
    reason = 'INDETERMINATE_SEQUENCE';

  } else if (!durationConsistent) {
    reason = 'INVALID_TEMPORAL_EVIDENCE';

  } else if (
    cpsId === 'cpslai3' &&
    !['SILVER', 'RED', 'BLACK'].includes(sequence.category)
  ) {
    reason = 'UNQUALIFIED_SORTING_CLASSIFICATION';

  } else if (
    sequence.sequenceStatus === 'COMPLETED' &&
    sequence.conformity === true
  ) {
    criterionState = 'CONFORMING';
    reason = 'QUALIFIED_OBSERVATIONAL_SEQUENCE';
  }

  const criterion = {
    id: 'QUALIFIED_PRODUCTIVE_SEQUENCE',
    state: criterionState,
    reason,
    sequenceId: sequence.sequenceId,
    detectionAt: sequence.detectionAt,
    processingStartedAt: sequence.processingStartedAt,
    completedAt: sequence.completedAt,
    durationMs: sequence.durationMs,
    temporalChecks,
    category: sequence.category ?? null,
    evidenceBatchIds: [
      ...new Set(sequence.evidenceBatchIds || [])
    ]
  };

  const criteria = [
    criterion,
    {
      ...additionalCriterion,
      state: 'NOT_EVALUATED'
    }
  ];

  const evaluated = criteria.filter(c =>
    c.state === 'CONFORMING' ||
    c.state === 'NON_CONFORMING'
  );

  const conforming = evaluated.filter(c =>
    c.state === 'CONFORMING'
  );

  const nonConforming = evaluated.filter(c =>
    c.state === 'NON_CONFORMING'
  );

  const notEvaluated = criteria.filter(c =>
    c.state === 'NOT_EVALUATED'
  );

  const score = evaluated.length
    ? 100 * conforming.length / evaluated.length
    : null;

  const healthState =
    score === null
      ? 'INSUFFICIENT_EVIDENCE'
      : nonConforming.length > 0
        ? 'QUALIFIED_NON_CONFORMING'
        : 'QUALIFIED_HEALTHY';

  return {
    schemaVersion: '1.0',
    cpsId,

    evaluationId: sequence.sequenceId,

    healthType:
      'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',

    method:
      'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',

    score,
    health: score,
    current: score,
    healthState,

    lastEvidenceAt: sequence.completedAt,

    criteria: {
      evaluated,

      conforming: conforming.map(c => c.id),

      nonConforming: nonConforming.map(c => c.id),

      notEvaluated,

      counts: {
        conforming: conforming.length,
        evaluated: evaluated.length,
        nonConforming: nonConforming.length,
        notEvaluated: notEvaluated.length
      },

      coverage: {
        evaluated: evaluated.length,
        defined: criteria.length,
        ratio: evaluated.length / criteria.length
      }
    },

    evidence: {
      evidenceOrigin: 'PHYSICAL_OPCUA',

      evidenceStatus: score === null
        ? 'INSUFFICIENT_EVIDENCE'
        : 'QUALIFIED_PHYSICAL_EVIDENCE',

      mechanicalHealthAvailable: false,
      productQualityValidated: false,

      sequenceStatus: sequence.sequenceStatus,
      sequenceId: sequence.sequenceId,

      temporalChecks
    }
  };
}

function resolveOperationalHealth(
  state, cpsId, completed = null, nowMs = Date.now()
) {

  state.operationalHealthState ||= emptyOperationalHealthState();

  const memory = state.operationalHealthState;

  const communicationReady =
    state.communication === 'CONNECTED';

  const acquisitionReady =
    state.acquisition === 'GOOD';

  const evidenceCurrent =
    communicationReady && acquisitionReady;

  let updated = false;

  const completedAtMs = dateMs(completed?.completedAt);

  const previousEvaluationAtMs = dateMs(
    memory.lastAssessment?.lastEvidenceAt
  );

  const chronologicalEvaluation =
    completedAtMs !== null &&
    completedAtMs <= nowMs &&
    (
      previousEvaluationAtMs === null ||
      completedAtMs > previousEvaluationAtMs
    );

  if (
    completed &&
    completed.cpsId === cpsId &&
    completed.sequenceId &&
    completed.sequenceId !== memory.lastEvaluationId &&
    chronologicalEvaluation
  ) {

    const assessment =
      evaluateOperationalHealth(completed);

    if (assessment) {

      memory.lastEvaluationId =
        completed.sequenceId;

      memory.lastAssessment = {
        ...assessment,
        calculatedAt: iso(nowMs)
      };

      if (
        evidenceCurrent &&
        Number.isFinite(assessment.score)
      ) {

        memory.lastValidHealth =
          JSON.parse(
            JSON.stringify(memory.lastAssessment)
          );

        memory.qualifiedEvaluations++;
        updated = true;

      } else {

        memory.inconclusiveEvaluations++;
      }
    }
  }

  const retained = memory.lastValidHealth;
  const latest = memory.lastAssessment;

  const latestInconclusive = Boolean(
    latest &&
    (
      !retained ||
      latest.evaluationId !== retained.evaluationId
    )
  );

  let healthState;

  if (state.communication === 'COMMUNICATION_LOST') {

    healthState = 'COMMUNICATION_LOST';

  } else if (!evidenceCurrent) {

    healthState = state.lastBatchAt
      ? 'INSUFFICIENT_ACQUISITION'
      : 'INSUFFICIENT_EVIDENCE';

  } else if (!retained) {

    healthState = 'INSUFFICIENT_EVIDENCE';

  } else if (updated) {

    healthState = retained.healthState;

  } else if (latestInconclusive) {

    healthState = 'INCONCLUSIVE_HOLD';

  } else if (state.current) {

    healthState = 'ACTIVE_HOLD';

  } else {

    healthState = 'INACTIVE_HOLD';
  }

  const score =
    evidenceCurrent && retained
      ? retained.score
      : null;

  const additionalCriterion =
    cpsId === 'cpslai2'
      ? 'ACTUATOR_PHYSICAL_CONSISTENCY'
      : 'PHYSICAL_DESTINATION_CONFIRMATION';

  const emptyCriteria = {
    evaluated: [],
    conforming: [],
    nonConforming: [],
    notEvaluated: [
      {
        id: 'QUALIFIED_PRODUCTIVE_SEQUENCE',
        reason: 'NO_QUALIFIED_SEQUENCE'
      },
      {
        id: additionalCriterion,
        reason: 'PHYSICAL_RULE_NOT_YET_QUALIFIED'
      }
    ],
    counts: {
      conforming: 0,
      evaluated: 0,
      nonConforming: 0,
      notEvaluated: 2
    },
    coverage: {
      evaluated: 0,
      defined: 2,
      ratio: 0
    }
  };

  return {
    schemaVersion: '1.0',
    cpsId,
    timestamp: iso(nowMs),

    healthType:
      'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH',

    method:
      'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1',

    producerComponent:
      'CPS_LAI_PHYSICAL_OEE_HEALTH_V1',

    source: 'LOCAL_PHYSICAL_TELEMETRY',
    evidenceOrigin: 'PHYSICAL_OPCUA',

    health: score,
    current: score,
    score,

    healthState,

    evaluationState: evidenceCurrent
      ? healthState
      : 'UNAVAILABLE',

    calculatedAt: score !== null
      ? retained.calculatedAt
      : null,

    lastValidAt:
      retained?.calculatedAt ?? null,

    lastEvidenceAt:
      latest?.lastEvidenceAt ?? null,

    criteria:
      retained?.criteria ??
      latest?.criteria ??
      emptyCriteria,

    latestAssessment:
      latest
        ? JSON.parse(JSON.stringify(latest))
        : null,

    lastValidHealth:
      retained
        ? JSON.parse(JSON.stringify(retained))
        : null,

    communication: {
      state: state.communication,
      dataFresh: communicationReady,
      lastBatchAt: state.lastBatchAt
    },

    acquisition: {
      state: state.acquisition,
      complete: acquisitionReady
    },

    validity: {
      evidenceCurrent,
      indicatorsUpdated: updated,
      retained: Boolean(retained) && !updated,
      latestInconclusive,
      awaitingSequenceCompletion:
        Boolean(state.current)
    },

    evidence: {
      evidenceStatus: !evidenceCurrent
        ? 'UNAVAILABLE'
        : latestInconclusive
          ? 'LATEST_ASSESSMENT_INCONCLUSIVE'
          : retained
            ? 'QUALIFIED_PHYSICAL_EVIDENCE'
            : 'INSUFFICIENT_EVIDENCE',

      mechanicalHealthAvailable: false,
      productQualityValidated: false,

      qualifiedEvaluations:
        memory.qualifiedEvaluations,

      inconclusiveEvaluations:
        memory.inconclusiveEvaluations,

      lastEvaluationId:
        memory.lastEvaluationId
    }
  };
}

function buildOutputs(state,cpsId,nowMs,coverage,completed=null) {
  const window=state.evaluationWindow;const windowStart=window?Date.parse(window.startedAt):null;const windowEnd=window?.endedAt?Date.parse(window.endedAt):nowMs;
  const cycles=state.cycles.filter(c=>c.cpsId===cpsId&&windowStart!==null&&dateMs(c.completedAt)>=windowStart&&dateMs(c.completedAt)<=windowEnd), durs=cycles.filter(c=>c.sequenceStatus==='COMPLETED'&&Number.isFinite(c.durationMs)).map(c=>c.durationMs);
  const runTimeMs=durs.reduce((a,b)=>a+b,0), totalCount=cycles.filter(c=>c.sequenceStatus==='COMPLETED').length;
  const plannedRestIntervals=window?.configuration?.plannedRestIntervals||[];
  const plannedRest=window?plannedRestIntervals.reduce((sum,r)=>sum+Math.max(0,Math.min(windowEnd,dateMs(r.endAt))-Math.max(windowStart,dateMs(r.startAt))),0):null;
  if(window&&Number.isFinite(plannedRest))window.time.plannedRestMs=plannedRest;
  const planned=window?Math.max(0,windowEnd-windowStart-plannedRest):null;
  const hasCoverageLoss=Boolean((window?.time?.communicationLostMs||0)>0||(window?.time?.noAcquisitionMs||0)>0);
  const availabilityReady=Number.isFinite(planned)&&planned>0&&coverage===true&&state.config.coverageConfirmed===true&&!hasCoverageLoss&&window?.status==='COMPLETED';
  const productive=window?.time?.productiveMs||0;
  const availability=availabilityReady?Math.max(0,Math.min(1,productive/planned)):null;
  const ideal=window?.configuration?.idealCycleTimeMs??state.config.idealCycleTimeMs;
  const performance=Number.isFinite(ideal)&&ideal>0&&runTimeMs>0&&totalCount>0?Math.max(0,Math.min(1,(ideal*totalCount)/runTimeMs)):null;
  const empirical=LIMITS[cpsId].empiricalCycleMs;
  const empiricalPerformance=runTimeMs>0&&totalCount>0?Math.max(0,Math.min(1,(empirical.mean*totalCount)/runTimeMs)):null;
  const classified=cycles.filter(c=>c.cpsId==='cpslai3'&&['SILVER','RED','BLACK','UNKNOWN_CLASSIFICATION','INSUFFICIENT_EVIDENCE'].includes(c.category));
  let quality=null, qualityState='NOT_AVAILABLE', qualityEvidence;
  const confirmations=state.qualityConfirmations.filter(e=>e.cpsId===cpsId&&e.windowId===window?.windowId);
  if(confirmations.length){
    quality=confirmations.filter(e=>e.conforming).length/confirmations.length;
    const types=[...new Set(confirmations.map(e=>e.evidenceType))];qualityState=types.length===1&&types[0]==='SENSOR_INDEPENDENT'?'SENSOR_CONFIRMED':'HUMAN_CONFIRMED';
    qualityEvidence={type:qualityState,productQualityValidated:true,windowId:window.windowId,denominator:confirmations.length,goodCount:confirmations.filter(e=>e.conforming).length,rejectCount:confirmations.filter(e=>!e.conforming).length,evidenceTypes:types,confirmations};
  } else if(state.config.qualityMode==='OPERATIONAL_CONFORMANCE_PROXY'){
    const qn=cycles.filter(c=>['COMPLETED','INCOMPLETE_SEQUENCE','INDETERMINATE_SEQUENCE'].includes(c.sequenceStatus));
    if(qn.length){quality=qn.filter(c=>c.conformity===true).length/qn.length;qualityState='OPERATIONAL_SEQUENCE_CONFORMANCE_PROXY';}
    qualityEvidence={type:'OPERATIONAL_CONFORMANCE_PROXY',productQualityValidated:false,denominator:qn.length,goodCount:qn.filter(c=>c.conformity===true).length,rejectCount:qn.filter(c=>c.conformity===false).length};
  } else if(cpsId==='cpslai3') qualityEvidence={type:'SORTING_CLASSIFICATION_CANDIDATE',productQualityValidated:false,classifiedCount:classified.filter(c=>['SILVER','RED','BLACK'].includes(c.category)).length,unknownClassificationCount:classified.filter(c=>c.category==='UNKNOWN_CLASSIFICATION').length,insufficientEvidenceCount:classified.filter(c=>c.category==='INSUFFICIENT_EVIDENCE').length,destinationConfirmedCount:0,reason:'No per-piece independent destination confirmation supplied to this adapter.'};
  else qualityEvidence={type:'NOT_CONFIGURED',productQualityValidated:false,reason:'JOINING_QUALITY_PROXY_NOT_EXPLICITLY_CONFIGURED'};
  const oeeCurrent=availability!==null&&performance!==null&&quality!==null?availability*performance*quality:null;
  const oeeState=oeeCurrent===null?'PARTIAL':qualityEvidence.productQualityValidated?'EXPERIMENTAL_OEE_CONFIRMED':'OPERATIONAL_OEE_PROXY';
  const gapCount=state.lastBatchGap===true?1:0;
  const commState=state.communication;
  const base={schemaVersion:'1.0',cpsId,timestamp:iso(nowMs),source:'LOCAL_PHYSICAL_TELEMETRY',evidenceOrigin:'PHYSICAL_OPCUA',producerComponent:'CPS_LAI_PHYSICAL_OEE_HEALTH_V1',provenance:{sourceTopic:`${cpsId}/physical/batch`,lastBatchId:state.lastBatchId,lastCollectedAt:state.lastBatchAt,temporalAuthority:'collectedAt',sourceTimestampPreserved:true}};
  const status={...base,operationalState:state.operationalState,operationalStateEvidence:{sequenceId:state.current?.sequenceId||state.cycles.at(-1)?.sequenceId||null,reason:state.operationalState,sequenceStatus:state.cycles.at(-1)?.sequenceStatus||null,communicationState:commState,acquisitionState:state.acquisition,acquisitionGap:gapCount>0}};
  const oee={...base,windowId:window?.windowId||null,evaluationWindow:window?{windowId:window.windowId,status:window.status,startedAt:window.startedAt,endedAt:window.endedAt,batchId:window.batchId,operationId:window.operationId}:null,calculationState:oeeState,evidenceStatus:oeeState==='PARTIAL'?'PARTIAL_PHYSICAL_OEE_EVIDENCE':oeeState==='EXPERIMENTAL_OEE_CONFIRMED'?'EXPERIMENTAL_PHYSICAL_OEE_CONFIRMED':'PHYSICAL_OEE_PROXY',oee:{current:oeeCurrent,availability,performance,quality},componentStatus:{availability:availabilityReady?'EXPLICIT_WINDOW_OBSERVED':'NOT_AVAILABLE',performance:performance!==null?'CONFIGURED_REFERENCE':empiricalPerformance!==null?'EMPIRICAL_REFERENCE_PROXY':'NOT_AVAILABLE',quality:qualityState},time:{plannedProductionTimeMs:planned,runTimeMs:productive,productiveTimeMs:productive,stoppedTimeMs:window?.time?.stoppedMs??null,waitingTimeMs:window?.time?.waitingMs??null,plannedRestTimeMs:window?.time?.plannedRestMs??null,communicationLostTimeMs:window?.time?.communicationLostMs??null,noAcquisitionTimeMs:window?.time?.noAcquisitionMs??null},production:{totalCount,completedSequences:cycles.filter(c=>c.sequenceStatus==='COMPLETED').length,incompleteSequences:cycles.filter(c=>c.sequenceStatus==='INCOMPLETE_SEQUENCE').length,indeterminateSequences:cycles.filter(c=>c.sequenceStatus==='INDETERMINATE_SEQUENCE').length,conformingCount:confirmations.filter(e=>e.conforming).length,nonConformingCount:confirmations.filter(e=>!e.conforming).length,averageCycleTimeMs:mean(durs),medianCycleTimeMs:median(durs),minimumCycleTimeMs:durs.length?Math.min(...durs):null,maximumCycleTimeMs:durs.length?Math.max(...durs):null},reference:{idealCycleTimeMs:ideal,source:window?.configuration?.idealCycleTimeSource??state.config.idealCycleTimeSource,empiricalMeanCycleTimeMs:empirical.mean,empiricalPerformanceProxy:empiricalPerformance,empiricalEvidenceStatus:'EXPERIMENTAL_REFERENCE_NOT_IDEAL_CYCLE_TIME',durationRangeMs:[empirical.min,empirical.max],nominalAcquisitionIntervalMs:LIMITS[cpsId].intervalMs},quality:qualityEvidence,missingInputs:[...(availability===null?['COMPLETED_EXPLICIT_WINDOW_WITH_CONFIRMED_COVERAGE']:[]),...(performance===null?['EXPLICIT_IDEAL_CYCLE_TIME']:[]),...(quality===null?['INDEPENDENT_OR_EXPLICIT_QUALITY_EVIDENCE']:[])]};
  const operationalOee = resolveOperationalOee(
    state, cpsId
  );

  const operationalHealth = resolveOperationalHealth(
    state, cpsId, completed, nowMs
  );

  return {
    status,
    oee: {
      ...oee,
      operationalOee: {
        ...base,
        ...operationalOee
      }
    },
    health: {
      ...base,
      ...operationalHealth,
      acquisition: {
        ...operationalHealth.acquisition,
        lastGap: state.lastBatchGap === true
      }
    }
  };
}

function processMessage(existingState,message,now=Date.now()){
 const state=ensureState(existingState&&existingState.schemaVersion===1?existingState:emptyState());
 const input=message?.payload&&typeof message.payload==='object'?message.payload:{};
 if(String(message?.topic||'').startsWith('watchdog/')){const cpsId=message.topic.endsWith('cpslai2')?'cpslai2':message.topic.endsWith('cpslai3')?'cpslai3':null;if(!cpsId)return {state,ignored:true,reason:'WATCHDOG_CPS_REQUIRED'};const interval=LIMITS[cpsId].intervalMs;const age=state.lastBatchAt?now-Date.parse(state.lastBatchAt):null;if(age===null||age>interval*4){state.communication='COMMUNICATION_LOST';state.acquisition='COMMUNICATION_LOST';if(state.current)state.current.coverageAdequate=false;}return {state,outputs:buildOutputs(state,cpsId,now,false),watchdog:{ageMs:age,communication:state.communication}};}
 if(message?.topic==='control/cpslai2'||message?.topic==='control/cpslai3'){
   const cpsId=message.topic.includes('cpslai2')?'cpslai2':'cpslai3';const result=applyControl(state,input,cpsId,now);const outputs=buildOutputs(state,cpsId,now,state.config.coverageConfirmed===true);
   if(result.accepted&&result.action==='END_EVALUATION_WINDOW'){
     const historyEntry=state.windowHistory.find(w=>w.windowId===result.window.windowId);
     if(historyEntry){const { operationalOee, ...explicitWindowOee } = outputs.oee;
        historyEntry.result=JSON.parse(JSON.stringify(explicitWindowOee));historyEntry.qualityConfirmations=state.qualityConfirmations.filter(e=>e.windowId===historyEntry.windowId);}
   }
   return {state,control:{...result,cpsId},outputs};
 }
 const cpsId=input.cpsId; if(!['cpslai2','cpslai3'].includes(cpsId)||!ALLOWED_EVENTS.has(input.eventType))return {state,ignored:true,reason:'UNSUPPORTED_CPS_OR_EVENT'};
 if(input.eventType==='READ_FAILURE'){state.communication='COMMUNICATION_LOST';state.acquisition='COMMUNICATION_LOST';if(state.current)state.current.coverageAdequate=false;return {state,outputs:buildOutputs(state,cpsId,now,false),failure:input};}
 const batchId=String(input.batchId||'');if(!batchId)return {state,ignored:true,reason:'BATCH_ID_REQUIRED'};if(state.processed.includes(batchId))return {state,ignored:true,reason:'DUPLICATE_BATCH'};
 const at=dateMs(input.collectedAt);if(at===null)return {state,ignored:true,reason:'COLLECTED_AT_INVALID'};
 if(state.lastBatchAt && at<=Date.parse(state.lastBatchAt))return {state,ignored:true,reason:'NON_CHRONOLOGICAL_BATCH'};
  const gapMs=state.lastBatchAt?at-Date.parse(state.lastBatchAt):0;const declaredInterval=Number(input.intervalMs);const expected=Number.isFinite(declaredInterval)&&declaredInterval>0?declaredInterval:LIMITS[cpsId].intervalMs;const gap=gapMs>Math.max(1000,expected*2);const nextAcquisition=gap?'NO_ACQUISITION_GAP':input.complete===true&&input.unavailableCount===0?'GOOD':input.goodCount>0?'PARTIAL':'LOST';accountOperationalInterval(state,cpsId,at,gap,nextAcquisition);accountWindowInterval(state,at,gap,nextAcquisition);state.lastBatchGap=gap;state.communication='CONNECTED';state.acquisition=nextAcquisition;
 const prev=state.lastSnapshot;const samples=sampleMap(input);state.processed.push(batchId);state.processed=state.processed.slice(-2048);state.lastBatchId=batchId;state.lastBatchAt=input.collectedAt;state.lastSnapshot=samples;
 if(input.complete!==true||input.samples?.some(s=>!good(s))) {if(state.current)state.current.windowGood=false;}
 const hadSequence=Boolean(state.current);let completed=null;if(state.acquisition==='GOOD')completed=cpsId==='cpslai2'?processCps02(state,input,samples,prev,at,gap):processCps03(state,input,samples,prev,at,gap);else {if(state.current){state.current.windowGood=false;state.current.coverageAdequate=false;}state.operationalState=state.current?'INDETERMINATE_SEQUENCE':'IDLE';}
  resolveOperationalQuietTime(state,cpsId,completed);accumulateQualifiedOperationalSequence(state,hadSequence,completed,at);
  const outputs=buildOutputs(
    state,cpsId,now,
    state.config.coverageConfirmed===true,
    completed
  );return {state,outputs,completed,gapMs,acquisition:state.acquisition};
}

module.exports={ALLOWED_CLASSIFICATIONS,LIMITS,emptyState,processMessage,classifySorting,buildOutputs,buildOperationalOee,resolveOperationalOee,evaluateOperationalHealth,resolveOperationalHealth};
