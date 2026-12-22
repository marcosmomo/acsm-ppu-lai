import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../node-red/lai/functions/cpslai-physical-oee-health-v1.js';

const mkBatch=(cpsId,batchId,at,values,{intervalMs=cpsId==='cpslai2'?1000:500,good=true}={})=>{
 const names=cpsId==='cpslai2'?['G2BG2','G1BG1','G1BG2','G1BG3','G1BP1']:['G1BG1','B1BG1','B1BG2','B1BG3','G1KF1_A1','G1BG2','G1BG4','G1MB1','G1MB2','G1MB3','iResultValue','xSlideFull'];
 const samples=names.map(browseName=>({browseName,value:values[browseName]??false,valueType:typeof(values[browseName]??false),statusCode:good?'Good':'BadNoCommunication',available:good}));
 return {topic:`${cpsId}/physical/batch`,payload:{schemaVersion:'2.0',cpsId,eventType:'BATCH_SNAPSHOT',batchId,collectedAt:new Date(at).toISOString(),intervalMs,requestedCount:names.length,receivedCount:names.length,goodCount:good?names.length:0,unavailableCount:good?0:names.length,complete:good,samples}};
};

test('CPS-LAI-02 reconstructs a chronological Joining cycle and deduplicates batchId',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 const rows=[
  mkBatch('cpslai2','a',t,{G2BG2:false,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
  mkBatch('cpslai2','b',t+1000,{G2BG2:true,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
  mkBatch('cpslai2','c',t+2000,{G2BG2:false,G1BG1:false,G1BG2:true,G1BG3:false,G1BP1:true}),
  mkBatch('cpslai2','d',t+3000,{G2BG2:false,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
 ];
 for(const msg of rows)state=engine.processMessage(state,msg,t).state;
 assert.equal(state.completedSequences,1);assert.equal(state.cycles[0].sequenceStatus,'COMPLETED');assert.equal(state.cycles[0].conformity,true);
 const duplicate=engine.processMessage(state,rows.at(-1),t);assert.equal(duplicate.reason,'DUPLICATE_BATCH');assert.equal(duplicate.state.totalSequences,1);
});

test('CPS-LAI-03 keeps pre-transport wait separate and classifies using observed B1BG2/B1BG3',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 const send=(id,dt,v)=>{const r=engine.processMessage(state,mkBatch('cpslai3',id,t+dt,v),t+dt);state=r.state;return r;};
 send('a',0,{G1BG1:false,B1BG1:false,G1KF1_A1:false,B1BG2:false,B1BG3:false,G1MB3:true});
 send('b',500,{G1BG1:true,B1BG1:false,G1KF1_A1:false,B1BG2:false,B1BG3:false,G1MB3:true});
 send('c',1000,{G1BG1:true,B1BG1:false,G1KF1_A1:true,B1BG2:true,B1BG3:true,G1MB3:false});
 send('d',1500,{G1BG1:false,B1BG1:false,G1KF1_A1:false,B1BG2:true,B1BG3:true,G1MB3:true});
 for(let dt=2000;dt<=4500;dt+=500)send(`q${dt}`,dt,{G1BG1:false,B1BG1:false,G1KF1_A1:false,B1BG2:true,B1BG3:true,G1MB3:true});
 assert.equal(state.completedSequences,1);assert.equal(state.cycles[0].category,'SILVER');assert.equal(state.cycles[0].durationMs,3500);assert.equal(Date.parse(state.cycles[0].processingStartedAt)-Date.parse(state.cycles[0].detectionAt),500);
});

test('communication loss and acquisition gap remain separate from machine inactivity',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 state=engine.processMessage(state,mkBatch('cpslai3','a',t,{G1KF1_A1:false}),t).state;
 const gap=engine.processMessage(state,mkBatch('cpslai3','b',t+1600,{G1KF1_A1:false}),t+1600);assert.equal(gap.state.acquisition,'NO_ACQUISITION_GAP');assert.equal(gap.state.communication,'CONNECTED');
 const lost=engine.processMessage(gap.state,{topic:'watchdog/cpslai3',payload:{}},t+5000);assert.equal(lost.state.communication,'COMMUNICATION_LOST');assert.equal(lost.outputs.status.operationalState,'IDLE');assert.equal(lost.outputs.status.operationalStateEvidence.communicationState,'COMMUNICATION_LOST');
});

test('partial values are preserved and not counted as valid classification evidence',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 state=engine.processMessage(state,mkBatch('cpslai3','a',t,{G1BG1:false,B1BG2:false,B1BG3:false,G1KF1_A1:false,G1MB3:true}),t).state;
 const partial=engine.processMessage(state,mkBatch('cpslai3','b',t+500,{G1BG1:true,B1BG2:true,B1BG3:false,G1KF1_A1:true,G1MB3:false},{good:false}),t+500);
 assert.equal(partial.state.acquisition,'LOST');assert.equal(partial.outputs.oee.oee.quality,null);assert.equal(partial.outputs.oee.calculationState,'PARTIAL');
});

test('OEE leaves missing ideal cycle, plan and product quality unavailable',()=>{
 const state=engine.emptyState();const output=engine.buildOutputs(state,'cpslai2',Date.now(),true);
 assert.equal(output.oee.oee.availability,null);assert.equal(output.oee.oee.performance,null);assert.equal(output.oee.oee.quality,null);assert.equal(output.oee.calculationState,'PARTIAL');
});

test('Sorting class signature returns UNKNOWN and insufficient evidence explicitly',()=>{
 assert.equal(engine.classifySorting({B1BG2:{available:true,statusCode:'Good',value:false},B1BG3:{available:true,statusCode:'Good',value:true}},true,true).classification,'UNKNOWN_CLASSIFICATION');
 assert.equal(engine.classifySorting({},true,true).classification,'INSUFFICIENT_EVIDENCE');
});

test('explicit completed window plus configured ideal and independent quality produces experimental OEE',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 let result=engine.processMessage(state,{topic:'control/cpslai2',payload:{action:'CONFIGURE',idealCycleTimeMs:1000,idealCycleTimeSource:'RESEARCHER_SELECTED'}},t);state=result.state;
 result=engine.processMessage(state,{topic:'control/cpslai2',payload:{action:'START_EVALUATION_WINDOW',windowId:'join-001',startedAt:new Date(t).toISOString()}},t);state=result.state;
 const rows=[
  mkBatch('cpslai2','w-a',t,{G2BG2:false,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
  mkBatch('cpslai2','w-b',t+1000,{G2BG2:true,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
  mkBatch('cpslai2','w-c',t+2000,{G2BG2:false,G1BG1:false,G1BG2:true,G1BG3:false,G1BP1:true}),
  mkBatch('cpslai2','w-d',t+3000,{G2BG2:false,G1BG1:true,G1BG2:false,G1BG3:true,G1BP1:false}),
 ];
 for(const msg of rows)state=engine.processMessage(state,msg,Date.parse(msg.payload.collectedAt)).state;
 result=engine.processMessage(state,{topic:'control/cpslai2',payload:{action:'RECORD_QUALITY_EVIDENCE',windowId:'join-001',evidenceId:'piece-1',conforming:true,evidenceType:'HUMAN_IN_PERSON',confirmedBy:'researcher'}},t+3000);state=result.state;
 state=engine.processMessage(state,{topic:'control/cpslai2',payload:{action:'CONFIGURE',coverageConfirmed:true}},t+3000).state;
 result=engine.processMessage(state,{topic:'control/cpslai2',payload:{action:'END_EVALUATION_WINDOW',windowId:'join-001'}},t+3000);
 assert.equal(result.control.accepted,true);
 assert.equal(result.outputs.oee.calculationState,'EXPERIMENTAL_OEE_CONFIRMED');
 assert.equal(result.outputs.oee.oee.availability,1/3);
 assert.equal(result.outputs.oee.oee.performance,0.5);
 assert.equal(result.outputs.oee.oee.quality,1);
 assert.equal(result.outputs.oee.oee.current,1/6);
 assert.equal(result.outputs.oee.quality.type,'HUMAN_CONFIRMED');
});

test('acquisition gaps keep Availability null instead of inferring physical stop',()=>{
 let state=engine.emptyState();const t=Date.parse('2026-01-01T00:00:00Z');
 state=engine.processMessage(state,{topic:'control/cpslai3',payload:{action:'START_EVALUATION_WINDOW',windowId:'sort-gap'}},t).state;
 state=engine.processMessage(state,mkBatch('cpslai3','g-a',t,{G1KF1_A1:false}),t).state;
 state=engine.processMessage(state,mkBatch('cpslai3','g-b',t+2000,{G1KF1_A1:false}),t+2000).state;
 state=engine.processMessage(state,{topic:'control/cpslai3',payload:{action:'CONFIGURE',coverageConfirmed:true}},t+2000).state;
 const result=engine.processMessage(state,{topic:'control/cpslai3',payload:{action:'END_EVALUATION_WINDOW',windowId:'sort-gap'}},t+2000);
 assert.equal(result.outputs.oee.oee.availability,null);
 assert.equal(result.outputs.oee.time.noAcquisitionTimeMs,2000);
 assert.equal(result.outputs.oee.time.stoppedTimeMs,0);
});


test('CPS-LAI-02 does not qualify a sequence with acquisition gaps', () => {
    let state = engine.emptyState();
    const t = Date.parse('2026-01-01T00:00:00Z');

    const rest = {
        G2BG2: false,
        G1BG1: true,
        G1BG2: false,
        G1BG3: true,
        G1BP1: false
    };

    const processing = {
        G2BG2: false,
        G1BG1: false,
        G1BG2: true,
        G1BG3: false,
        G1BP1: true
    };

    const rows = [
        mkBatch('cpslai2', 'gap-a', t, rest),
        mkBatch('cpslai2', 'gap-b', t+1000,
            {...rest, G2BG2: true}),
        mkBatch('cpslai2', 'gap-c', t+2000, processing),
        mkBatch('cpslai2', 'gap-d', t+5000, processing),
        mkBatch('cpslai2', 'gap-e', t+6000, rest)
    ];

    for (const msg of rows) {
        state = engine.processMessage(
            state,
            msg,
            Date.parse(msg.payload.collectedAt)
        ).state;
    }

    assert.equal(state.completedSequences, 0);
    assert.equal(state.indeterminateSequences, 1);
    assert.equal(
        state.cycles[0].sequenceStatus,
        'INDETERMINATE_SEQUENCE'
    );
    assert.equal(state.cycles[0].conformity, null);
});

test('out-of-order batches cannot modify physical state', () => {
    for (const cpsId of ['cpslai2', 'cpslai3']) {
        const t = Date.parse('2026-01-01T00:00:00Z');

        const first = engine.processMessage(
            engine.emptyState(),
            mkBatch(cpsId, 'chronological-a', t+2000, {}),
            t+2000
        );

        const before = JSON.stringify(first.state);

        const late = engine.processMessage(
            first.state,
            mkBatch(cpsId, 'chronological-b', t+1000, {}),
            t+3000
        );

        assert.equal(late.ignored, true);
        assert.equal(late.reason, 'NON_CHRONOLOGICAL_BATCH');
        assert.equal(JSON.stringify(late.state), before);
    }
});


test('CPS-LAI-02 accounts productive, waiting and inactive time', () => {
    let state = engine.emptyState();
    const t = Date.parse('2026-01-01T00:00:00Z');

    const rest = {
        G2BG2: false,
        G1BG1: true,
        G1BG2: false,
        G1BG3: true,
        G1BP1: false
    };

    const processing = {
        G2BG2: false,
        G1BG1: false,
        G1BG2: true,
        G1BG3: false,
        G1BP1: true
    };

    const send = (id, dt, values) => {
        state = engine.processMessage(
            state,
            mkBatch('cpslai2', id, t+dt, values),
            t+dt
        ).state;
    };

    send('ta', 0, rest);
    send('tb', 1000, {...rest, G2BG2: true});
    send('tc', 2000, processing);
    send('td', 3000, processing);
    send('te', 4000, rest);
    send('tf', 5000, rest);

    const timing = state.operationalTiming;

    assert.equal(timing.productiveTimeMs, 2000);
    assert.equal(timing.waitingTimeMs, 1000);
    assert.equal(timing.inactiveTimeMs, 2000);
    assert.equal(timing.noAcquisitionTimeMs, 0);
    assert.equal(state.completedSequences, 1);
});

test('CPS-LAI-03 separates motor pauses from final confirmation', () => {
    let state = engine.emptyState();
    const t = Date.parse('2026-01-01T00:00:00Z');

    const send = (dt, presence, motor) => {
        state = engine.processMessage(
            state,
            mkBatch('cpslai3', `timing-${dt}`, t+dt, {
                G1BG1: presence,
                G1KF1_A1: motor,
                B1BG2: false,
                B1BG3: false,
                G1MB3: !motor
            }),
            t+dt
        ).state;
    };

    send(0, false, false);
    send(500, true, false);
    send(1000, true, true);
    send(1500, true, true);
    send(2000, true, false);
    send(2500, true, false);
    send(3000, true, true);
    send(3500, true, true);
    send(4000, false, false);

    for (let dt=4500; dt<=7000; dt+=500) {
        send(dt, false, false);
    }

    const timing = state.operationalTiming;

    assert.equal(timing.productiveTimeMs, 2000);
    assert.equal(timing.waitingTimeMs, 500);
    assert.equal(timing.pausedTimeMs, 1000);
    assert.equal(timing.confirmationTimeMs, 3000);
    assert.equal(timing.inactiveTimeMs, 500);
    assert.equal(timing.pendingQuietTimeMs, 0);
    assert.equal(state.completedSequences, 1);

    const total =
        timing.productiveTimeMs +
        timing.waitingTimeMs +
        timing.pausedTimeMs +
        timing.confirmationTimeMs +
        timing.inactiveTimeMs +
        timing.noAcquisitionTimeMs +
        timing.communicationLostTimeMs +
        timing.pendingQuietTimeMs;

    assert.equal(total, 7000);
});

test('operational timing does not count acquisition gaps as production', () => {
    const t = Date.parse('2026-01-01T00:00:00Z');

    let state = engine.processMessage(
        engine.emptyState(),
        mkBatch('cpslai3', 'tg-a', t, {}),
        t
    ).state;

    state = engine.processMessage(
        state,
        mkBatch('cpslai3', 'tg-b', t+2000, {}),
        t+2000
    ).state;

    assert.equal(state.operationalTiming.noAcquisitionTimeMs, 2000);
    assert.equal(state.operationalTiming.productiveTimeMs, 0);
    assert.equal(state.operationalTiming.inactiveTimeMs, 0);
});

test('operational timing separates communication loss from inactivity', () => {
    const t = Date.parse('2026-01-01T00:00:00Z');

    let state = engine.processMessage(
        engine.emptyState(),
        mkBatch('cpslai3', 'tl-a', t, {}),
        t
    ).state;

    state = engine.processMessage(
        state,
        {topic:'watchdog/cpslai3', payload:{}},
        t+3000
    ).state;

    state = engine.processMessage(
        state,
        mkBatch('cpslai3', 'tl-b', t+4000, {}),
        t+4000
    ).state;

    assert.equal(
        state.operationalTiming.communicationLostTimeMs,
        4000
    );

    assert.equal(state.operationalTiming.productiveTimeMs, 0);
    assert.equal(state.operationalTiming.inactiveTimeMs, 0);
});


test('CPS-LAI-02 respects historical 2000ms acquisition interval', () => {
    const cpsId = 'cpslai2';
    const at = Date.UTC(2026, 11, 21, 20, 0, 0);
    const values = {
        G2BG2: false,
        G1BG1: true,
        G1BG2: false,
        G1BG3: true,
        G1BP1: false
    };

    let r = engine.processMessage(
        engine.emptyState(),
        mkBatch(cpsId, 'hist2-1', at, values,
            { intervalMs: 2000 }),
        at
    );

    r = engine.processMessage(
        r.state,
        mkBatch(cpsId, 'hist2-2', at + 2070, values,
            { intervalMs: 2000 }),
        at + 2070
    );

    assert.equal(r.state.acquisition, 'GOOD');
    assert.equal(r.state.operationalTiming.noAcquisitionTimeMs, 0);
    assert.equal(r.state.operationalTiming.inactiveTimeMs, 2070);
});

test('CPS-LAI-02 detects real gaps at historical 2000ms interval', () => {
    const cpsId = 'cpslai2';
    const at = Date.UTC(2026, 11, 21, 20, 0, 0);

    let r = engine.processMessage(
        engine.emptyState(),
        mkBatch(cpsId, 'hist2-gap-1', at, {},
            { intervalMs: 2000 }),
        at
    );

    r = engine.processMessage(
        r.state,
        mkBatch(cpsId, 'hist2-gap-2', at + 5000, {},
            { intervalMs: 2000 }),
        at + 5000
    );

    assert.equal(r.state.lastBatchGap, true);
    assert.equal(r.state.operationalTiming.noAcquisitionTimeMs, 5000);
    assert.equal(r.state.operationalTiming.inactiveTimeMs, 0);
});

test('CPS-LAI-03 respects historical 1000ms acquisition interval', () => {
    const cpsId = 'cpslai3';
    const at = Date.UTC(2026, 11, 21, 21, 0, 0);

    let r = engine.processMessage(
        engine.emptyState(),
        mkBatch(cpsId, 'hist3-1', at, {},
            { intervalMs: 1000 }),
        at
    );

    r = engine.processMessage(
        r.state,
        mkBatch(cpsId, 'hist3-2', at + 1040, {},
            { intervalMs: 1000 }),
        at + 1040
    );

    assert.equal(r.state.acquisition, 'GOOD');
    assert.equal(r.state.operationalTiming.noAcquisitionTimeMs, 0);
    assert.equal(r.state.operationalTiming.inactiveTimeMs, 1040);
});

test('CPS-LAI-03 detects real gaps at historical 1000ms interval', () => {
    const cpsId = 'cpslai3';
    const at = Date.UTC(2026, 11, 21, 21, 0, 0);

    let r = engine.processMessage(
        engine.emptyState(),
        mkBatch(cpsId, 'hist3-gap-1', at, {},
            { intervalMs: 1000 }),
        at
    );

    r = engine.processMessage(
        r.state,
        mkBatch(cpsId, 'hist3-gap-2', at + 2500, {},
            { intervalMs: 1000 }),
        at + 2500
    );

    assert.equal(r.state.lastBatchGap, true);
    assert.equal(r.state.operationalTiming.noAcquisitionTimeMs, 2500);
    assert.equal(r.state.operationalTiming.inactiveTimeMs, 0);
});


function replayQualifiedJoining(withGap = false) {
    const cpsId = 'cpslai2';
    const at = Date.UTC(2026, 11, 22, 10, 0, 0);

    const rest = {
        G2BG2: false,
        G1BG1: true,
        G1BG2: false,
        G1BG3: true,
        G1BP1: false
    };

    const detected = {
        ...rest,
        G2BG2: true
    };

    const processing = {
        ...detected,
        G1BG1: false,
        G1BG2: true,
        G1BG3: false,
        G1BP1: true
    };

    let state = engine.emptyState();
    let outputs = null;

    const send = (dt, values) => {
        const r = engine.processMessage(
            state,
            mkBatch(cpsId, 'qualified2-' + dt,
                at + dt, values),
            at + dt
        );
        state = r.state;
        outputs = r.outputs;
    };

    send(0, rest);
    send(1000, detected);
    send(2000, processing);

    if (withGap) {
        send(5000, processing);
        send(6000, rest);
    } else {
        send(3000, processing);
        send(4000, rest);
    }

    return { state, rest, at, cpsId, outputs };
}

test('qualified Joining accumulates complete physical sequence', () => {
    const { state } = replayQualifiedJoining();

    const acc = state.operationalOeeState;

    assert.equal(acc.completedSequences, 1);
    assert.equal(acc.conformingSequences, 1);
    assert.equal(acc.nonConformingSequences, 0);
    assert.equal(acc.indeterminateSequences, 0);
    assert.equal(acc.excludedSequences, 0);

    assert.equal(acc.qualifiedProductiveTimeMs, 2000);
    assert.equal(acc.qualifiedWaitingTimeMs, 1000);
    assert.equal(acc.qualifiedPausedTimeMs, 0);
    assert.equal(acc.sequenceBaseline, null);

    assert.ok(acc.lastQualifiedSequenceId);
});

test('qualified Joining excludes acquisition gap sequence', () => {
    const { state } = replayQualifiedJoining(true);

    const acc = state.operationalOeeState;

    assert.equal(acc.completedSequences, 0);
    assert.equal(acc.conformingSequences, 0);
    assert.equal(acc.indeterminateSequences, 1);
    assert.equal(acc.excludedSequences, 1);

    assert.equal(acc.qualifiedProductiveTimeMs, 0);
    assert.equal(acc.qualifiedWaitingTimeMs, 0);
});

test('qualified Sorting separates productive pauses and confirmation', () => {
    const cpsId = 'cpslai3';
    const at = Date.UTC(2026, 11, 22, 11, 0, 0);

    let state = engine.emptyState();

    const send = (dt, presence, motor) => {
        const values = {
            G1BG1: presence,
            G1KF1_A1: motor,
            B1BG2: false,
            B1BG3: false,
            G1MB3: !motor
        };

        const r = engine.processMessage(
            state,
            mkBatch(cpsId, 'qualified3-' + dt,
                at + dt, values),
            at + dt
        );

        state = r.state;
    };

    send(0, false, false);
    send(500, true, false);
    send(1000, true, true);
    send(1500, true, true);
    send(2000, true, false);
    send(2500, true, false);
    send(3000, true, true);
    send(3500, true, true);
    send(4000, false, false);

    for (let dt = 4500; dt <= 7000; dt += 500) {
        send(dt, false, false);
    }

    const acc = state.operationalOeeState;

    assert.equal(acc.completedSequences, 1);
    assert.equal(acc.conformingSequences, 1);
    assert.equal(acc.excludedSequences, 0);

    assert.equal(acc.qualifiedProductiveTimeMs, 2000);
    assert.equal(acc.qualifiedWaitingTimeMs, 500);
    assert.equal(acc.qualifiedPausedTimeMs, 1000);
    assert.equal(acc.qualifiedConfirmationTimeMs, 3000);
});

test('qualified accumulators remain unchanged during inactivity', () => {
    const { state, rest, at, cpsId } =
        replayQualifiedJoining();

    const before = JSON.parse(
        JSON.stringify(state.operationalOeeState)
    );

    let current = state;

    for (let dt = 5000; dt <= 10000; dt += 1000) {
        const r = engine.processMessage(
            current,
            mkBatch(cpsId, 'qualified-idle-' + dt,
                at + dt, rest),
            at + dt
        );

        current = r.state;
    }

    assert.deepEqual(
        current.operationalOeeState,
        before
    );
});


test('operational OEE calculates Joining indicators', () => {
    const { state } = replayQualifiedJoining();

    const result = engine.buildOperationalOee(
        state, 'cpslai2'
    );

    assert.ok(
        Math.abs(result.oee.availability - 2 / 3) < 1e-9
    );

    assert.equal(result.oee.performance, 1);
    assert.equal(result.oee.quality, 1);

    assert.ok(
        Math.abs(result.oee.current - 2 / 3) < 1e-9
    );

    assert.equal(
        result.performanceEvidence.reference.referenceTimeMs,
        4173
    );

    assert.equal(
        result.qualityEvidence.productQualityValidated,
        false
    );

    assert.equal(
        result.calculationType,
        'OPERATIONAL_OEE_PROXY'
    );
});

test('operational OEE calculates Sorting indicators', () => {
    const state = engine.emptyState();

    Object.assign(state.operationalOeeState, {
        qualifiedProductiveTimeMs: 2000,
        qualifiedWaitingTimeMs: 500,
        qualifiedPausedTimeMs: 1000,
        qualifiedConfirmationTimeMs: 3000,
        completedSequences: 1,
        conformingSequences: 1
    });

    const result = engine.buildOperationalOee(
        state, 'cpslai3'
    );

    assert.ok(
        Math.abs(result.oee.availability - 4 / 7) < 1e-9
    );

    assert.equal(result.oee.performance, 1);
    assert.equal(result.oee.quality, 1);

    assert.ok(
        Math.abs(result.oee.current - 4 / 7) < 1e-9
    );

    assert.equal(
        result.performanceEvidence.reference.referenceTimeMs,
        4088
    );

    assert.equal(
        result.timing.confirmationTimeExcluded,
        true
    );
});

test('operational OEE remains unavailable without evidence', () => {
    const state = engine.emptyState();

    for (const cpsId of ['cpslai2', 'cpslai3']) {

        const result = engine.buildOperationalOee(
            state, cpsId
        );

        assert.equal(result.oee.current, null);
        assert.equal(result.oee.availability, null);
        assert.equal(result.oee.performance, null);
        assert.equal(result.oee.quality, null);

        assert.equal(
            result.calculationState,
            'INSUFFICIENT_EVIDENCE'
        );
    }
});

test('operational OEE excludes unqualified gap sequence', () => {
    const { state } = replayQualifiedJoining(true);

    const result = engine.buildOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(result.oee.current, null);
    assert.equal(result.oee.availability, null);
    assert.equal(result.oee.performance, null);
    assert.equal(result.oee.quality, null);

    assert.equal(result.sequenceCounts.excluded, 1);
    assert.equal(result.sequenceCounts.indeterminate, 1);

    assert.equal(result.coverage.temporalCoverage, 0);
    assert.equal(result.coverage.conformityCoverage, 0);
});

test('operational OEE preserves uncapped performance evidence', () => {
    const { state } = replayQualifiedJoining();

    const result = engine.buildOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(result.oee.performance, 1);

    assert.ok(
        Math.abs(
            result.performanceEvidence.rawPerformance -
            4173 / 2000
        ) < 1e-9
    );

    assert.equal(result.performanceEvidence.capped, true);
});

test('operational OEE reports partial evidence coverage', () => {
    const state = engine.emptyState();

    Object.assign(state.operationalOeeState, {
        qualifiedProductiveTimeMs: 10000,
        qualifiedWaitingTimeMs: 2000,
        qualifiedPausedTimeMs: 1000,
        completedSequences: 2,
        conformingSequences: 1,
        nonConformingSequences: 1,
        indeterminateSequences: 1,
        excludedSequences: 1
    });

    const result = engine.buildOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(result.coverage.totalClosedSequences, 3);

    assert.ok(
        Math.abs(
            result.coverage.temporalCoverage - 2 / 3
        ) < 1e-9
    );

    assert.ok(
        Math.abs(
            result.coverage.conformityCoverage - 2 / 3
        ) < 1e-9
    );

    assert.equal(result.oee.quality, 0.5);

    assert.ok(
        Math.abs(result.oee.performance - 0.8346) < 1e-9
    );

    assert.ok(
        Math.abs(result.oee.current - 4173 / 13000) < 1e-9
    );
});


test('operational OEE publishes first qualified indicators', () => {
    const { outputs } = replayQualifiedJoining();

    const result = outputs.oee.operationalOee;

    assert.equal(
        result.calculationState,
        'OPERATIONAL_OEE_PROXY'
    );

    assert.equal(result.validity.indicatorsUpdated, true);
    assert.equal(result.validity.retained, false);

    assert.ok(
        Math.abs(result.oee.current - 2 / 3) < 1e-9
    );

    assert.ok(result.validity.calculatedAt);
    assert.ok(result.lastValidIndicators);
});

test('operational OEE retains indicators during inactivity', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'INACTIVE_HOLD'
    );

    assert.deepEqual(result.oee, first.oee);

    assert.equal(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    assert.equal(result.validity.retained, true);
    assert.equal(result.validity.indicatorsUpdated, false);
});

test('operational OEE retains indicators during active sequence', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    state.current = {
        sequenceId: 'new-active-sequence'
    };

    state.operationalState = 'PROCESSING';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'ACTIVE_HOLD'
    );

    assert.deepEqual(result.oee, first.oee);

    assert.equal(
        result.validity.awaitingSequenceCompletion,
        true
    );

    assert.equal(result.validity.indicatorsUpdated, false);
});

test('operational OEE invalidates current values on communication loss', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    state.communication = 'COMMUNICATION_LOST';
    state.acquisition = 'COMMUNICATION_LOST';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'COMMUNICATION_LOST'
    );

    assert.equal(result.oee.current, null);
    assert.equal(result.oee.availability, null);
    assert.equal(result.oee.performance, null);
    assert.equal(result.oee.quality, null);

    assert.equal(result.validity.evidenceCurrent, false);

    assert.deepEqual(
        result.lastValidIndicators.oee,
        first.oee
    );
});

