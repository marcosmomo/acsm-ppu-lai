'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildQualifiedHistoricalAnalytics,
  createPhysicalAnalyticsState,
  descriptiveStatistics,
  ingestPhysicalRealtimeSnapshot,
  summarizePhysicalAnalytics,
} from '../lib/analytics/cpsLai1PhysicalAnalytics.mjs';
import {
  deriveCpsLai1PhysicalProductionActivity,
  formatPhysicalTimestamp,
  observeCpsLai1CounterReset,
  selectCpsLai1ProductionMetrics,
} from '../lib/analytics/cpsLai1PhysicalPresentation.mjs';
import { evaluatePhysicalRecommendationGovernance } from '../lib/governance/physicalRecommendationGovernance.mjs';
import { buildCanonicalHistoricalAnalytics } from '../lib/analytics/canonicalPhysicalHistory.mjs';
import styles from './CpsLai1PhysicalAnalytics.module.css';

const SERIES = [
  ['oee', 'OEE', '#2563eb'],
  ['health', 'Health', '#16a34a'],
  ['availability', 'Availability', '#7c3aed'],
  ['performance', 'Performance', '#ea580c'],
  ['quality', 'Quality', '#0891b2'],
];
const PERIODS = [
  ['1h', 'Last hour', 60 * 60 * 1000],
  ['6h', 'Last 6 hours', 6 * 60 * 60 * 1000],
  ['24h', 'Last 24 hours', 24 * 60 * 60 * 1000],
  ['7d', 'Last 7 days', 7 * 24 * 60 * 60 * 1000],
  ['custom', 'Custom period', null],
];
const RECORD_TYPES = ['telemetry', 'oee', 'health', 'operational_state'];
const COUNTER_RESET_STORAGE_KEY = 'acsm:cpslai1:physical-counter-reset-observation:v1';
const HISTORICAL_PAGE_LIMIT = 100;
const HISTORICAL_PAGE_BATCH = 50;

const present = (value) => value !== null && value !== undefined && value !== '';
const fmt = (value, digits = 2) => present(value) && Number.isFinite(Number(value))
  ? Number(value).toFixed(digits)
  : '—';
const pct = (value) => present(value) && Number.isFinite(Number(value))
  ? `${(Number(value) * 100).toFixed(1)}%`
  : '—';
const healthPct = (value) => present(value) && Number.isFinite(Number(value))
  ? `${Number(value).toFixed(1)}%`
  : '—';
