'use client';

import React, { useMemo, useState } from 'react';

const pct = (value) => Number.isFinite(Number(value)) ? `${(Number(value) * 100).toFixed(2)}%` : '—';
const fieldStyle = { padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, minWidth: 150 };
const buttonStyle = { padding: '8px 12px', border: 0, borderRadius: 8, background: '#0f766e', color: 'white', fontWeight: 700, cursor: 'pointer' };

export default function PhysicalOeeExperimentalPanel({ cpsId, cps, onControl, connected }) {
  const normalizedId = String(cpsId || '').toLowerCase();
  const supported = normalizedId === 'cpslai2' || normalizedId === 'cpslai3';
  const physicalOee = cps?.physicalMonitoring?.oee || cps?.physicalOee || null;
  const windowState = physicalOee?.evaluationWindow || null;
  const [windowId, setWindowId] = useState('');
  const [idealCycleTimeMs, setIdealCycleTimeMs] = useState('');
  const [idealSource, setIdealSource] = useState('EXPERIMENTALLY_SELECTED_BY_RESEARCHER');
  const [actor, setActor] = useState('');
  const [qualityType, setQualityType] = useState('HUMAN_IN_PERSON');
  const [restStart, setRestStart] = useState('');
  const [restEnd, setRestEnd] = useState('');
  const [coverageConfirmed, setCoverageConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const empirical = normalizedId === 'cpslai2'
    ? { mean: 8996.4, min: 8099, max: 9389, acquisition: 1000 }
    : { mean: 4976.8, min: 4661, max: 5174, acquisition: 500 };
  const activeWindowId = windowState?.windowId || windowId;
  const active = windowState?.status === 'ACTIVE';
  const metrics = useMemo(() => physicalOee?.oee || {}, [physicalOee]);

  if (!supported) return null;

  const send = async (payload, success) => {
    setFeedback('Sending…');
    try {
      await onControl(normalizedId, payload);
      setFeedback(success);
    } catch (error) {
      setFeedback(error?.message || 'Unable to send the OEE control.');
    }
  };
  const configure = () => send({
    action: 'CONFIGURE',
    idealCycleTimeMs: Number(idealCycleTimeMs),
    idealCycleTimeSource: idealSource,
    plannedRestIntervals: restStart && restEnd
      ? [{ startAt: new Date(restStart).toISOString(), endAt: new Date(restEnd).toISOString(), reason: 'PLANNED_REST' }]
      : [],
  }, 'Configuration sent; persisted projection will update on acknowledgement.');
  const start = () => send({ action: 'START_EVALUATION_WINDOW', windowId, actor }, 'Window start requested.');
  const finish = async () => {
    await send({ action: 'CONFIGURE', coverageConfirmed }, 'Coverage decision sent.');
    await send({ action: 'END_EVALUATION_WINDOW', windowId: activeWindowId, actor }, 'Window end requested.');
  };
  const recordQuality = (conforming) => send({
    action: 'RECORD_QUALITY_EVIDENCE',
    evidenceId: `${activeWindowId}-${Date.now()}-${conforming ? 'OK' : 'NOK'}`,
    windowId: activeWindowId,
    conforming,
    evidenceType: qualityType,
    scopeType: 'WINDOW',
    scopeId: activeWindowId,
    confirmedBy: actor,
  }, conforming ? 'Conforming evidence sent.' : 'Non-conforming evidence sent.');

  return (
    <section style={{ padding: 16, border: '1px solid #cbd5e1', borderRadius: 14, background: '#f8fafc', display: 'grid', gap: 12 }}>
      <div>
        <strong>Physical OEE experimental session</strong>
        <div style={{ color: '#475569', fontSize: 13 }}>
          Existing read-only Physical OEE/Health V1 engine. No PLC or OPC UA write is issued.
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <span>Experimental reference: mean {empirical.mean} ms; range {empirical.min}–{empirical.max} ms.</span>
        <span>Nominal acquisition: {empirical.acquisition} ms.</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input style={fieldStyle} type="number" min="1" placeholder="Configured ideal cycle (ms)" value={idealCycleTimeMs} onChange={(event) => setIdealCycleTimeMs(event.target.value)} />
        <input style={fieldStyle} placeholder="Parameter provenance" value={idealSource} onChange={(event) => setIdealSource(event.target.value)} />
        <label style={{ fontSize: 12 }}>Planned rest start <input style={fieldStyle} type="datetime-local" value={restStart} onChange={(event) => setRestStart(event.target.value)} /></label>
        <label style={{ fontSize: 12 }}>Planned rest end <input style={fieldStyle} type="datetime-local" value={restEnd} onChange={(event) => setRestEnd(event.target.value)} /></label>
        <button style={buttonStyle} disabled={!connected || !(Number(idealCycleTimeMs) > 0)} onClick={configure}>Save parameters</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input style={fieldStyle} placeholder="Evaluation window ID" value={windowId} onChange={(event) => setWindowId(event.target.value)} disabled={active} />
        <input style={fieldStyle} placeholder="Researcher/operator" value={actor} onChange={(event) => setActor(event.target.value)} />
        <button style={buttonStyle} disabled={!connected || active || !windowId.trim()} onClick={start}>Start window</button>
        <label><input type="checkbox" checked={coverageConfirmed} onChange={(event) => setCoverageConfirmed(event.target.checked)} /> acquisition coverage reviewed</label>
        <button style={{ ...buttonStyle, background: '#9a3412' }} disabled={!connected || !active} onClick={finish}>End window</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select style={fieldStyle} value={qualityType} onChange={(event) => setQualityType(event.target.value)}>
          <option value="HUMAN_IN_PERSON">In-person confirmation</option>
          <option value="SENSOR_INDEPENDENT">Independent sensor confirmation</option>
        </select>
        <button style={buttonStyle} disabled={!connected || !active || !actor.trim()} onClick={() => recordQuality(true)}>Add conforming</button>
        <button style={{ ...buttonStyle, background: '#b91c1c' }} disabled={!connected || !active || !actor.trim()} onClick={() => recordQuality(false)}>Add non-conforming</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
        {[
          ['Window', windowState ? `${windowState.windowId} / ${windowState.status}` : '—'],
          ['Processed', physicalOee?.production?.totalCount ?? '—'],
          ['Conforming', physicalOee?.production?.conformingCount ?? '—'],
          ['Non-conforming', physicalOee?.production?.nonConformingCount ?? '—'],
          ['Availability', pct(metrics.availability)],
          ['Performance', pct(metrics.performance)],
          ['Quality', pct(metrics.quality)],
          ['OEE', pct(metrics.current)],
        ].map(([label, value]) => <div key={label} style={{ padding: 10, background: 'white', borderRadius: 8 }}><small>{label}</small><div><strong>{value}</strong></div></div>)}
      </div>
      <div style={{ color: '#475569', fontSize: 13 }}>
        State: {physicalOee?.calculationState || 'PARTIAL'} · Evidence: {physicalOee?.evidenceStatus || 'not available'} · Quality provenance: {physicalOee?.quality?.type || 'NOT_AVAILABLE'}
      </div>
      {feedback ? <div role="status" style={{ fontSize: 13 }}>{feedback}</div> : null}
    </section>
  );
}