test('operational OEE invalidates current values on partial acquisition', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    state.acquisition = 'PARTIAL';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'INSUFFICIENT_ACQUISITION'
    );

    assert.equal(result.oee.current, null);
    assert.equal(result.validity.evidenceCurrent, false);

    assert.deepEqual(
        result.lastValidIndicators.oee,
        first.oee
    );
});

test('operational OEE recovers retained values without recalculation', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    state.communication = 'COMMUNICATION_LOST';
    state.acquisition = 'COMMUNICATION_LOST';

    engine.resolveOperationalOee(state, 'cpslai2');

    state.communication = 'CONNECTED';
    state.acquisition = 'GOOD';
    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'INACTIVE_HOLD'
    );

    assert.deepEqual(result.oee, first.oee);

    assert.equal(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    assert.equal(result.validity.indicatorsUpdated, false);
});

test('operational OEE updates after a new qualified sequence', () => {
    const { state, at } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    const acc = state.operationalOeeState;

    acc.completedSequences++;
    acc.conformingSequences++;
    acc.qualifiedProductiveTimeMs += 6000;
    acc.qualifiedWaitingTimeMs += 1000;

    acc.lastQualifiedSequenceId = 'second-qualified-sequence';
    acc.updatedAt = new Date(at + 15000).toISOString();
    acc.lastQualifiedAt = acc.updatedAt;

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'OPERATIONAL_OEE_PROXY'
    );

    assert.equal(result.validity.indicatorsUpdated, true);

    assert.notEqual(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    assert.notEqual(
        result.oee.current,
        first.oee.current
    );

    assert.equal(result.oee.availability, 0.8);
    assert.equal(result.oee.performance, 1);
    assert.equal(result.oee.quality, 1);
    assert.equal(result.oee.current, 0.8);
});