const dateTime = (value) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString('en-GB') : '—';
};
const localInputDate = (date) => {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

function mergeIndicatorSeries(state) {
  const byTime = new Map();
  for (const item of state?.oeeSamples || []) {
    const key = item.timestamp;
    byTime.set(key, {
      ...(byTime.get(key) || {}),
      timestamp: key,
      oee: item.oee === null ? null : item.oee * 100,
      availability: item.availability === null ? null : item.availability * 100,
      performance: item.performance === null ? null : item.performance * 100,
      quality: item.quality === null ? null : item.quality * 100,
    });
  }
  for (const item of state?.healthSamples || []) {
    const key = item.timestamp;
    byTime.set(key, { ...(byTime.get(key) || {}), timestamp: key, health: item.score });
  }
  return [...byTime.values()]
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .map((item) => ({ ...item, label: new Date(item.timestamp).toLocaleTimeString('en-GB') }));
}

function StatGrid({ statistics, formatter = fmt, unit = '' }) {
  const items = [
    ['Latest', statistics?.latest],
    ['Minimum', statistics?.min],
    ['Maximum', statistics?.max],
    ['Mean', statistics?.mean],
    ['Median', statistics?.median],
    ['Samples', statistics?.count, (value) => String(value ?? 0)],
    ['Observed range', statistics?.range],
    ['Absolute variation', statistics?.absoluteVariation],
    ['Variance', statistics?.variance],
    ['Standard deviation', statistics?.standardDeviation ?? statistics?.dispersion],
  ];
  return (
    <div className={styles.statGrid}>
      {items.map(([label, value, custom]) => (
        <div className={styles.stat} key={label}>
          <span>{label}</span>
          <strong>{custom ? custom(value) : `${formatter(value)}${present(value) ? unit : ''}`}</strong>
        </div>
      ))}
    </div>
  );
}

function IndicatorsChart({ state, historical = false }) {
  const data = useMemo(() => mergeIndicatorSeries(state), [state]);
  const [selected, setSelected] = useState(() => new Set(SERIES.map(([key]) => key)));
  const toggle = (key) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div><span>{historical ? 'HISTORICAL INDICATORS' : 'OPERATIONAL INDICATORS'}</span><h3>{historical ? 'Selected-period qualified results' : 'Qualified evidence timeline'}</h3></div>
        <div className={styles.seriesPicker}>
          {SERIES.map(([key, label, color]) => (
            <label key={key}><input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} /><i style={{ background: color }} />{label}</label>
          ))}
        </div>
      </div>
      {data.length ? (
        <div className={styles.chart} data-testid="physical-indicators-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={28} />
              <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`]} labelFormatter={(_, rows) => dateTime(rows?.[0]?.payload?.timestamp)} />
              <Legend />
              {SERIES.filter(([key]) => selected.has(key)).map(([key, label, color]) => (
                <Line key={key} type="monotone" dataKey={key} name={label} stroke={color} strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
  ) : <div className={styles.empty}>{historical ? 'No qualified indicator evaluations were recovered for this period yet. Load another bounded page batch if the period is partial.' : 'Waiting for new qualified physical evaluations. Heartbeats do not create chart samples.'}</div>}
    </section>
  );
}

function HealthEvidence({ health }) {
  const criteria = health?.criteria || {};
  const coverage = criteria?.coverage || {};
  const preserved = health?.label === 'INACTIVE_HOLD';
  const unavailable = health?.score === null || health?.score === undefined;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><div><span>HEALTH EVIDENCE</span><h3>Qualified physical criteria conformity</h3></div><b className={styles.badge}>{unavailable ? 'Unavailable' : preserved ? 'Preserved value' : 'Current evaluation'}</b></div>
      <div className={styles.heroMetrics}>
        <div><span>Health score</span><strong>{healthPct(health?.score)}</strong></div>
        <div><span>Health state</span><strong>{health?.label || 'Unavailable'}</strong></div>
        <div><span>Evaluation state</span><strong>{health?.evaluationState || 'Unavailable'}</strong></div>
        <div><span>Coverage</span><strong>{pct(coverage?.ratio)}</strong></div>
      </div>
      <div className={styles.criteriaGrid}>
        {[
          ['Evaluated', criteria?.evaluated],
          ['Conforming', criteria?.conforming],
          ['Non-conforming', criteria?.nonConforming],
          ['Not evaluated', criteria?.notEvaluated],
        ].map(([label, items]) => <div key={label}><span>{label}</span><strong>{Array.isArray(items) ? items.length : 0}</strong><small>{Array.isArray(items) && items.length ? items.map((item) => item?.id || item).join(', ') : 'None'}</small></div>)}
      </div>
      <div className={styles.metaGrid}>
        <div><span>Calculated at</span><strong>{dateTime(health?.calculatedAt)}</strong></div>
        <div><span>Last evidence at</span><strong>{dateTime(health?.lastEvidenceAt)}</strong></div>
        <div><span>Last valid at</span><strong>{dateTime(health?.lastValidAt)}</strong></div>
        <div><span>Last evaluation ID</span><strong>{health?.evidence?.lastEvaluationId || '—'}</strong></div>
        <div><span>Source</span><strong>{health?.source || '—'}</strong></div>
        <div><span>Method</span><strong>{health?.method || '—'}</strong></div>
      </div>
      <p className={styles.note}>A score of 100% means conformity of the criteria actually evaluated; it is not a complete diagnosis of mechanical integrity.</p>
    </section>
  );
}

function ActivityPanel({ cps, production, counterResetCount }) {
  const physicalActivity = deriveCpsLai1PhysicalProductionActivity({ oee: cps?.oee, health: cps?.health });
  const communication = physicalActivity === 'UNAVAILABLE'
    ? 'Unavailable'
    : physicalActivity === 'UNKNOWN' ? 'Unknown' : 'Available';
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><div><span>OPERATIONAL ACTIVITY</span><h3>Production and communication observations</h3></div></div>
      <div className={styles.activityGrid}>
        <div><span>Communication</span><strong>{communication}</strong></div>
        <div><span>Total count</span><strong>{fmt(production?.totalCount, 0)}</strong></div>
        <div><span>Completed cycles</span><strong>{fmt(production?.completedCycles, 0)}</strong></div>
        <div><span>Incomplete cycles</span><strong>{fmt(production?.incompleteCycles, 0)}</strong></div>
        <div><span>Counter resets observed</span><strong>{counterResetCount}</strong></div>
      </div>
      <p className={styles.note}>Counters come directly from the latest CPS production payload and remain visible during inactivity. CPS snapshot update: {dateTime(production?.snapshotTimestamp)}.</p>
      <p className={styles.note}>Inactivity and incomplete cycles are observations, not failures. Communication loss means unavailable evidence, not mechanical degradation.</p>
    </section>
  );
}

function ScientificLimitations() {
  return <section className={styles.limitations}>
    <strong>Measurement qualifications</strong>
    <ul>
      <li>OEE is a productive-activity-conditioned experimental indicator; inactivity periods are excluded.</li>
      <li>Performance uses a provisional reference cycle time.</li>
      <li>Quality is an experimental assumption; product quality is not validated.</li>
      <li>Health measures qualified physical criteria conformity and coverage, not complete mechanical integrity.</li>
      <li>AlarmSignal has UNVALIDATED_SEMANTICS and is excluded from qualified analytics.</li>
    </ul>
  </section>;
}

function PhysicalLearningPanel({ learning }) {
  const profiles = learning?.learnedProfiles || {};
  const performance = profiles.operationalPerformance || {};
  const cycles = profiles.productionCycles || {};
  const sequences = profiles.qualifiedPhysicalSequences || {};
  const statistics = (value, suffix = '') => value === null || value === undefined || !Number.isFinite(Number(value))
    ? 'Unavailable' : `${Number(value).toFixed(2)}${suffix}`;
  const metricDetail = (key) => {
    const item = performance.perWindowMetrics?.[key] || {};
    const asPercent = (value) => value === null || value === undefined ? '—' : `${(Number(value) * 100).toFixed(2)}%`;
    return `n=${item.count ?? 0} · min ${asPercent(item.min)} · max ${asPercent(item.max)} · mean ${asPercent(item.mean)} · median ${asPercent(item.median)} · variance ${item.variance === null || item.variance === undefined ? '—' : `${(item.variance * 10000).toFixed(4)} pp²`} · SD ${item.standardDeviation === null || item.standardDeviation === undefined ? '—' : `${(item.standardDeviation * 100).toFixed(2)} pp`}`;
  };
  return <section className={styles.panel} data-testid="cpslai1-physical-learning">
    <div className={styles.panelHead}><div><span>PHYSICAL LEARNING V1</span><h3>Local qualified-evidence model</h3></div><b className={styles.badge}>{learning?.modelStatus || 'Unavailable'}</b></div>
    {learning ? <>
      <div className={styles.heroMetrics}>
        <div><span>Model version</span><strong>{learning.modelVersion || '—'}</strong></div>
        <div><span>Method</span><strong>{learning.learningMethod || '—'}</strong></div>
        <div><span>Learning update</span><strong>{learning.updateState || 'IDLE'}</strong></div>
        <div><span>Model created</span><strong>{dateTime(learning.createdAt)}</strong></div>
        <div><span>Unique evaluations</span><strong>{learning.uniqueEvaluationCount ?? 0}</strong></div>
        <div><span>Productive windows</span><strong>{learning.productiveWindowCount ?? 0}</strong></div>
        <div><span>Observed OEE cycles</span><strong>{learning.observedCycleCount ?? 0}</strong></div>
        <div><span>Qualified sequences</span><strong>{learning.qualifiedSequenceCount ?? 0}</strong></div>
        <div><span>Training period</span><strong>{dateTime(learning.trainingPeriod?.from)} – {dateTime(learning.trainingPeriod?.to)}</strong></div>
        <div><span>Service update</span><strong>{dateTime(learning.updatedAt)}</strong></div>
      </div>
      <h4>Operational Performance Profile — one value per productive window</h4>
      <div className={styles.criteriaGrid}>{['oee', 'availability', 'performance', 'quality'].map((key) => <div key={key}><span>{key.toUpperCase()}</span><small>{metricDetail(key)}</small></div>)}</div>
      <h4>Separate physical duration profiles</h4>
      <div className={styles.activityGrid}>
        <div><span>OEE cycle durations</span><strong>n={cycles.uniqueCycleCount ?? 0} · mean {statistics(cycles.durationMs?.mean, ' ms')}</strong><small>min {statistics(cycles.durationMs?.min, ' ms')} · max {statistics(cycles.durationMs?.max, ' ms')} · median {statistics(cycles.durationMs?.median, ' ms')} · variance {statistics(cycles.durationMs?.variance, ' ms²')} · SD {statistics(cycles.durationMs?.standardDeviation, ' ms')}</small></div>
        <div><span>Health sequence durations</span><strong>n={sequences.uniqueSequenceCount ?? 0} · mean {statistics(sequences.durationMs?.mean, ' ms')}</strong><small>min {statistics(sequences.durationMs?.min, ' ms')} · max {statistics(sequences.durationMs?.max, ' ms')} · median {statistics(sequences.durationMs?.median, ' ms')} · variance {statistics(sequences.durationMs?.variance, ' ms²')} · SD {statistics(sequences.durationMs?.standardDeviation, ' ms')}</small></div>
        <div><span>Health coverage mean</span><strong>{statistics(sequences.evaluationCoverage?.mean === null ? null : sequences.evaluationCoverage?.mean * 100, '%')}</strong></div>
      </div>
      <p className={styles.note}>Received from the local CPS-LAI-01 service over MQTT; these are service-produced learned profiles, not statistics recalculated by this interface. Reconstruction: {learning.reconstruction?.complete ? 'complete for the requested bounded interval' : 'partial or limited'}; no durable model checkpoint is claimed.</p>
      {(learning.methodologicalLimitations || []).map((item, index) => <p className={styles.note} key={`${index}-${item}`}>{item}</p>)}
    </> : <div className={styles.empty}>Physical Learning service data is not currently available. This does not imply an operational fault.</div>}
  </section>;
}

function PhysicalReasoningPanel({ reasoning }) {
  const entries = (value = {}) => Object.entries(value || {});
  const display = (value) => value === null || value === undefined ? 'Unavailable' : typeof value === 'number' ? Number(value).toFixed(4) : String(value);
  const minimumReferenceSamples = Number(reasoning?.parameters?.minimumReferenceSamples ?? 5);
  const isCompared = (reference) => Number(reference?.count) >= minimumReferenceSamples && Number.isFinite(Number(reference?.standardDeviation)) && Number(reference.standardDeviation) > 0;
  const comparedReferences = entries(reasoning?.referenceValues).filter(([, reference]) => isCompared(reference));
  return <section className={styles.panel} data-testid="cpslai1-physical-reasoning">
    <div className={styles.panelHead}><div><span>PHYSICAL REASONING V1</span><h3>Qualified real-time reference comparison</h3></div><b className={styles.badge}>{reasoning?.reasoningState || 'Unavailable'}</b></div>
    {reasoning ? <>
      <div className={styles.heroMetrics}>
        <div><span>Reasoning Status</span><strong>{reasoning.reasoningState}</strong></div>
        <div><span>Learning Model Version</span><strong>{reasoning.modelVersion}</strong></div>
        <div><span>Model Status</span><strong>{reasoning.modelStatus}</strong></div>
        <div><span>Activity State</span><strong>{reasoning.activityState}</strong></div>
        <div><span>Communication State</span><strong>{reasoning.communicationState}</strong></div>
        <div><span>Last Evaluation</span><strong>{dateTime(reasoning.evaluatedAt)}</strong></div>
      </div>
      <h4>Interpretation</h4><p className={styles.note}>{reasoning.interpretation}</p>
      <h4>Observed Values</h4>
      <div className={styles.criteriaGrid}>{entries(reasoning.observedValues).length ? entries(reasoning.observedValues).map(([key, value]) => {
        const reference = reasoning.referenceValues?.[key];
        const compared = isCompared(reference);
        return <div key={key}><span>{key}</span><strong>{display(value)}</strong><small>{compared ? `Compared with learned reference (n=${reference.count}).` : 'Observed only; no statistically comparable reference.'}</small></div>;
      }) : <div><span>Evidence</span><strong>No productive indicator was evaluated.</strong></div>}</div>
      <h4>Compared with Learned Reference</h4>
      <div className={styles.criteriaGrid}>{comparedReferences.length ? comparedReferences.map(([key, value]) => <div key={key}><span>{key}</span><small>n={value.count} · mean {display(value.mean)} · median {display(value.median)} · SD {display(value.standardDeviation)}</small></div>) : <div><span>Reference</span><strong>No observed indicator met the comparison criteria.</strong></div>}</div>
      <h4>Detected Deviations</h4>
      {reasoning.deviations?.length ? reasoning.deviations.map((item, index) => <p className={styles.note} key={`${item.indicator}-${index}`}><strong>{item.indicator}:</strong> {item.interpretation}</p>) : <p className={styles.note}>No qualified deviation detected.</p>}
      <h4>Evidence and Limitations</h4>
      <p className={styles.note}>{reasoning.evidenceCount} qualified evidence item(s); reference model {reasoning.modelVersion}. Evidence timestamp: {dateTime(reasoning.timestamp)}.</p>
      {(reasoning.limitations || []).map((item, index) => <p className={styles.note} key={`${index}-${item}`}>{item}</p>)}
    </> : <div className={styles.empty}>Physical Reasoning data is not currently available. This does not imply a deviation or fault.</div>}
  </section>;
}

const emphasisGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, margin: '16px 0' };
const emphasisCardStyle = { display: 'grid', alignContent: 'start', gap: 7, minWidth: 0, padding: 16, border: '1px solid #e2e8f0', borderRadius: 14, background: '#f8fafc' };
const emphasisLabelStyle = { color: '#475569', fontSize: 12, fontWeight: 800 };
const emphasisValueStyle = { color: '#0f172a', fontSize: 'clamp(1.25rem, 3vw, 1.75rem)', lineHeight: 1.2, overflowWrap: 'anywhere' };
const emphasisNoteStyle = { color: '#64748b', fontSize: 12, lineHeight: 1.5, overflowWrap: 'anywhere' };
const compactGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 8, margin: '14px 0' };
const referenceCardStyle = { display: 'grid', gap: 5, minWidth: 0, padding: 10, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc' };
const detailsStyle = { marginTop: 12, padding: 12, border: '1px solid #e2e8f0', borderRadius: 12, background: '#fbfdff', color: '#334155' };
const evidenceListStyle = { margin: '10px 0 0', paddingLeft: 20, display: 'grid', gap: 8, fontSize: 12, lineHeight: 1.5 };

function PhysicalPredictionPanel({ prediction }) {
  const duration = (value) => value !== null && value !== undefined && Number.isFinite(Number(value))
    ? { seconds: `${(Number(value) / 1000).toFixed(3)} s`, milliseconds: `${Number(value).toFixed(0)} ms` }
    : null;
  const errorDuration = (value) => duration(value) || { seconds: 'Unavailable', milliseconds: 'No evaluated value' };
  const methodLabel = prediction?.method === 'ROLLING_MEDIAN_OF_QUALIFIED_PHYSICAL_SEQUENCE_DURATIONS_V1'
    ? 'Rolling Median of Qualified Physical Sequence Durations'
    : String(prediction?.method || 'Unavailable').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  const predictedNext = duration(prediction?.predictedValues?.nextCompleteCycleDurationMs);
  const lastObserved = duration(prediction?.observedValues?.latestQualifiedSequenceDurationMs ?? prediction?.observedValues?.latestCompleteCycleDurationMs);
  const evaluation = prediction?.latestEvaluation;
  const evaluatedForecast = duration(evaluation?.predictedMs);
  const evaluatedObservation = duration(evaluation?.observedMs);
  const mae = duration(prediction?.evaluationMetrics?.maeMs);
  const rmse = duration(prediction?.evaluationMetrics?.rmseMs);
  const persistenceMae = duration(prediction?.evaluationMetrics?.persistenceMaeMs);
  const persistenceRmse = duration(prediction?.evaluationMetrics?.persistenceRmseMs);
  const predictionStateLabel = {
    PREDICTION_GENERATED: 'Forecast Generated', PREDICTION_EVALUATED: 'Forecast Evaluated',
    INACTIVE: 'Inactive — No Production', COMMUNICATION_LOST: 'Communication Lost', INSUFFICIENT_EVIDENCE: 'Insufficient Evidence',
  }[prediction?.predictionState] || 'Unavailable';
  return <section className={styles.panel} data-testid="cpslai1-physical-prediction">
    <div className={styles.panelHead}><div><span>PHYSICAL PREDICTION V1</span><h3>Next qualified physical-sequence duration</h3></div><b className={styles.badge}>{predictionStateLabel}</b></div>
    {prediction ? <>
      <div className={styles.heroMetrics}>
        <div><span>Prediction Status</span><strong>{predictionStateLabel}</strong></div>
        <div><span>Method</span><strong>{methodLabel}</strong></div>
        <div><span>Predictive Target</span><strong>{prediction.target?.description || 'Qualified physical Entry → Middle → Exit sequence duration'}</strong></div>
        <div><span>Horizon</span><strong>{prediction.horizon}</strong></div>
        <div><span>Learning Model Version</span><strong>{prediction.modelVersion}</strong></div>
        <div><span>Qualified Cycle Samples</span><strong>{prediction.parameters?.rollingWindowSize ? `${prediction.evidence?.evidenceCount ?? 0} / ${prediction.parameters.rollingWindowSize}` : prediction.evidence?.evidenceCount ?? 0}</strong></div>
        <div><span>Last Evaluation</span><strong>{dateTime(prediction.evaluatedAt)}</strong></div>
      </div>
      {prediction.reason ? <p className={styles.note}>{prediction.reason}</p> : null}
      <div style={emphasisGridStyle}>
        <div style={{ ...emphasisCardStyle, borderColor: '#93c5fd', background: '#eff6ff' }}>
          <span style={emphasisLabelStyle}>Predicted Next Cycle</span><strong style={emphasisValueStyle}>{predictedNext?.seconds || 'No current forecast'}</strong>
          <small style={emphasisNoteStyle}>{predictedNext ? `Original value: ${predictedNext.milliseconds} · issued ${dateTime(prediction.issuedAt || prediction.evaluatedAt)}` : 'No forecast is available for the current state.'}</small>
        </div>
        <div style={emphasisCardStyle}>
          <span style={emphasisLabelStyle}>Last Observed Cycle</span><strong style={emphasisValueStyle}>{lastObserved?.seconds || 'Unavailable'}</strong>
          <small style={emphasisNoteStyle}>{lastObserved ? `Qualified physical sequence · original value: ${lastObserved.milliseconds}` : 'No qualified sequence duration is available in this result.'}</small>
        </div>
      </div>
      <h4>Last Evaluated Forecast</h4>
      {evaluation ? <div className={styles.criteriaGrid}>
        <div><span>Earlier Forecast</span><strong>{evaluatedForecast?.seconds || 'Unavailable'}</strong><small>{evaluatedForecast ? `Original value: ${evaluatedForecast.milliseconds}` : ''}</small></div>
        <div><span>Later Observed Sequence</span><strong>{evaluatedObservation?.seconds || 'Unavailable'}</strong><small>{evaluatedObservation ? `Original value: ${evaluatedObservation.milliseconds} · ${dateTime(evaluation.observedAt)}` : ''}</small></div>
        <div><span>Forecast Absolute Error</span><strong>{errorDuration(evaluation.absoluteErrorMs).seconds}</strong><small>{errorDuration(evaluation.absoluteErrorMs).milliseconds}</small></div>
        <div><span>Persistence Baseline Error</span><strong>{errorDuration(evaluation.persistenceAbsoluteErrorMs).seconds}</strong><small>{errorDuration(evaluation.persistenceAbsoluteErrorMs).milliseconds}</small></div>
      </div> : <div className={styles.empty}>No later cycle observation has evaluated an earlier forecast yet. The current forecast above, when available, is separate.</div>}
      <h4>Forecast Evaluation Metrics</h4>
      <div style={emphasisGridStyle}>
        <div style={emphasisCardStyle}><span style={emphasisLabelStyle}>Evaluated Forecasts</span><strong style={emphasisValueStyle}>{prediction.evaluationMetrics?.evaluatedForecastCount ?? 0}</strong><small style={emphasisNoteStyle}>Forecasts with a later qualified sequence observation.</small></div>
        <div style={emphasisCardStyle}><span style={emphasisLabelStyle}>MAE</span><strong style={emphasisValueStyle}>{mae?.seconds || 'Unavailable'}</strong><small style={emphasisNoteStyle}>{mae?.milliseconds || 'No evaluated forecasts'}</small></div>
        <div style={emphasisCardStyle}><span style={emphasisLabelStyle}>RMSE</span><strong style={emphasisValueStyle}>{rmse?.seconds || 'Unavailable'}</strong><small style={emphasisNoteStyle}>{rmse?.milliseconds || 'No evaluated forecasts'}</small></div>
        <div style={emphasisCardStyle}><span style={emphasisLabelStyle}>Persistence Baseline</span><strong style={{ ...emphasisValueStyle, fontSize: 15 }}>{prediction.evaluationMetrics?.persistenceBaseline || 'Latest previously observed qualified cycle duration'}</strong><small style={emphasisNoteStyle}>MAE {persistenceMae?.seconds || 'Unavailable'} ({persistenceMae?.milliseconds || '—'}) · RMSE {persistenceRmse?.seconds || 'Unavailable'} ({persistenceRmse?.milliseconds || '—'})</small></div>
      </div>
      {prediction.dispersion ? <p className={styles.note}>Rolling historical dispersion: q10 {errorDuration(prediction.dispersion.q10Ms).seconds} ({errorDuration(prediction.dispersion.q10Ms).milliseconds}), median absolute deviation {errorDuration(prediction.dispersion.medianAbsoluteDeviationMs).seconds} ({errorDuration(prediction.dispersion.medianAbsoluteDeviationMs).milliseconds}), q90 {errorDuration(prediction.dispersion.q90Ms).seconds} ({errorDuration(prediction.dispersion.q90Ms).milliseconds}). Descriptive only, not a guaranteed interval.</p> : null}
      {(prediction.limitations || []).map((item, index) => <p className={styles.note} key={`${index}-${item}`}>{item}</p>)}
    </> : <div className={styles.empty}>Physical Prediction is not currently available. No forecast is shown without qualified evidence.</div>}
  </section>;
}

function HumanReviewSection({ scenario, onReviewSaved }) {
  const [form, setForm] = useState({ reviewerId: '', humanDecision: 'ACCEPT_INFORMATIONAL_GUIDANCE', rationale: '', additionalKnowledge: '' });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const reviews = scenario?.reviews || [];
  const latest = reviews.at(-1) || null;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/experiments/cpslai1/human-review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, scenarioId: scenario.scenarioId, recommendationId: scenario.recommendation.recommendationId }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      setMessage(body.idempotent ? 'This identical review was already recorded.' : 'Human review recorded in isolated experimental storage.');
      await onReviewSaved?.();
    } catch (error) {
      setMessage(error.message || 'Human Review could not be recorded.');
    } finally {
      setSubmitting(false);
    }
  };
  return <section aria-label="Human Review" data-testid="cpslai1-human-review" style={{ padding: 13, border: '1px solid #c4b5fd', borderRadius: 10, background: '#faf5ff' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
      <strong style={{ color: '#4c1d95', fontSize: 14 }}>Human Review</strong>
      <span style={{ padding: '4px 8px', borderRadius: 999, background: '#ede9fe', color: '#5b21b6', fontSize: 11, fontWeight: 800 }}>{scenario.executionMode}</span>
    </div>
    <div style={compactGridStyle}>
      {[
        ['Review Status', latest?.reviewStatus || (scenario.recommendation.requiresHumanReview ? 'Required and pending' : 'Voluntary review available')],
        ['Human Decision', latest?.humanDecision?.replaceAll('_', ' ') || 'Not recorded'],
        ['Reviewer', latest?.reviewerId || 'Not recorded'],
        ['Rationale', latest?.rationale || 'Not recorded'],
        ['Additional Knowledge', latest?.additionalKnowledge || 'Not recorded'],
        ['Review Timestamp', latest?.reviewedAt ? dateTime(latest.reviewedAt) : 'Not recorded'],
      ].map(([label, value]) => <div style={referenceCardStyle} key={label}><span style={emphasisLabelStyle}>{label}</span><strong style={{ color: '#0f172a', fontSize: 12, overflowWrap: 'anywhere' }}>{value}</strong></div>)}
    </div>
    <form onSubmit={submit} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <div style={compactGridStyle}>
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 800 }}>Reviewer
          <input required value={form.reviewerId} onChange={(event) => update('reviewerId', event.target.value)} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 9 }} />
        </label>
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 800 }}>Human Decision
          <select value={form.humanDecision} onChange={(event) => update('humanDecision', event.target.value)} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 9 }}>
            <option value="ACCEPT_INFORMATIONAL_GUIDANCE">Accept informational guidance</option>
            <option value="REJECT_INFORMATIONAL_GUIDANCE">Reject informational guidance</option>
            <option value="REQUEST_ADDITIONAL_EVIDENCE">Request additional evidence</option>
          </select>
        </label>
      </div>
      <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 800 }}>Rationale
        <textarea required value={form.rationale} onChange={(event) => update('rationale', event.target.value)} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 9, minHeight: 70 }} />
      </label>
      <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 800 }}>Additional Knowledge
        <textarea value={form.additionalKnowledge} onChange={(event) => update('additionalKnowledge', event.target.value)} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 9, minHeight: 70 }} />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button type="submit" disabled={submitting} style={{ border: 0, borderRadius: 8, padding: '9px 13px', background: '#6d28d9', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>{submitting ? 'Recording...' : 'Record Human Review'}</button>
        <span style={{ color: '#64748b', fontSize: 12 }}>{message}</span>
      </div>
    </form>
    <p className={styles.note}>Human acceptance is an informational contribution only. Action authorization remains NOT AUTHORIZED and execution remains NOT EXECUTED. No review is automatically persisted to HCM.</p>
  </section>;
}

function PhysicalRecommendationPanel({ recommendation, governanceProfile, ppuCycleState, experimentScenario, onReviewSaved }) {
  const governance = evaluatePhysicalRecommendationGovernance({ recommendation, profile: governanceProfile, ppuCycleState });
  const references = recommendation?.evidence?.references || [];
  const stateLabels = {
    NO_ACTION_REQUIRED: 'No Action Required', RECOMMENDATION_GENERATED: 'Recommendation Generated',
    HUMAN_REVIEW_REQUIRED: 'Human Review Required', INACTIVE: 'Inactive — No Production',
    INSUFFICIENT_EVIDENCE: 'Insufficient Evidence', COMMUNICATION_LOST: 'Communication Lost',
  };
  const actionLabels = {
    MAINTAIN_OPERATIONAL_CONDITIONS: 'Maintain Operational Conditions',
    INVESTIGATE_OR_MONITOR_DEVIATION: 'Investigate or Monitor Deviation',
    REQUEST_HUMAN_EVALUATION: 'Request Human Evaluation', MONITOR_NEXT_QUALIFIED_CYCLES: 'Monitor Next Qualified Cycles',
    NONE: 'No Action Required', CONTINUE_ACQUISITION: 'Continue Evidence Acquisition', VERIFY_CONNECTIVITY: 'Verify Communication Connectivity',
  };
  const modelStatusLabels = { READY: 'Ready', LEARNING: 'Learning', PRELIMINARY: 'Preliminary', INSUFFICIENT_EVIDENCE: 'Insufficient evidence' };
  const stateLabel = stateLabels[recommendation?.recommendationState] || 'Unavailable';
  const actionLabel = actionLabels[recommendation?.action] || 'Unavailable';
  const referencesOverview = [
    ['Learning Reference', recommendation?.modelVersion ? `Model available · ${modelStatusLabels[recommendation.modelStatus] || 'status unavailable'}` : 'Not available'],
    ['Reasoning Reference', recommendation?.reasoningId ? 'Linked reasoning evaluation' : 'Not used'],
    ['Prediction Reference', recommendation?.predictionId ? 'Linked prediction evaluation' : 'Not used'],
  ];
  return <section className={styles.panel} data-testid="cpslai1-physical-recommendation">
    <div className={styles.panelHead}><div><span>PHYSICAL RECOMMENDATION V1</span><h3>Informational, evidence-based guidance</h3></div><b className={styles.badge}>{stateLabel}</b></div>
    {recommendation ? <>
      <div style={{ padding: '11px 13px', border: '1px solid #bfdbfe', borderRadius: 10, background: '#eff6ff', color: '#1e3a8a', fontSize: 12, fontWeight: 800 }}>Informational only — this recommendation does not authorize or execute physical actions.</div>
      <div style={emphasisGridStyle}>
        <div style={{ ...emphasisCardStyle, borderColor: recommendation.requiresHumanReview ? '#fca5a5' : '#bfdbfe', background: recommendation.requiresHumanReview ? '#fef2f2' : '#f8fafc' }}>
          <span style={emphasisLabelStyle}>Suggested Action</span><strong style={emphasisValueStyle}>{actionLabel}</strong>
          <small style={emphasisNoteStyle}>Human review: {recommendation.requiresHumanReview ? 'Required before any corrective decision' : 'Not required by this recommendation'}</small>
        </div>
        <div style={emphasisCardStyle}>
          <span style={emphasisLabelStyle}>Recommendation</span><strong style={{ ...emphasisValueStyle, fontSize: 17 }}>{recommendation.description}</strong>
          <small style={emphasisNoteStyle}>Recommendation Status: {stateLabel} · Last Recommendation: {dateTime(recommendation.timestamp)}</small>
        </div>
      </div>
      <div style={{ padding: 13, borderLeft: '3px solid #64748b', background: '#f8fafc', borderRadius: '0 10px 10px 0' }}><span style={emphasisLabelStyle}>Rationale</span><p className={styles.note} style={{ marginTop: 5, color: '#334155' }}>{recommendation.rationale}</p></div>
      <div style={compactGridStyle}>
        {referencesOverview.map(([label, value]) => <div style={referenceCardStyle} key={label}><span style={emphasisLabelStyle}>{label}</span><strong style={{ color: '#0f172a', fontSize: 13, overflowWrap: 'anywhere' }}>{value}</strong></div>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, color: '#475569', fontSize: 12 }}>
        <span style={{ padding: '6px 9px', border: '1px solid #e2e8f0', borderRadius: 999 }}>Qualified Evidence Items: <strong>{recommendation.evidenceCount ?? 0}</strong></span>
        <span style={{ padding: '6px 9px', border: '1px solid #e2e8f0', borderRadius: 999 }}>Associated References: <strong>{references.length}</strong></span>
      </div>
      <section aria-label="Selective Governance" data-testid="cpslai1-selective-governance" style={{ padding: 13, border: '1px solid #cbd5e1', borderRadius: 10, background: '#f8fafc' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 9 }}>
          <strong style={{ color: '#0f172a', fontSize: 14 }}>Selective Governance</strong>
          <span style={{ padding: '4px 8px', borderRadius: 999, background: '#e2e8f0', color: '#334155', fontSize: 11, fontWeight: 800 }}>{governance.governanceStatus.replaceAll('_', ' ')}</span>
        </div>
        <div style={compactGridStyle}>
          {[
            ['Governance Status', governance.governanceStatus.replaceAll('_', ' ')],
            ['Applicable Policy', governance.applicablePolicy],
            ['Governance Decision', governance.governanceDecision],
            ['Human Review Requirement', governance.humanReviewRequirement],
            ['Decision Rationale', governance.decisionRationale],
            ['Recommendation Reference', governance.recommendationReference],
            ['Decision Timestamp', governance.decisionTimestamp ? dateTime(governance.decisionTimestamp) : 'Not available'],
          ].map(([label, value]) => <div style={referenceCardStyle} key={label}><span style={emphasisLabelStyle}>{label}</span><strong style={{ color: '#0f172a', fontSize: 12, overflowWrap: 'anywhere' }}>{value}</strong></div>)}
        </div>
        <p className={styles.note} style={{ margin: '9px 0 0' }}>Governance assessment is read-only. Action authorization: {governance.actionAuthorization.replaceAll('_', ' ')}. Execution: {governance.executionStatus.replaceAll('_', ' ')}. Plug approval is not operational authorization.</p>
      </section>
      {experimentScenario ? <HumanReviewSection scenario={experimentScenario} onReviewSaved={onReviewSaved} /> : null}
      <details style={detailsStyle}>
        <summary>Supporting Evidence and Technical Identifiers</summary>
        <div style={compactGridStyle}>
          <div style={referenceCardStyle}><span style={emphasisLabelStyle}>Recommendation ID</span><code>{recommendation.recommendationId}</code></div>
          <div style={referenceCardStyle}><span style={emphasisLabelStyle}>Learning Model Version</span><code>{recommendation.modelVersion}</code></div>
          <div style={referenceCardStyle}><span style={emphasisLabelStyle}>Reasoning ID</span><code>{recommendation.reasoningId || 'Not used'}</code></div>
          <div style={referenceCardStyle}><span style={emphasisLabelStyle}>Prediction ID</span><code>{recommendation.predictionId || 'Not used'}</code></div>
        </div>
        <h4>Supporting Evidence</h4>
        {references.length ? <ul style={evidenceListStyle}>{references.map((item, index) => <li key={`${item.source}-${item.id}-${index}`}><strong>{String(item.source || 'Evidence').replaceAll('_', ' ')}</strong>{item.timestamp ? <time style={{ display: 'block', color: '#64748b' }}>{dateTime(item.timestamp)}</time> : null}<code style={{ display: 'block', overflowWrap: 'anywhere' }}>{item.id}</code></li>)}</ul> : <p className={styles.note}>No individual evidence references were supplied.</p>}
      </details>
      {(recommendation.limitations || []).length ? <details style={detailsStyle}><summary>Limitations</summary><ul style={evidenceListStyle}>{recommendation.limitations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></details> : null}
    </> : <div className={styles.empty}>Physical Recommendation is not currently available. No action is authorized or executed by this informational panel.</div>}
  </section>;
}

export function HumanReviewExperiment() {
  const [scenarios, setScenarios] = useState([]);
  const [selectedId, setSelectedId] = useState('historical-replay-prc1-e7aa5bf90b1f936c');
  const [status, setStatus] = useState('Loading Human Review experiment...');
  const load = async () => {
    const response = await fetch('/api/experiments/cpslai1/human-review', { cache: 'no-store' });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.error || `HTTP ${response.status}`);
    setScenarios(body.scenarios || []);
    setStatus('');
  };
  useEffect(() => { load().catch((error) => setStatus(error.message)); }, []);
  const selected = scenarios.find((scenario) => scenario.scenarioId === selectedId) || scenarios[0];
  return <div className={styles.modeContent} data-testid="cpslai1-human-review-experiment">
    <section className={styles.panel}>
      <div className={styles.panelHead}><div><span>HUMAN-IN-THE-LOOP V1</span><h3>Experimental informational recommendation review</h3></div>{selected ? <b className={styles.badge}>{selected.executionMode}</b> : null}</div>
      <div className={styles.historyControls}>
        <label>Experimental scenario <select value={selected?.scenarioId || selectedId} onChange={(event) => setSelectedId(event.target.value)}>{scenarios.map((scenario) => <option key={scenario.scenarioId} value={scenario.scenarioId}>{scenario.label}</option>)}</select></label>
      </div>
      <p className={styles.note}>The selected Plug-cycle state and governance profile are isolated experimental configurations. They are not proven reconstructions of the historical CPS state and do not alter the active physical environment.</p>
      {status ? <div className={styles.unavailable}>{status}</div> : null}
    </section>
    {selected ? <PhysicalRecommendationPanel recommendation={selected.recommendation} governanceProfile={selected.governanceProfile} ppuCycleState={selected.ppuCycleState} experimentScenario={selected} onReviewSaved={load} /> : null}
  </div>;
}

async function requestHistoricalPage({ cpsId = 'cpslai1', from, to, recordType, cursor }) {
  const query = new URLSearchParams({ from, to, recordType, order: 'asc', limit: String(HISTORICAL_PAGE_LIMIT) });
  if (cursor) query.set('cursor', cursor);
  if (cpsId !== 'cpslai1') {
    const suffix = {
      telemetry: 'data',
      operational_state: 'status',
      oee: 'oee',
      health: 'health'
    }[recordType];

    if (suffix) query.set('topic', `${cpsId}/${suffix}`);
  }

  const response = await fetch(`/api/${cpsId}/analytics/operational?${query}`, { cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || body?.error || `HTTP ${response.status}`);
  return body;
}

function uniqueHistoricalRecords(records) {
  const seen = new Set();
  return records.filter((record) => {
    const identity = record?.recordId || record?.dedupeKey || `${record?.recordType}|${record?.topic}|${record?.sourceTimestamp}|${record?.payloadHash || ''}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function actualHistoricalInterval(records) {
  const timestamps = records.map((record) => record?.sourceTimestamp || record?.payload?.calculatedAt)
    .map((value) => value ? new Date(value).getTime() : NaN)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  return timestamps.length ? { from: new Date(timestamps[0]), to: new Date(timestamps.at(-1)) } : null;
}

function HistoricalAnalytics({ cpsId = 'cpslai1' } = {}) {
  const now = new Date();
  const [period, setPeriod] = useState('1h');
  const [customFrom, setCustomFrom] = useState(localInputDate(new Date(now.getTime() - 60 * 60 * 1000)));
  const [customTo, setCustomTo] = useState(localInputDate(now));
  const [state, setState] = useState({ status: 'idle', records: [], cursors: {}, requestedRange: null, error: '' });
  const range = useMemo(() => {
    if (period === 'custom') return { from: new Date(customFrom).toISOString(), to: new Date(customTo).toISOString() };
    const duration = PERIODS.find(([key]) => key === period)?.[2] || 60 * 60 * 1000;
    const end = new Date();
    return { from: new Date(end.getTime() - duration).toISOString(), to: end.toISOString() };
  }, [customFrom, customTo, period]);

  const load = async ({ append = false } = {}) => {
    setState((current) => ({ ...current, status: 'loading', error: '' }));
    try {
      const currentCursors = append ? { ...state.cursors } : {};
      const requestedTypes = append
        ? RECORD_TYPES.filter((recordType) => currentCursors[recordType])
        : RECORD_TYPES;
      const cursors = { ...currentCursors };
      const records = [];
      let pageRounds = 0;
      let activeTypes = [...requestedTypes];
      while (activeTypes.length && pageRounds < HISTORICAL_PAGE_BATCH) {
        const pages = await Promise.all(activeTypes.map((recordType) => requestHistoricalPage({
          cpsId,
          ...range,
          recordType,
          cursor: cursors[recordType],
        })));
        activeTypes.forEach((recordType, index) => {
          records.push(...(pages[index]?.data || []));
          cursors[recordType] = pages[index]?.page?.nextCursor || null;
        });
        pageRounds += 1;
        activeTypes = activeTypes.filter((recordType) => cursors[recordType]);
      }
      setState((current) => ({
        status: 'ready',
        records: uniqueHistoricalRecords(append ? [...current.records, ...records] : records),
        cursors,
        requestedRange: range,
        error: '',
      }));
    } catch (error) {
      setState((current) => ({ ...current, status: 'unavailable', error: error?.message || 'Query API unavailable.' }));
    }
  };

  const qualified = useMemo(
    () => cpsId === 'cpslai1'
      ? buildQualifiedHistoricalAnalytics(state.records, { maxSamples: 1000 })
      : buildCanonicalHistoricalAnalytics(state.records, cpsId, state.requestedRange || range),
    [state.records, state.requestedRange, range, cpsId]
  );
  const hasMore = Object.values(state.cursors).some(Boolean);
  const loadedRangeMatches = state.requestedRange?.from === range.from && state.requestedRange?.to === range.to;
  const actualInterval = actualHistoricalInterval(state.records);
  const retrievedByType = state.records.reduce((counts, record) => {
    counts[record.recordType] = (counts[record.recordType] || 0) + 1;
    return counts;
  }, {});
  const inactiveSnapshots = state.records.filter((record) => record.recordType === 'oee' &&
    (record?.payload?.measurementWindow?.oeeClassification?.state === 'INACTIVE' || record?.payload?.operationalOee?.calculationState === 'INACTIVE_HOLD')).length;
  const heldHealthSnapshots = state.records.filter((record) => record.recordType === 'health' &&
    (record?.payload?.healthState === 'INACTIVE_HOLD' || record?.payload?.evaluationState === 'INACTIVE_HOLD')).length;
  return <div className={styles.modeContent}>
    <section className={styles.panel}>
      <div className={styles.panelHead}><div><span>HISTORICAL ANALYTICS</span><h3>Read-only qualified operational history</h3></div></div>
      <div className={styles.historyControls}>
        <select value={period} onChange={(event) => setPeriod(event.target.value)}>{PERIODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        {period === 'custom' ? <><input type="datetime-local" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} /><input type="datetime-local" value={customTo} onChange={(event) => setCustomTo(event.target.value)} /></> : null}
        <button type="button" onClick={() => load()} disabled={state.status === 'loading'}>{state.status === 'loading' ? 'Loading…' : 'Load qualified history'}</button>
      </div>
      {state.status === 'unavailable' ? <div className={styles.unavailable}><strong>Historical Analytics Unavailable</strong><span>{state.error}</span><small>Real-time Analytics remains independent and available.</small></div> : null}
      {state.status === 'ready' ? <>
        <div className={styles.historyStatus}>
          {!loadedRangeMatches && state.records.length ? 'Selected period changed — reload to analyze this range.' : hasMore ? 'Period partially loaded — additional records are available.' : 'All available pages for the selected period are loaded.'}
          {' '}Requested: {state.requestedRange ? `${dateTime(state.requestedRange.from)} – ${dateTime(state.requestedRange.to)}` : '—'}.
          {' '}Analyzed: {actualInterval ? `${dateTime(actualInterval.from)} – ${dateTime(actualInterval.to)}` : 'No records recovered'}.
          {' '}Retrieved: {state.records.length} records (OEE {retrievedByType.oee || 0}, Health {retrievedByType.health || 0}, telemetry {retrievedByType.telemetry || 0}).
          {' '}Qualified: {qualified.acceptedRecords} (OEE {qualified.acceptedCounts.oee || 0}, Health {qualified.acceptedCounts.health || 0}).
          {' '}Unique OEE evaluations: {qualified.state.oeeSamples.length}; unique Health evaluations: {qualified.state.healthSamples.length}; preserved inactive snapshots: OEE {inactiveSnapshots}, Health {heldHealthSnapshots}.
          {' '}Observed cycle durations: OEE {qualified.summary.cycles.count}; qualified Health sequences {qualified.summary.qualifiedSequenceCycles.count}.
        </div>
        {hasMore && loadedRangeMatches ? <button className={styles.loadMore} type="button" onClick={() => load({ append: true })} disabled={state.status === 'loading'}>Load next bounded batch (up to {HISTORICAL_PAGE_BATCH} pages per record type)</button> : null}
      </> : null}
    </section>
    {state.status === 'ready' ? <>
      <IndicatorsChart state={qualified.state} historical />
      <section className={styles.panel}>
        <div className={styles.panelHead}><div><span>HISTORICAL CYCLES</span><h3>Observed complete-cycle durations</h3></div><b className={styles.badge}>OEE {qualified.summary.cycles.count} · Health {qualified.summary.qualifiedSequenceCycles.count} · shared identities {qualified.summary.sharedCycleIdentities}</b></div>
        <h4>OEE counter-observed durations</h4><StatGrid statistics={qualified.summary.cycles} formatter={(value) => fmt(value, 0)} unit=" ms" />
        <p className={styles.note}>Only durations associated with a newly observed completed-cycle counter advance are included; page-first snapshots, window transitions and counter resets establish a baseline. Counter jumps do not create intermediate durations.</p>
        <h4>Qualified physical sequences from Health</h4><StatGrid statistics={qualified.summary.qualifiedSequenceCycles} formatter={(value) => fmt(value, 0)} unit=" ms" />
        <p className={styles.note}>This separate series uses unique QUALIFIED_PRODUCTIVE_SEQUENCE identities (entry, middle and exit timestamps). Repeated Health snapshots for the same sequence are deduplicated. Where an OEE lastProductionTimestamp matches a Health exitAt, the shared physical cycle is identified and the duration series remain separate rather than being summed as independent cycles.</p>
      </section>
    </> : null}
  </div>;
}

function canonicalEvaluationTime(value) {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function CanonicalPhysicalAnalytics({ cps, cpsId }) {
  const [mode, setMode] = useState('realtime');
  const [state, setState] = useState(() =>
    createPhysicalAnalyticsState({ maxSamples: 120 })
  );

  useEffect(() => {
    setState(previous => {
      const next = { ...previous };
      let changed = false;

      const append = (key, item) => {
        if (!item.id || !item.timestamp) return;
        if (next[key].some(existing => existing.id === item.id)) return;

        next[key] = [...next[key], item]
          .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
          .slice(-next.maxSamples);

        changed = true;
      };

      const operational = cps?.physicalMonitoring?.oee?.operationalOee;
      const oee = cps?.oee || {};
      const health = cps?.health || {};

      const oeeAt = canonicalEvaluationTime(
        operational?.validity?.calculatedAt
      );

      if (
        operational?.cpsId === cpsId &&
        operational?.calculationType === 'OPERATIONAL_OEE_PROXY' &&
        operational?.validity?.evidenceCurrent === true &&
        operational?.lastQualifiedSequenceId &&
        oeeAt &&
        [oee.current, oee.availability, oee.performance, oee.quality]
          .every(value => Number.isFinite(value) && value >= 0 && value <= 1)
      ) {
        append('oeeSamples', {
          id: `${operational.lastQualifiedSequenceId}|${oeeAt}`,
          timestamp: oeeAt,
          oee: oee.current,
          availability: oee.availability,
          performance: oee.performance,
          quality: oee.quality
        });
      }

      const healthAt = canonicalEvaluationTime(
        health?.lastValidAt ?? health?.calculatedAt
      );

      if (
        health?.cpsId === cpsId &&
        health?.healthType === 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH' &&
        health?.method === 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1' &&
        health?.validity?.evidenceCurrent === true &&
        Number.isFinite(health.score) &&
        health.score >= 0 &&
        health.score <= 100 &&
        healthAt
      ) {
        const evaluationId = health?.lastValidHealth?.evaluationId ??
          health?.evidence?.lastEvaluationId ?? healthAt;

        append('healthSamples', {
          id: `${evaluationId}|${healthAt}`,
          timestamp: healthAt,
          score: health.score,
          coverage: health?.criteria?.coverage?.ratio ?? null
        });

        for (const criterion of health?.criteria?.evaluated || []) {
          const checks = criterion?.temporalChecks || {};

          if (
            criterion?.id !== 'QUALIFIED_PRODUCTIVE_SEQUENCE' ||
            criterion?.state !== 'CONFORMING' ||
            !criterion.sequenceId ||
            !Number.isFinite(criterion.durationMs) ||
            criterion.durationMs <= 0 ||
            checks.ordered !== true ||
            checks.durationConsistent !== true
          ) continue;

          append('qualifiedSequenceCycles', {
            id: criterion.sequenceId,
            timestamp: canonicalEvaluationTime(criterion.completedAt),
            durationMs: criterion.durationMs
          });
        }
      }

      return changed ? next : previous;
    });
  }, [cps, cpsId]);

  const summary = useMemo(
    () => summarizePhysicalAnalytics(state),
    [state]
  );

  const health = cps?.health || {};
  const monitoring = cps?.physicalMonitoring || {};
  const sensors = cps?.operationalData || {};

  const production = Object.keys(sensors).length
    ? monitoring?.data?.sequenceCounts || {}
    : {};

  const communication = monitoring?.fresh === true
    ? 'Available'
    : 'Unavailable';

  return (
    <section className={styles.root}
      data-testid={`${cpsId}-physical-analytics`}>

      <div className={styles.modeTabs}>
        <button type="button"
          className={mode === 'realtime' ? styles.activeTab : ''}
          onClick={() => setMode('realtime')}>
          Real-time Analytics
        </button>

        <button type="button"
          className={mode === 'historical' ? styles.activeTab : ''}
          onClick={() => setMode('historical')}>
          Historical Analytics
        </button>
      </div>

      {mode === 'historical'
        ? <HistoricalAnalytics key={cpsId} cpsId={cpsId} />
        : <div className={styles.modeContent}>
        <IndicatorsChart state={state} />

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <span>PRODUCTION CYCLE ANALYSIS</span>
              <h3>Observed qualified sequence durations</h3>
            </div>
            <b className={styles.badge}>
              {summary.qualifiedSequenceCycles.count} evaluated
            </b>
          </div>
          <StatGrid
            statistics={summary.qualifiedSequenceCycles}
            formatter={value => fmt(value, 0)}
            unit=" ms"
          />
          <p className={styles.note}>
            Sequence durations use qualified physical Health evidence.
            They are not interchangeable with productive or motor-active time.
            Repeated snapshots do not create new sequence observations.
          </p>
        </section>

        <HealthEvidence health={health} />

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <span>OPERATIONAL ACTIVITY</span>
              <h3>Production and communication observations</h3>
            </div>
          </div>

          <div className={styles.activityGrid}>
            {[
              ['Communication', communication],
              ['Total sequences', fmt(production.total, 0)],
              ['Completed sequences', fmt(production.completed, 0)],
              ['Incomplete sequences', fmt(production.incomplete, 0)],
              ['Indeterminate sequences', fmt(production.indeterminate, 0)]
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <span>FIELD-VALIDATED SENSORS</span>
              <h3>Current physical states</h3>
            </div>
          </div>

          <div className={styles.sensorGrid}>
            {Object.entries(sensors)
              .filter(([name, value]) =>
                name !== 'operationMode' &&
                (typeof value === 'boolean' || typeof value === 'number')
              )
              .map(([name, value]) => (
                <div key={name}>
                  <span>{name}</span>
                  <strong>{String(value)}</strong>
                </div>
              ))}
          </div>
        </section>

        <section className={styles.cognitiveNotice}>
          <strong>Bounded cognitive scope</strong>
          <span>
            Physical monitoring, qualified operational OEE and Health
            are available. Cognitive results require independently
            qualified evidence for this CPS.
          </span>
        </section>
      </div>}
    </section>
  );
}

export default function CpsLai1PhysicalAnalytics({ cps, analytics, cpsId = 'cpslai1' }) {
  if (['cpslai2', 'cpslai3'].includes(cpsId)) {
    return <CanonicalPhysicalAnalytics key={cpsId} cps={cps} cpsId={cpsId} />;
  }

  return <CpsLai1PhysicalAnalyticsView cps={cps} analytics={analytics} />;
}

function CpsLai1PhysicalAnalyticsView({ cps, analytics }) {
  const maxSamples = Number(process.env.NEXT_PUBLIC_CPSLAI1_ANALYTICS_WINDOW_SIZE || 120);
  const stateRef = useRef(createPhysicalAnalyticsState({ maxSamples }));
  const counterResetObservationRef = useRef(null);
  const [physicalState, setPhysicalState] = useState(stateRef.current);
  const [mode, setMode] = useState('realtime');
  const [counterResetCount, setCounterResetCount] = useState(0);
  const production = useMemo(() => selectCpsLai1ProductionMetrics(cps), [cps]);

  useEffect(() => {
    const result = ingestPhysicalRealtimeSnapshot(stateRef.current, { cps, analytics });
    stateRef.current = result.state;
    if (result.changed) setPhysicalState(result.state);
  }, [analytics, cps]);

  useEffect(() => {
    const currentCount = production?.totalCount;
    if (currentCount === null || currentCount === undefined || currentCount === '') return;
    if (counterResetObservationRef.current === null) {
      let stored = null;
      try {
        stored = JSON.parse(window.localStorage.getItem(COUNTER_RESET_STORAGE_KEY) || 'null');
      } catch {
        stored = null;
      }
      counterResetObservationRef.current = stored && typeof stored === 'object'
        ? stored
        : { previousCount: null, resetCount: 0 };
    }
    const next = observeCpsLai1CounterReset(counterResetObservationRef.current, currentCount);
    counterResetObservationRef.current = next;
    setCounterResetCount(next.resetCount);
    try {
      window.localStorage.setItem(COUNTER_RESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The visible metric still works for this mounted Analytics session.
    }
  }, [production?.totalCount]);

  const summary = useMemo(() => summarizePhysicalAnalytics(physicalState), [physicalState]);
  const health = cps?.health || {};
  const sensors = cps?.operationalData || {};

  return <section className={styles.root} data-testid="cpslai1-physical-analytics">
    <div className={styles.modeTabs} role="tablist" aria-label="CPS-LAI-01 Analytics mode">
      <button type="button" className={mode === 'realtime' ? styles.activeTab : ''} onClick={() => setMode('realtime')}>Real-time Analytics</button>
      <button type="button" className={mode === 'historical' ? styles.activeTab : ''} onClick={() => setMode('historical')}>Historical Analytics</button>
      <button type="button" className={mode === 'human-review' ? styles.activeTab : ''} onClick={() => setMode('human-review')}>Human Review Experiment</button>
    </div>
    {mode === 'historical' ? <HistoricalAnalytics /> : mode === 'human-review' ? <HumanReviewExperiment /> : <div className={styles.modeContent}>
      <IndicatorsChart state={physicalState} />
      <section className={styles.panel}><div className={styles.panelHead}><div><span>PRODUCTION CYCLE ANALYSIS</span><h3>Observed complete-cycle durations</h3></div><b className={styles.badge}>{summary.cycles.count} evaluated</b></div><StatGrid statistics={summary.cycles} formatter={(value) => fmt(value, 0)} unit=" ms" /><p className={styles.note}>No provisional OEE reference is used as a failure threshold. Counter jumps are retained as count deltas without inventing individual cycle durations.</p></section>
      <HealthEvidence health={health} />
      <ActivityPanel cps={cps} production={production} counterResetCount={counterResetCount} />
      <PhysicalLearningPanel learning={analytics?.physicalLearning} />
      <PhysicalReasoningPanel reasoning={analytics?.physicalReasoning} />
      <PhysicalPredictionPanel prediction={analytics?.physicalPrediction} />
      <PhysicalRecommendationPanel
        recommendation={analytics?.physicalRecommendation}
        governanceProfile={cps?.governanceProfile}
        ppuCycleState={cps?.ppuCycleStatus || cps?.lifecycle?.plugCycleStatus || cps?.governanceProfile?.plugCycleStatus}
      />
      <section className={styles.panel}><div className={styles.panelHead}><div><span>FIELD-VALIDATED SENSORS</span><h3>Current physical states</h3></div></div><div className={styles.sensorGrid}>{['PieceAtEntry','PieceAtMiddle','PieceAtExit','SlideRetracted','SlideExtended'].map((name) => <div key={name}><span>{name}</span><strong>{typeof sensors[name] === 'boolean' ? String(sensors[name]) : 'Unavailable'}</strong></div>)}</div></section>
      <ScientificLimitations />
      <section className={styles.cognitiveNotice}><strong>Bounded cognitive scope</strong><span>Physical Learning, Physical Reasoning, cycle-duration Physical Prediction v1 and informational Physical Recommendation v1 are available. Mechanical-failure prediction, anomaly scoring, drift diagnosis and adaptive control remain disabled.</span></section>
    </div>}
  </section>;
}