test('retained OEE separates historical and current evidence coverage', () => {
    const { state } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    const acc = state.operationalOeeState;

    acc.excludedSequences++;
    acc.indeterminateSequences++;

    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.deepEqual(result.oee, first.oee);

    assert.equal(
        result.coverage.temporalCoverage, 1
    );

    assert.equal(
        result.currentEvidenceCoverage.temporalCoverage,
        0.5
    );

    assert.equal(
        result.currentEvidenceCoverage.conformityCoverage,
        0.5
    );

    assert.equal(
        result.coverageBasis,
        'LAST_VALID_INDICATORS'
    );

    assert.equal(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    assert.equal(
        result.validity.indicatorsUpdated, false
    );
});

test('operational OEE does not invent retained indicators at startup', () => {
    const state = engine.emptyState();

    state.communication = 'CONNECTED';
    state.acquisition = 'GOOD';
    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'INSUFFICIENT_EVIDENCE'
    );

    assert.equal(result.oee.current, null);
    assert.equal(result.lastValidIndicators, null);
    assert.equal(result.validity.calculatedAt, null);

    assert.equal(
        result.coverageBasis,
        'CURRENT_ACCUMULATED_EVIDENCE'
    );

    assert.equal(
        result.currentEvidenceCoverage.temporalCoverage,
        null
    );
});


test('physical Health evaluates qualified Joining sequence', () => {
    const { state } = replayQualifiedJoining();

    const sequence = state.cycles.at(-1);

    const result = engine.evaluateOperationalHealth(sequence);

    assert.equal(result.score, 100);
    assert.equal(result.health, 100);
    assert.equal(result.current, 100);

    assert.equal(
        result.healthState,
        'QUALIFIED_HEALTHY'
    );

    assert.equal(result.criteria.counts.conforming, 1);
    assert.equal(result.criteria.counts.evaluated, 1);
    assert.equal(result.criteria.counts.nonConforming, 0);
    assert.equal(result.criteria.counts.notEvaluated, 1);

    assert.equal(result.criteria.coverage.ratio, 0.5);

    assert.equal(
        result.evidence.mechanicalHealthAvailable,
        false
    );

    assert.equal(
        result.evidence.productQualityValidated,
        false
    );

    assert.equal(
        result.evidence.temporalChecks.durationConsistent,
        true
    );
});

function makeSortingHealthSequence(category) {
    const start = Date.UTC(2026, 11, 22, 10, 0, 0);

    return {
        cpsId: 'cpslai3',
        sequenceId: 'health-sorting-' + category,
        sequenceStatus: 'COMPLETED',
        conformity: true,
        category,
        detectionAt: new Date(start).toISOString(),
        processingStartedAt:
            new Date(start + 1000).toISOString(),
        completedAt:
            new Date(start + 6000).toISOString(),
        durationMs: 5000,
        evidenceBatchIds: ['batch-1', 'batch-2']
    };
}

for (const category of ['SILVER', 'RED', 'BLACK']) {

    test('physical Health evaluates Sorting ' + category, () => {

        const sequence =
            makeSortingHealthSequence(category);

        const result =
            engine.evaluateOperationalHealth(sequence);

        assert.equal(result.score, 100);

        assert.equal(
            result.healthState,
            'QUALIFIED_HEALTHY'
        );

        assert.equal(
            result.criteria.coverage.ratio,
            0.5
        );

        assert.equal(
            result.criteria.evaluated[0].category,
            category
        );

        assert.equal(
            result.evidence.productQualityValidated,
            false
        );

        assert.ok(
            result.criteria.notEvaluated.some(c =>
                c.id === 'PHYSICAL_DESTINATION_CONFIRMATION'
            )
        );
    });
}

test('physical Health rejects unknown Sorting classification', () => {

    const sequence =
        makeSortingHealthSequence('UNKNOWN_CLASSIFICATION');

    const result =
        engine.evaluateOperationalHealth(sequence);

    assert.equal(result.score, null);

    assert.equal(
        result.healthState,
        'INSUFFICIENT_EVIDENCE'
    );

    assert.equal(result.criteria.coverage.ratio, 0);

    assert.equal(
        result.criteria.counts.nonConforming,
        0
    );

    assert.equal(
        result.criteria.notEvaluated[0].reason,
        'UNQUALIFIED_SORTING_CLASSIFICATION'
    );
});

test('physical Health does not penalize acquisition gaps', () => {

    const { state } = replayQualifiedJoining(true);

    const sequence = state.cycles.at(-1);

    const result =
        engine.evaluateOperationalHealth(sequence);

    assert.equal(result.score, null);

    assert.equal(
        result.healthState,
        'INSUFFICIENT_EVIDENCE'
    );

    assert.equal(result.criteria.coverage.ratio, 0);

    assert.equal(
        result.criteria.counts.nonConforming,
        0
    );

    assert.equal(
        result.criteria.notEvaluated[0].reason,
        'INDETERMINATE_SEQUENCE'
    );
});

test('physical Health does not infer failure from incomplete sequence', () => {

    const { state } = replayQualifiedJoining();

    const sequence = {
        ...state.cycles.at(-1),
        sequenceStatus: 'INCOMPLETE_SEQUENCE',
        conformity: false
    };

    const result =
        engine.evaluateOperationalHealth(sequence);

    assert.equal(result.score, null);

    assert.equal(
        result.criteria.counts.nonConforming,
        0
    );

    assert.equal(result.criteria.coverage.ratio, 0);
});

test('physical Health rejects inconsistent temporal evidence', () => {

    const sequence =
        makeSortingHealthSequence('RED');

    sequence.durationMs = 9999;

    const result =
        engine.evaluateOperationalHealth(sequence);

    assert.equal(result.score, null);

    assert.equal(
        result.evidence.temporalChecks.durationConsistent,
        false
    );

    assert.equal(
        result.criteria.notEvaluated[0].reason,
        'INVALID_TEMPORAL_EVIDENCE'
    );
});

test('physical Health does not invent evidence at startup', () => {

    assert.equal(
        engine.evaluateOperationalHealth(null),
        null
    );

    assert.equal(
        engine.evaluateOperationalHealth(undefined),
        null
    );

    assert.equal(
        engine.evaluateOperationalHealth({
            cpsId: 'cpslai1'
        }),
        null
    );
});


function prepareQualifiedHealth() {

    const { state, outputs } = replayQualifiedJoining();

    const sequence = state.cycles.at(-1);
    const at = Date.parse(sequence.completedAt);

    const first = outputs.health;

    return { state, sequence, at, first };
}

test('Health retention starts without invented evidence', () => {

    const state = engine.emptyState();

    state.communication = 'CONNECTED';
    state.acquisition = 'GOOD';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2'
    );

    assert.equal(result.health, null);
    assert.equal(result.lastValidHealth, null);
    assert.equal(result.calculatedAt, null);

    assert.equal(
        result.healthState,
        'INSUFFICIENT_EVIDENCE'
    );

    assert.equal(result.criteria.coverage.ratio, 0);
});

test('Health retention publishes first qualified assessment', () => {

    const { first } = prepareQualifiedHealth();

    assert.equal(first.health, 100);

    assert.equal(
        first.healthState,
        'QUALIFIED_HEALTHY'
    );

    assert.equal(
        first.validity.indicatorsUpdated, true
    );

    assert.equal(first.validity.retained, false);
    assert.equal(first.criteria.coverage.ratio, 0.5);

    assert.equal(
        first.evidence.qualifiedEvaluations, 1
    );
});

test('Health retention preserves assessment during inactivity', () => {

    const { state, at, first } =
        prepareQualifiedHealth();

    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 5000
    );

    assert.equal(result.health, 100);
    assert.equal(result.healthState, 'INACTIVE_HOLD');

    assert.equal(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(result.validity.retained, true);
    assert.equal(result.validity.indicatorsUpdated, false);
});

test('Health retention preserves assessment during active sequence', () => {

    const { state, at, first } =
        prepareQualifiedHealth();

    state.current = {
        sequenceId: 'new-active-sequence'
    };

    state.operationalState = 'PROCESSING';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 1000
    );

    assert.equal(result.health, 100);
    assert.equal(result.healthState, 'ACTIVE_HOLD');

    assert.equal(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(
        result.validity.awaitingSequenceCompletion,
        true
    );
});

test('Health retention invalidates current score on communication loss', () => {

    const { state, at, first } =
        prepareQualifiedHealth();

    state.communication = 'COMMUNICATION_LOST';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 10000
    );

    assert.equal(result.health, null);
    assert.equal(result.current, null);
    assert.equal(result.score, null);

    assert.equal(
        result.healthState,
        'COMMUNICATION_LOST'
    );

    assert.equal(result.calculatedAt, null);
    assert.equal(result.lastValidHealth.score, 100);

    assert.equal(
        result.lastValidAt,
        first.calculatedAt
    );

    assert.equal(
        result.validity.evidenceCurrent, false
    );
});

test('Health retention invalidates current score on partial acquisition', () => {

    const { state, at } =
        prepareQualifiedHealth();

    state.acquisition = 'PARTIAL';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 1000
    );

    assert.equal(result.health, null);

    assert.equal(
        result.healthState,
        'INSUFFICIENT_ACQUISITION'
    );

    assert.equal(result.lastValidHealth.score, 100);
    assert.equal(result.validity.evidenceCurrent, false);
});

test('Health retention recovers without recalculation', () => {

    const { state, at, first } =
        prepareQualifiedHealth();

    state.communication = 'COMMUNICATION_LOST';

    engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 5000
    );

    state.communication = 'CONNECTED';
    state.acquisition = 'GOOD';
    state.operationalState = 'IDLE';

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', null, at + 6000
    );

    assert.equal(result.health, 100);
    assert.equal(result.healthState, 'INACTIVE_HOLD');

    assert.equal(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(result.validity.indicatorsUpdated, false);
    assert.equal(result.evidence.qualifiedEvaluations, 1);
});

test('Health retention separates inconclusive and valid assessments', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const inconclusive = {
        ...sequence,
        sequenceId: 'inconclusive-sequence',
        sequenceStatus: 'INDETERMINATE_SEQUENCE',
        conformity: null,
        detectionAt: new Date(
            Date.parse(sequence.detectionAt) + 5000
        ).toISOString(),
        processingStartedAt: new Date(
            Date.parse(sequence.processingStartedAt) + 5000
        ).toISOString(),
        completedAt: new Date(
            Date.parse(sequence.completedAt) + 5000
        ).toISOString()
    };

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', inconclusive, at + 5000
    );

    assert.equal(result.health, 100);

    assert.equal(
        result.healthState,
        'INCONCLUSIVE_HOLD'
    );

    assert.equal(result.latestAssessment.score, null);
    assert.equal(result.lastValidHealth.score, 100);

    assert.equal(result.criteria.coverage.ratio, 0.5);

    assert.equal(
        result.latestAssessment.criteria.coverage.ratio,
        0
    );

    assert.equal(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(result.validity.latestInconclusive, true);
    assert.equal(result.validity.indicatorsUpdated, false);

    assert.equal(
        result.evidence.inconclusiveEvaluations, 1
    );
});

test('Health retention updates after new qualified sequence', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const next = {
        ...sequence,
        sequenceId: 'next-qualified-sequence'
    };

    for (const field of [
        'detectionAt',
        'processingStartedAt',
        'completedAt'
    ]) {
        next[field] = new Date(
            Date.parse(sequence[field]) + 10000
        ).toISOString();
    }

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', next, at + 10000
    );

    assert.equal(result.health, 100);
    assert.equal(result.healthState, 'QUALIFIED_HEALTHY');

    assert.notEqual(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(result.validity.indicatorsUpdated, true);
    assert.equal(result.validity.retained, false);
    assert.equal(result.evidence.qualifiedEvaluations, 2);

    assert.equal(
        result.lastValidHealth.evaluationId,
        next.sequenceId
    );
});

test('Health retention does not recalculate duplicated sequence', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', sequence, at + 1000
    );

    assert.equal(result.health, 100);

    assert.equal(
        result.calculatedAt,
        first.calculatedAt
    );

    assert.equal(result.validity.indicatorsUpdated, false);
    assert.equal(result.evidence.qualifiedEvaluations, 1);
    assert.equal(result.evidence.inconclusiveEvaluations, 0);
});


function prepareOeeCohort(overrides = {}) {

    const state = engine.emptyState();

    state.communication = 'CONNECTED';
    state.acquisition = 'GOOD';

    Object.assign(state.operationalOeeState, {
        qualifiedProductiveTimeMs: 10000,
        qualifiedWaitingTimeMs: 2000,
        qualifiedPausedTimeMs: 0,
        qualifiedConfirmationTimeMs: 0,

        completedSequences: 2,
        conformingSequences: 2,
        nonConformingSequences: 0,
        indeterminateSequences: 0,
        excludedSequences: 0,

        excludedNonConformingSequences: 0,
        qualifiedIndeterminateSequences: 0,

        ...overrides
    });

    return engine.buildOperationalOee(
        state, 'cpslai2'
    );
}

test('OEE cohort uses common qualified population', () => {

    const result = prepareOeeCohort();

    assert.equal(result.oee.quality, 1);

    assert.equal(
        result.qualityEvidence.qualifiedPopulation, 2
    );

    assert.equal(
        result.qualityEvidence.conformityComplete, true
    );

    assert.equal(
        result.qualityEvidence.qualifiedConformityCoverage, 1
    );

    assert.ok(
        Math.abs(
            result.oee.current -
            (10000 / 12000) * (4173 * 2 / 10000)
        ) < 1e-10
    );
});

test('OEE cohort includes qualified nonconforming sequence', () => {

    const result = prepareOeeCohort({
        conformingSequences: 1,
        nonConformingSequences: 1
    });

    assert.equal(result.oee.quality, 0.5);

    assert.equal(
        result.qualityEvidence.conformityComplete, true
    );

    assert.equal(
        result.qualityEvidence.qualifiedConformityCoverage, 1
    );

    assert.ok(
        Math.abs(
            result.oee.current -
            result.oee.availability *
            result.oee.performance * 0.5
        ) < 1e-10
    );
});

test('OEE cohort separates excluded nonconforming sequences', () => {

    const result = prepareOeeCohort({
        excludedSequences: 1,
        excludedNonConformingSequences: 1
    });

    assert.equal(result.oee.quality, 1);

    assert.equal(
        result.sequenceCounts.excludedNonConforming, 1
    );

    assert.equal(
        result.sequenceCounts.nonConforming, 0
    );

    assert.equal(
        result.coverage.temporalCoverage, 2 / 3
    );

    assert.equal(
        result.coverage.conformityCoverage, 2 / 3
    );

    assert.equal(
        result.qualityEvidence.qualifiedConformityCoverage, 1
    );
});

test('OEE cohort requires complete conformity coverage', () => {

    const result = prepareOeeCohort({
        conformingSequences: 1,
        indeterminateSequences: 1,
        qualifiedIndeterminateSequences: 1
    });

    assert.equal(result.oee.quality, null);
    assert.equal(result.oee.current, null);

    assert.ok(
        Number.isFinite(result.oee.availability)
    );

    assert.ok(
        Number.isFinite(result.oee.performance)
    );

    assert.equal(
        result.qualityEvidence.conformityComplete, false
    );

    assert.equal(
        result.qualityEvidence.qualifiedConformityCoverage, 0.5
    );

    assert.equal(
        result.sequenceCounts.qualifiedIndeterminate, 1
    );

    assert.equal(
        result.calculationState, 'INSUFFICIENT_EVIDENCE'
    );
});

test('OEE cohort remains unavailable without qualified sequences', () => {

    const result = prepareOeeCohort({
        qualifiedProductiveTimeMs: 0,
        qualifiedWaitingTimeMs: 0,
        completedSequences: 0,
        conformingSequences: 0,
        excludedSequences: 1,
        excludedNonConformingSequences: 1
    });

    assert.equal(result.oee.current, null);
    assert.equal(result.oee.availability, null);
    assert.equal(result.oee.performance, null);
    assert.equal(result.oee.quality, null);

    assert.equal(
        result.qualityEvidence.conformityComplete, false
    );

    assert.equal(
        result.qualityEvidence.qualifiedConformityCoverage, null
    );

    assert.equal(
        result.coverage.temporalCoverage, 0
    );
});


function prepareOeeSnapshot() {

    const { state, at } = replayQualifiedJoining();

    const first = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    return {
        state,
        at,
        first,
        acc: state.operationalOeeState
    };
}

test('OEE snapshot preserves complete calculation evidence', () => {

    const { first } = prepareOeeSnapshot();

    const snapshot = first.lastValidIndicators;

    assert.equal(snapshot.snapshotVersion, 2);

    for (const field of [
        'oee',
        'performanceEvidence',
        'qualityEvidence',
        'timing',
        'sequenceCounts',
        'coverage',
        'measurementWindow'
    ]) {
        assert.deepEqual(
            snapshot[field],
            first[field]
        );
    }

    assert.equal(
        snapshot.calculatedAt,
        first.validity.calculatedAt
    );
});

test('OEE snapshot retains original metadata after inconclusive sequence', () => {

    const { state, at, first, acc } =
        prepareOeeSnapshot();

    acc.completedSequences++;
    acc.indeterminateSequences++;
    acc.qualifiedIndeterminateSequences++;

    acc.qualifiedProductiveTimeMs += 5000;
    acc.qualifiedWaitingTimeMs += 1000;

    acc.lastQualifiedSequenceId =
        'inconclusive-qualified-sequence';

    acc.updatedAt =
        new Date(at + 10000).toISOString();

    acc.lastQualifiedAt = acc.updatedAt;

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'INCONCLUSIVE_HOLD'
    );

    assert.deepEqual(result.oee, first.oee);

    for (const field of [
        'performanceEvidence',
        'qualityEvidence',
        'timing',
        'sequenceCounts',
        'coverage',
        'measurementWindow'
    ]) {
        assert.deepEqual(
            result[field],
            first[field]
        );
    }

    assert.equal(
        result.currentAccumulatedEvidence.oee.current,
        null
    );

    assert.equal(
        result.currentAccumulatedEvidence.oee.quality,
        null
    );

    assert.equal(
        result.currentAccumulatedEvidence
            .sequenceCounts.completed,
        2
    );

    assert.equal(
        result.sequenceCounts.completed,
        1
    );

    assert.equal(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    assert.equal(
        result.validity.latestInconclusive,
        true
    );
});

test('OEE snapshot preserves history during communication loss', () => {

    const { state, first } =
        prepareOeeSnapshot();

    state.communication = 'COMMUNICATION_LOST';
    state.acquisition = 'COMMUNICATION_LOST';

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.calculationState,
        'COMMUNICATION_LOST'
    );

    assert.deepEqual(result.oee, {
        current: null,
        availability: null,
        performance: null,
        quality: null
    });

    assert.deepEqual(
        result.lastValidIndicators,
        first.lastValidIndicators
    );

    assert.equal(
        result.communication.state,
        'COMMUNICATION_LOST'
    );

    assert.equal(
        result.validity.evidenceCurrent,
        false
    );
});

test('OEE snapshot updates all metadata after qualified sequence', () => {

    const { state, at, first, acc } =
        prepareOeeSnapshot();

    acc.completedSequences++;
    acc.conformingSequences++;

    acc.qualifiedProductiveTimeMs += 6000;
    acc.qualifiedWaitingTimeMs += 1000;

    acc.lastQualifiedSequenceId =
        'snapshot-next-qualified-sequence';

    acc.updatedAt =
        new Date(at + 15000).toISOString();

    acc.lastQualifiedAt = acc.updatedAt;

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.equal(
        result.validity.indicatorsUpdated,
        true
    );

    assert.equal(
        result.sequenceCounts.completed,
        2
    );

    assert.equal(
        result.qualityEvidence.qualifiedPopulation,
        2
    );

    assert.notDeepEqual(
        result.timing,
        first.timing
    );

    assert.notEqual(
        result.validity.calculatedAt,
        first.validity.calculatedAt
    );

    for (const field of [
        'oee',
        'performanceEvidence',
        'qualityEvidence',
        'timing',
        'sequenceCounts',
        'coverage',
        'measurementWindow'
    ]) {
        assert.deepEqual(
            result.lastValidIndicators[field],
            result[field]
        );
    }
});

test('OEE snapshot remains isolated from returned objects', () => {

    const { state, first } =
        prepareOeeSnapshot();

    const original = JSON.parse(
        JSON.stringify(first.lastValidIndicators)
    );

    first.oee.current = -1;

    first.timing.productiveTimeMs = -1;

    first.lastValidIndicators.oee.current = -1;

    first.currentAccumulatedEvidence
        .sequenceCounts.completed = -1;

    const result = engine.resolveOperationalOee(
        state, 'cpslai2'
    );

    assert.deepEqual(
        result.lastValidIndicators,
        original
    );

    assert.deepEqual(
        result.oee,
        original.oee
    );

    assert.deepEqual(
        result.timing,
        original.timing
    );
});


function shiftHealthSequence(sequence, id, offsetMs) {

    const shifted = {
        ...sequence,
        sequenceId: id
    };

    for (const field of [
        'detectionAt',
        'processingStartedAt',
        'completedAt'
    ]) {
        shifted[field] = new Date(
            Date.parse(sequence[field]) + offsetMs
        ).toISOString();
    }

    return shifted;
}

test('Health chronology rejects nonconsecutive duplicate', () => {

    const { state, sequence, at } =
        prepareQualifiedHealth();

    const next = shiftHealthSequence(
        sequence, 'chronology-next', 10000
    );

    const accepted = engine.resolveOperationalHealth(
        state, 'cpslai2', next, at + 10000
    );

    assert.equal(
        accepted.validity.indicatorsUpdated, true
    );

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', sequence, at + 15000
    );

    assert.equal(
        result.validity.indicatorsUpdated, false
    );

    assert.equal(
        result.evidence.qualifiedEvaluations, 2
    );

    assert.deepEqual(
        result.lastValidHealth,
        accepted.lastValidHealth
    );

    assert.deepEqual(
        result.latestAssessment,
        accepted.latestAssessment
    );
});

test('Health chronology rejects older sequence with different ID', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const older = shiftHealthSequence(
        sequence, 'chronology-older', -10000
    );

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', older, at + 5000
    );

    assert.equal(
        result.validity.indicatorsUpdated, false
    );

    assert.equal(
        result.evidence.qualifiedEvaluations, 1
    );

    assert.deepEqual(
        result.latestAssessment,
        first.latestAssessment
    );
});

test('Health chronology rejects equal completion timestamp', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const equalTime = shiftHealthSequence(
        sequence, 'chronology-equal', 0
    );

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', equalTime, at + 5000
    );

    assert.equal(
        result.validity.indicatorsUpdated, false
    );

    assert.equal(
        result.evidence.qualifiedEvaluations, 1
    );

    assert.deepEqual(
        result.lastValidHealth,
        first.lastValidHealth
    );

    assert.deepEqual(
        result.latestAssessment,
        first.latestAssessment
    );
});

test('Health chronology rejects invalid completion timestamp', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const invalid = {
        ...sequence,
        sequenceId: 'chronology-invalid',
        completedAt: 'INVALID_TIMESTAMP'
    };

    const result = engine.resolveOperationalHealth(
        state, 'cpslai2', invalid, at + 5000
    );

    assert.equal(
        result.validity.indicatorsUpdated, false
    );

    assert.equal(
        result.evidence.qualifiedEvaluations, 1
    );

    assert.equal(
        result.evidence.inconclusiveEvaluations, 0
    );

    assert.deepEqual(
        result.latestAssessment,
        first.latestAssessment
    );
});

test('Health chronology rejects future and accepts subsequent valid sequence', () => {

    const { state, sequence, at, first } =
        prepareQualifiedHealth();

    const future = shiftHealthSequence(
        sequence, 'chronology-future', 60000
    );

    const rejected = engine.resolveOperationalHealth(
        state, 'cpslai2', future, at + 5000
    );

    assert.equal(
        rejected.validity.indicatorsUpdated, false
    );

    assert.deepEqual(
        rejected.latestAssessment,
        first.latestAssessment
    );

    const next = shiftHealthSequence(
        sequence, 'chronology-valid', 10000
    );

    const accepted = engine.resolveOperationalHealth(
        state, 'cpslai2', next, at + 10000
    );

    assert.equal(
        accepted.validity.indicatorsUpdated, true
    );

    assert.equal(
        accepted.evidence.qualifiedEvaluations, 2
    );

    assert.equal(
        accepted.evidence.lastEvaluationId,
        'chronology-valid'
    );

    assert.equal(accepted.health, 100);

    assert.equal(
        accepted.calculatedAt,
        new Date(at + 10000).toISOString()
    );
});


function assertIntegratedUnavailable(outputs) {

    const oee = outputs.oee.operationalOee;
    const health = outputs.health;

    assert.equal(oee.oee.current, null);
    assert.equal(oee.oee.availability, null);
    assert.equal(oee.oee.performance, null);
    assert.equal(oee.oee.quality, null);

    assert.equal(health.health, null);

    assert.equal(oee.validity.evidenceCurrent, false);
    assert.equal(health.validity.evidenceCurrent, false);

    assert.ok(oee.lastValidIndicators);
    assert.ok(health.lastValidHealth);
}

function assertIntegratedRetained(outputs, original) {

    const oee = outputs.oee.operationalOee;
    const health = outputs.health;

    assert.deepEqual(
        oee.oee,
        original.oee.operationalOee.oee
    );

    assert.equal(
        health.health,
        original.health.health
    );

    assert.equal(
        oee.validity.calculatedAt,
        original.oee.operationalOee.validity.calculatedAt
    );

    assert.equal(
        health.calculatedAt,
        original.health.calculatedAt
    );

    assert.equal(oee.validity.indicatorsUpdated, false);
    assert.equal(health.validity.indicatorsUpdated, false);

    assert.equal(oee.validity.retained, true);
    assert.equal(health.validity.retained, true);
}

test('Integrated indicators retain values during inactivity', () => {

    const { state, rest, at, cpsId, outputs } =
        replayQualifiedJoining();

    const result = engine.processMessage(
        state,
        mkBatch(cpsId, 'integration-idle',
            at + 5000, rest),
        at + 5000
    );

    assertIntegratedRetained(result.outputs, outputs);

    assert.equal(
        result.outputs.oee.operationalOee.calculationState,
        'INACTIVE_HOLD'
    );

    assert.equal(
        result.outputs.health.healthState,
        'INACTIVE_HOLD'
    );
});

test('Integrated indicators invalidate values on watchdog timeout', () => {

    const { state, at, cpsId, outputs } =
        replayQualifiedJoining();

    const result = engine.processMessage(
        state,
        {
            topic: 'watchdog/' + cpsId,
            payload: {}
        },
        at + 15000
    );

    assertIntegratedUnavailable(result.outputs);

    assert.equal(
        result.outputs.oee.operationalOee.calculationState,
        'COMMUNICATION_LOST'
    );

    assert.equal(
        result.outputs.health.healthState,
        'COMMUNICATION_LOST'
    );

    assert.deepEqual(
        result.outputs.oee.operationalOee.lastValidIndicators,
        outputs.oee.operationalOee.lastValidIndicators
    );

    assert.deepEqual(
        result.outputs.health.lastValidHealth,
        outputs.health.lastValidHealth
    );
});

test('Integrated indicators invalidate values on OPC UA read failure', () => {

    const { state, at, cpsId } =
        replayQualifiedJoining();

    const result = engine.processMessage(
        state,
        {
            topic: cpsId + '/physical/batch',
            payload: {
                cpsId,
                eventType: 'READ_FAILURE'
            }
        },
        at + 5000
    );

    assertIntegratedUnavailable(result.outputs);

    assert.equal(
        result.outputs.health.healthState,
        'COMMUNICATION_LOST'
    );
});

test('Integrated indicators invalidate values on partial acquisition', () => {

    const { state, rest, at, cpsId } =
        replayQualifiedJoining();

    const message = mkBatch(
        cpsId,
        'integration-partial',
        at + 5000,
        rest
    );

    message.payload.complete = false;
    message.payload.goodCount--;
    message.payload.unavailableCount = 1;

    message.payload.samples[0].available = false;
    message.payload.samples[0].statusCode =
        'BadNoCommunication';

    const result = engine.processMessage(
        state, message, at + 5000
    );

    assertIntegratedUnavailable(result.outputs);

    assert.equal(
        result.outputs.oee.operationalOee.calculationState,
        'INSUFFICIENT_ACQUISITION'
    );

    assert.equal(
        result.outputs.health.healthState,
        'INSUFFICIENT_ACQUISITION'
    );
});

test('Integrated indicators recover after communication loss', () => {

    const { state, rest, at, cpsId, outputs } =
        replayQualifiedJoining();

    const failure = engine.processMessage(
        state,
        {
            topic: cpsId + '/physical/batch',
            payload: {
                cpsId,
                eventType: 'READ_FAILURE'
            }
        },
        at + 4500
    );

    assertIntegratedUnavailable(failure.outputs);

    const recovery = engine.processMessage(
        failure.state,
        mkBatch(cpsId, 'integration-recovery',
            at + 5000, rest),
        at + 5000
    );

    assertIntegratedRetained(
        recovery.outputs, outputs
    );

    assert.equal(
        recovery.outputs.health.communication.state,
        'CONNECTED'
    );
});

test('Integrated indicators ignore duplicated physical batch', () => {

    const { state, rest, at, cpsId } =
        replayQualifiedJoining();

    const before = JSON.parse(JSON.stringify(state));

    const result = engine.processMessage(
        state,
        mkBatch(cpsId, 'qualified2-4000',
            at + 4000, rest),
        at + 5000
    );

    assert.equal(result.ignored, true);
    assert.equal(result.reason, 'DUPLICATE_BATCH');

    assert.equal(result.outputs, undefined);

    assert.deepEqual(result.state, before);
});

test('Integrated indicators preserve values on configuration command', () => {

    const { state, at, cpsId, outputs } =
        replayQualifiedJoining();

    const result = engine.processMessage(
        state,
        {
            topic: 'control/' + cpsId,
            payload: {
                action: 'CONFIGURE',
                idealCycleTimeMs: 9000
            }
        },
        at + 5000
    );

    assert.equal(result.control.accepted, true);

    assertIntegratedRetained(
        result.outputs, outputs
    );

    assert.equal(
        result.outputs.oee.reference.idealCycleTimeMs,
        9000
    );

    assert.equal(
        result.outputs.oee.operationalOee
            .performanceEvidence.reference.referenceTimeMs,
        4173
    );
});


test('Indicator migration initializes current versions', () => {

    const state = engine.emptyState();

    assert.equal(
        state.operationalOeeState.schemaVersion, 2
    );

    assert.equal(
        state.operationalHealthState.schemaVersion, 2
    );

    assert.equal(
        state.operationalOeeState.lastValidIndicators, null
    );

    assert.equal(
        state.operationalHealthState.lastValidHealth, null
    );
});

function prepareLegacyIndicatorState() {

    const fixture = replayQualifiedJoining();

    fixture.state.operationalOeeState.schemaVersion = 1;
    fixture.state.operationalHealthState.schemaVersion = 1;

    return fixture;
}

function migrateLegacyIndicatorState(fixture) {

    const { state, rest, at, cpsId } = fixture;

    return engine.processMessage(
        state,
        mkBatch(
            cpsId,
            'migration-first-batch',
            at + 5000,
            rest
        ),
        at + 5000
    );
}

test('Indicator migration archives incompatible accumulators', () => {

    const fixture = prepareLegacyIndicatorState();

    const oldOee = JSON.parse(JSON.stringify(
        fixture.state.operationalOeeState
    ));

    const oldHealth = JSON.parse(JSON.stringify(
        fixture.state.operationalHealthState
    ));

    const result = migrateLegacyIndicatorState(fixture);
    const state = result.state;

    assert.equal(
        state.operationalOeeState.schemaVersion, 2
    );

    assert.equal(
        state.operationalHealthState.schemaVersion, 2
    );

    assert.equal(
        state.operationalOeeState.completedSequences, 0
    );

    assert.equal(
        state.operationalHealthState.qualifiedEvaluations, 0
    );

    assert.equal(
        state.indicatorMigrationHistory.length, 1
    );

    const migration = state.indicatorMigrationHistory[0];

    assert.deepEqual(
        migration.archivedOeeState, oldOee
    );

    assert.deepEqual(
        migration.archivedHealthState, oldHealth
    );

    assert.equal(
        result.outputs.oee.operationalOee.oee.current, null
    );

    assert.equal(result.outputs.health.health, null);
});

test('Indicator migration preserves physical and experimental history', () => {

    const fixture = prepareLegacyIndicatorState();

    const before = JSON.parse(JSON.stringify(
        fixture.state
    ));

    const result = migrateLegacyIndicatorState(fixture);
    const state = result.state;

    assert.deepEqual(state.cycles, before.cycles);

    assert.deepEqual(state.config, before.config);

    assert.deepEqual(
        state.windowHistory, before.windowHistory
    );

    assert.deepEqual(
        state.evaluationWindow, before.evaluationWindow
    );

    assert.deepEqual(
        state.qualityConfirmations,
        before.qualityConfirmations
    );

    assert.deepEqual(
        state.categoryCounts, before.categoryCounts
    );

    assert.equal(
        state.completedSequences,
        before.completedSequences
    );

    assert.equal(
        state.totalSequences,
        before.totalSequences
    );
});

test('Indicator migration is idempotent', () => {

    const fixture = prepareLegacyIndicatorState();

    const first = migrateLegacyIndicatorState(fixture);

    const migrationHistory = JSON.parse(JSON.stringify(
        first.state.indicatorMigrationHistory
    ));

    const second = engine.processMessage(
        first.state,
        mkBatch(
            fixture.cpsId,
            'migration-second-batch',
            fixture.at + 6000,
            fixture.rest
        ),
        fixture.at + 6000
    );

    assert.equal(
        second.state.indicatorMigrationHistory.length, 1
    );

    assert.deepEqual(
        second.state.indicatorMigrationHistory,
        migrationHistory
    );

    assert.equal(
        second.state.operationalOeeState.schemaVersion, 2
    );

    assert.equal(
        second.state.operationalHealthState.schemaVersion, 2
    );
});

test('Indicator migration excludes interrupted physical sequence', () => {

    const fixture = replayQualifiedJoining();

    const { rest, at, cpsId } = fixture;

    const detected = {
        ...rest,
        G2BG2: true
    };

    const processing = {
        ...detected,
        G1BG1: false,
        G1BG2: true,
        G1BG3: false,
        G1BP1: true
    };

    const started = engine.processMessage(
        fixture.state,
        mkBatch(
            cpsId, 'migration-detection',
            at + 5000, detected
        ),
        at + 5000
    );

    const active = engine.processMessage(
        started.state,
        mkBatch(
            cpsId, 'migration-processing',
            at + 6000, processing
        ),
        at + 6000
    );

    assert.ok(active.state.current);

    const interruptedId =
        active.state.current.sequenceId;

    active.state.operationalOeeState.schemaVersion = 1;
    active.state.operationalHealthState.schemaVersion = 1;

    const result = engine.processMessage(
        active.state,
        mkBatch(
            cpsId, 'migration-interrupted-close',
            at + 7000, rest
        ),
        at + 7000
    );

    assert.equal(
        result.state.indicatorMigrationHistory[0]
            .interruptedSequenceId,
        interruptedId
    );

    assert.ok(result.completed);

    assert.equal(
        result.completed.sequenceStatus,
        'INDETERMINATE_SEQUENCE'
    );

    assert.equal(
        result.state.operationalOeeState.completedSequences,
        0
    );

    assert.equal(
        result.state.operationalHealthState.qualifiedEvaluations,
        0
    );

    assert.equal(
        result.outputs.oee.operationalOee.oee.current, null
    );

    assert.equal(result.outputs.health.health, null);
});
