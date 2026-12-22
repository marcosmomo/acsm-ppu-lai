'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Brain,
  CheckCircle2,
  Gauge,
  HeartPulse,
  Lightbulb,
  Route,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import AdaptiveTimeline from './AdaptiveTimeline';
import HistoryRecordsButton from './HistoryRecordsButton';
import HCMOperationalControls from './HCMOperationalControls';
import DecisionSupportRecommendationsPanel from './DecisionSupportRecommendationsPanel';
import CpsLai1PhysicalAnalytics from './CpsLai1PhysicalAnalytics';
import CognitiveArchitectureReadiness from './CognitiveArchitectureReadiness';
import styles from './CPSDashboard.module.css';
import { sanitizeTextEncoding } from '../lib/text/sanitizeTextEncoding';
import {
  deriveCpsLai1PhysicalProductionActivity,
  formatPhysicalTimestamp,
} from '../lib/analytics/cpsLai1PhysicalPresentation.mjs';
import { buildCognitiveTrace, findCpsEpisode } from '../lib/hcm/cognitiveTrace.mjs';
import {
  selectLearningEvidence,
  selectRecommendationPresentation,
  formatStructuredEvidence,
} from '../lib/analytics/cognitivePresentation.mjs';

const DASH = '\u2014';
const cx = (...classes) => classes.filter(Boolean).join(' ');
const LIFECYCLE_PHASES = new Set(['plug', 'play', 'unplug']);

const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const hasValue = (value) => value !== undefined && value !== null && value !== '';
const hasObject = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;

const text = (value, fallback = DASH) => {
  if (!hasValue(value)) return fallback;
  return sanitizeTextEncoding(value, { fallback });
};

const labelize = (value) =>
  String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (char) => char.toUpperCase());

const formatPct = (value) => {
  const numeric = toNumber(value);
  if (numeric === null) return DASH;
  return `${(numeric * 100).toFixed(1)}%`;
};

const formatDeltaPct = (value) => {
  const numeric = toNumber(value);
  if (numeric === null) return DASH;
  const percent = Math.abs(numeric) <= 1 ? numeric * 100 : numeric;
  const sign = percent > 0 ? '+' : '';
  return `${sign}${percent.toFixed(1)}%`;
};

const formatNumber = (value, digits = 2) => {
  const numeric = toNumber(value);
  if (numeric === null) return DASH;
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(digits);
};

const formatMs = (value) => {
  const formatted = formatNumber(value, 0);
  return formatted === DASH ? DASH : `${formatted} ms`;
};

const formatDate = (value) => {
  if (!hasValue(value)) return DASH;
  const numeric = Number(value);
  const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value);
  if (Number.isNaN(date.getTime())) return DASH;
  return date.toLocaleString('pt-BR');
};

const compactValue = (value) => {
  if (!hasValue(value)) return DASH;
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return text(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const compactTextValue = (value) => {
  if (!hasValue(value)) return DASH;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return compactValue(value);
  }

  if (Array.isArray(value)) {
    const items = value.map(compactTextValue).filter((item) => item && item !== DASH);
    return items.length ? items.slice(0, 2).join(' | ') : DASH;
  }

  if (typeof value === 'object') {
    const preferredKeys = [
      'summary',
      'message',
      'title',
      'label',
      'state',
      'learningState',
      'learningPattern',
      'pattern',
      'dominantLoss',
      'probableCause',
      'recommendation',
      'action',
      'decision',
      'feedback',
      'effectiveness',
      'result',
      'status',
      'strategy',
      'trigger',
    ];
    const direct = preferredKeys.map((key) => value?.[key]).find(hasValue);
    if (hasValue(direct)) return compactTextValue(direct);

    const primitiveEntries = Object.entries(value)
      .filter(([, entryValue]) => hasValue(entryValue) && typeof entryValue !== 'object')
      .slice(0, 2)
      .map(([key, entryValue]) => `${labelize(key)}: ${compactValue(entryValue)}`);
    return primitiveEntries.length ? primitiveEntries.join(' | ') : DASH;
  }

  return DASH;
};

const getOeeValue = (analytics = {}, cps = {}) =>
  toNumber(analytics?.oee?.oee) ??
  toNumber(analytics?.oee?.value) ??
  toNumber(analytics?.oee?.current) ??
  toNumber(cps?.oee?.value) ??
  toNumber(cps?.oee?.current) ??
  toNumber(analytics?.statistics?.oee_mean);

const lastNumericFromSeries = (value) => {
  if (!Array.isArray(value)) return toNumber(value);

  for (let index = value.length - 1; index >= 0; index -= 1) {
    const item = value[index];
    const numeric =
      toNumber(item?.predictedOEE) ??
      toNumber(item?.predictedOee) ??
      toNumber(item?.forecastOEE) ??
      toNumber(item?.expectedOEE) ??
      toNumber(item?.oee) ??
      toNumber(item?.value) ??
      toNumber(item);
    if (numeric !== null) return numeric;
  }

  return null;
};

const firstNumericValue = (...values) => {
  for (const value of values) {
    const numeric = lastNumericFromSeries(value);
    if (numeric !== null) return numeric;
  }
  return null;
};

const metricRows = (source, candidates) =>
  candidates
    .map(({ label, paths, formatter = compactValue }) => {
      const value = firstPathValue(source, paths);
      return hasValue(value) ? { label, value: formatter(value) } : null;
    })
    .filter(Boolean);

const firstPathValue = (source, paths) => {
  for (const path of paths) {
    const value = String(path)
      .split('.')
      .reduce((current, key) => (current && current[key] !== undefined ? current[key] : undefined), source);
    if (hasValue(value)) return value;
  }
  return undefined;
};

const isLifecyclePhaseValue = (value) =>
  LIFECYCLE_PHASES.has(String(value || '').trim().toLowerCase());

const firstNonLifecycleValue = (values) =>
  values.find((value) => hasValue(value) && !isLifecyclePhaseValue(value));

const getOperationalStateFromContext = (cps, getCanonicalOperationalState) => {
  const contextualState = firstNonLifecycleValue([
    cps?.operationalState,
    cps?.globalState?.state,
    cps?.globalState?.status,
  ]);
  if (contextualState) return contextualState;

  const canonicalState = getCanonicalOperationalState?.(cps);
  return firstNonLifecycleValue([canonicalState]) || DASH;
};

const operationFieldConfig = {
  cpslai1: [
    { label: 'Piece At Entry', keys: ['PieceAtEntry'] },
    { label: 'Piece At Middle', keys: ['PieceAtMiddle'] },
    { label: 'Piece At Exit', keys: ['PieceAtExit'] },
    { label: 'Slide Retracted', keys: ['SlideRetracted'] },
    { label: 'Slide Extended', keys: ['SlideExtended'] },
    { label: 'Alarm Signal — Unvalidated Semantics', keys: ['AlarmSignal'] },
    { label: 'Total Count', keys: ['cumulativeTotalCountSinceReset', 'totalCount'], formatter: (value) => formatNumber(value, 0) },
    { label: 'Completed Cycles', keys: ['completedCycles'], formatter: (value) => formatNumber(value, 0) },
    { label: 'Incomplete Cycles', keys: ['incompleteCycles'], formatter: (value) => formatNumber(value, 0) },
    { label: 'Last Cycle Time', keys: ['lastCycleTimeMs'], formatter: formatMs },
    { label: 'Average Cycle Time', keys: ['averageCycleTimeMs'], formatter: formatMs },
    { label: 'First Production Timestamp', keys: ['firstProductionTimestamp'], formatter: formatPhysicalTimestamp },
    { label: 'Last Production Timestamp', keys: ['lastProductionTimestamp'], formatter: formatPhysicalTimestamp },
    { label: 'Last Update', keys: ['lastUpdate'], formatter: formatPhysicalTimestamp },
  ],
  cps1: [
    { label: 'Tip Temperature', keys: ['tipTemperature', 'tempPontaSolda', 'currentTemperature'] },
    { label: 'Arc Current', keys: ['arcCurrent', 'correnteArco', 'currentRPM'] },
    { label: 'Gas Pressure', keys: ['gasPressure', 'pressaoGas', 'currentTorque'] },
    { label: 'Piece Counter', keys: ['pieceCounter'] },
    { label: 'Cycle Time', keys: ['cycleTimeMs'], formatter: formatMs },
  ],
  cps5: [
    { label: 'Temperature', keys: ['currentTemperature', 'temperature'] },
    { label: 'RPM', keys: ['currentRPM', 'rpm'] },
    { label: 'Torque', keys: ['currentTorque', 'torque'] },
    { label: 'Piece Counter', keys: ['pieceCounter'] },
    { label: 'Cycle Time', keys: ['cycleTimeMs'], formatter: formatMs },
  ],
  cps7: [
    { label: 'Temperature', keys: ['currentTemperature', 'temperature'] },
    { label: 'RPM', keys: ['currentRPM', 'rpm'] },
    { label: 'Torque', keys: ['currentTorque', 'torque'] },
    { label: 'Piece Counter', keys: ['pieceCounter'] },
    { label: 'Cycle Time', keys: ['cycleTimeMs'], formatter: formatMs },
  ],
};

const getOperationalRows = (cpsId, cps = {}, analytics = {}) => {
  const normalizedCpsId = String(cpsId || '').toLowerCase();
  const data = {
    ...(analytics?.telemetry || {}),
    ...(analytics?.features || {}),
    ...(cps?.oee?.operationalEnvelope?.production || {}),
    ...(cps?.production || {}),
  };
  Object.entries(cps?.operationalData || {}).forEach(([key, value]) => {
    if (hasValue(value)) data[key] = value;
  });
  const configured = operationFieldConfig[normalizedCpsId] || [];
  const usedKeys = new Set();
  const rows = normalizedCpsId === 'cpslai1'
    ? [{
        label: 'Physical Production Activity',
        value: deriveCpsLai1PhysicalProductionActivity({ oee: cps?.oee, health: cps?.health }),
      }]
    : [];
  const configuredRows = configured
    .map(({ label, keys, formatter = compactValue }) => {
      const key = keys.find((candidate) => hasValue(data?.[candidate]));
      if (!key) return null;
      usedKeys.add(key);
      return { label, value: formatter(data[key]) };
    })
    .filter(Boolean);
  rows.push(...configuredRows);

  const usedLabels = new Set(rows.map((row) => row.label));
  Object.entries(data).forEach(([key, value]) => {
    if (!hasValue(value) || typeof value === 'object' || usedKeys.has(key)) return;
    if (normalizedCpsId === 'cpslai1' && key === 'physicalOperationalState') return;
    const label = labelize(key);
    if (usedLabels.has(label) || key === 'operationMode') return;
    const displayValue = key === 'evidenceStatus'
      ? `${labelize(value)} (${String(value)})`
      : compactValue(value);
    rows.push({ label, value: displayValue });
  });

  return rows;
};

const evidenceFieldConfig = [
  {
    label: 'Cycle Δ',
    paths: [
      'cycleDeltaPct',
      'CycleDeltaPct',
      'cycleDelta',
      'deltas.cycleDeltaPct',
      'quickSignals.cycleDeltaPct',
    ],
  },
  {
    label: 'Temperature Δ',
    paths: [
      'temperatureDeltaPct',
      'TemperatureDeltaPct',
      'tempDeltaPct',
      'deltas.temperatureDeltaPct',
      'quickSignals.temperatureDeltaPct',
    ],
  },
  {
    label: 'RPM Δ',
    paths: [
      'rpmDeltaPct',
      'RPMDeltaPct',
      'deltas.rpmDeltaPct',
      'quickSignals.rpmDeltaPct',
    ],
  },
  {
    label: 'Torque Δ',
    paths: [
      'torqueDeltaPct',
      'TorqueDeltaPct',
      'deltas.torqueDeltaPct',
      'quickSignals.torqueDeltaPct',
    ],
  },
  {
    label: 'OEE Δ',
    paths: [
      'oeeDeltaPct',
      'OEEDeltaPct',
      'oeeDelta',
      'deltas.oeeDeltaPct',
      'quickSignals.oeeDeltaPct',
    ],
  },
];

const getEvidenceRows = (analytics = {}, learning = {}) => {
  const source = {
    ...(hasObject(analytics?.timeSeriesFeatures?.quickSignals)
      ? { quickSignals: analytics.timeSeriesFeatures.quickSignals }
      : {}),
    ...(hasObject(analytics?.evidence) ? analytics.evidence : {}),
    ...(hasObject(learning?.evidence) ? learning.evidence : {}),
    ...(hasObject(learning?.basis) ? learning.basis : {}),
  };

  return evidenceFieldConfig
    .map(({ label, paths }) => {
      const value = firstPathValue(source, paths);
      return hasValue(value) ? { label, value: formatDeltaPct(value) } : null;
    })
    .filter(Boolean);
};

function Section({ icon, title, children, className = '' }) {
  return (
    <section className={cx(styles.section, className)}>
      <div className={styles.sectionTitle}>
        {icon}
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Field({ label, value, wide = false }) {
  return (
    <div className={cx(styles.field, wide && styles.fieldWide)}>
      <span className={styles.fieldLabel}>{label}</span>
      <strong className={styles.fieldValue}>{hasValue(value) ? value : DASH}</strong>
    </div>
  );
}

function TextBlock({ label, value }) {
  if (!hasValue(value)) return null;
  return (
    <div className={styles.textBlock}>
      <span className={styles.fieldLabel}>{label}</span>
      <p>{compactTextValue(value)}</p>
    </div>
  );
}

function EvidenceGrid({ rows }) {
  if (!rows.length) return null;
  return (
    <div className={styles.evidenceGrid}>
      {rows.map((row) => (
        <Field key={row.label} label={row.label} value={row.value} />
      ))}
    </div>
  );
}

const formatDisplayCpsId = (value) => {
  const normalized = String(value || '').trim().toLowerCase();
  const match = normalized.match(/^cps0*(\d+)$/);
  return match ? `CPS-${match[1].padStart(3, '0')}` : text(value);
};

function CPSHeader({ cps, cpsId, analytics, canonicalOperationalState }) {
  const normalizedCpsId = String(cps?.id || cps?.cpsId || cpsId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const assetName = normalizedCpsId === 'cpslai1'
    ? 'CPS-LAI-01 - Distribution/Conveyor Station'
    : cps?.nome || analytics?.cpsName || cpsId;
  const displayCpsId = formatDisplayCpsId(cps?.cpsId || cps?.lifecycle?.cpsId || cpsId);
  const topic = cps?.topic || cps?.baseTopic || analytics?.baseTopic || cpsId;
  const lastUpdate =
    analytics?.lastUpdate ||
    analytics?.oee?.ts ||
    cps?.oee?.lastUpdate ||
    cps?.globalState?.lastUpdate ||
    cps?.health?.lastUpdate;
  const health = cps?.health?.label || cps?.globalState?.healthLabel || analytics?.sourceStatus;

  return (
    <section className={styles.header}>
      <div className={styles.headerMain}>
        <span className={styles.eyebrow}>Individual CPS Dashboard</span>
        <h1>{text(assetName)}</h1>
        <p>{text(displayCpsId)} | {text(topic)}</p>
      </div>
      <div className={styles.headerGrid}>
        <Field label="CPS ID" value={displayCpsId} />
        <Field label="MQTT Topic" value={topic} />
        <Field label="Lifecycle Phase" value={cps?.lifecyclePhase || cps?.lifecycle?.phase || cps?.lifecycle?.currentPhase} />
        <Field label="Operational State" value={canonicalOperationalState} />
        <Field label="Health" value={health || cps?.status || analytics?.sourceStatus} />
        <Field label="Last Update" value={formatDate(lastUpdate)} />
      </div>
    </section>
  );
}

function CPSKpiGrid({ cps, analytics }) {
  const oee = analytics?.oee || cps?.oee || {};
  const kpis = [
    { label: 'OEE', value: getOeeValue(analytics, cps), icon: <TrendingUp size={18} /> },
    { label: 'Availability', value: oee?.availability ?? cps?.oee?.availability, icon: <ShieldCheck size={18} /> },
    { label: 'Performance', value: oee?.performance ?? cps?.oee?.performance, icon: <Gauge size={18} /> },
    { label: 'Quality', value: oee?.quality ?? cps?.oee?.quality, icon: <CheckCircle2 size={18} /> },
  ];

  return (
    <div className={styles.kpis}>
      {kpis.map((kpi) => (
        <div key={kpi.label} className={styles.kpi}>
          <div>
            <span className={styles.kpiLabel}>{kpi.label}</span>
            <strong className={styles.kpiValue}>{formatPct(kpi.value)}</strong>
          </div>
          <i>{kpi.icon}</i>
        </div>
      ))}
    </div>
  );
}

function CPSOperationalPanel({ cpsId, cps, analytics }) {
  const rows = getOperationalRows(cpsId, cps, analytics);
  return (
    <Section icon={<Activity size={18} />} title="Operational Condition">
      {rows.length ? (
        <div className={styles.fields}>
          {rows.map((row) => (
            <Field key={row.label} label={row.label} value={row.value} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>No operational data available yet.</div>
      )}
    </Section>
  );
}

function CPSHealthPanel({ cps, analytics }) {
  const rows = metricRows({ cps, analytics }, [
    { label: 'Health Score', paths: ['cps.health.score', 'cps.globalState.healthScore'] },
    { label: 'Health Status', paths: ['cps.health.label', 'cps.globalState.healthLabel'] },
    { label: 'Condition', paths: ['cps.health.condition', 'analytics.health.condition'] },
    { label: 'Risk', paths: ['cps.health.risk', 'analytics.risk', 'analytics.riskLevel', 'analytics.learning.riskLevel'] },
    { label: 'Last Health Update', paths: ['cps.health.lastUpdate'], formatter: formatDate },
  ]);

  if (!rows.length) return null;

  return (
    <Section icon={<HeartPulse size={18} />} title="Health">
      <div className={styles.fields}>
        {rows.map((row) => (
          <Field key={row.label} label={row.label} value={row.value} />
        ))}
      </div>
    </Section>
  );
}

function CPSLearningPanel({ cpsId, analytics, adaptiveIntelligence }) {
  const learning = analytics?.learning || {};
  const rows = metricRows({ analytics, learning }, [
    { label: 'Learning State', paths: ['learning.learningState', 'learning.state', 'learning.type', 'analytics.learningState'] },
    { label: 'Pattern', paths: ['learning.dominantPattern', 'learning.pattern', 'learning.patterns', 'learning.learningPattern', 'learning.learned', 'analytics.learningPattern'] },
    { label: 'Drift', paths: ['learning.drift', 'learning.driftScore', 'analytics.driftScore'] },
    { label: 'Anomaly', paths: ['learning.anomaly', 'learning.anomalyScore', 'analytics.anomalyScore'] },
    { label: 'Trend', paths: ['learning.metrics.oee.trend', 'learning.trend', 'analytics.trend'] },
  ]);
  const learningEvidence = selectLearningEvidence(analytics);
  const evidenceRows = getEvidenceRows(analytics, learning);

  return (
    <Section icon={<Brain size={18} />} title="Learning">
      <div className={styles.toolbar}><HistoryRecordsButton cpsId={cpsId} level="level1" /></div>
      {rows.length ? (
        <div className={styles.fields}>
          {rows.map((row) => (
            <Field key={row.label} label={row.label} value={row.value} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>No learning data available yet.</div>
      )}
      {evidenceRows.length ? <EvidenceGrid rows={evidenceRows} /> : (
        <TextBlock
          label={learningEvidence ? `Evidence (${learningEvidence.origin})` : 'Evidence'}
          value={formatStructuredEvidence(learningEvidence?.value)}
        />
      )}
      <div className={styles.timelineBox}>
        <AdaptiveTimeline
          title="Adaptive Timeline"
          items={adaptiveIntelligence?.adaptiveTimelineCps || []}
          emptyText="No CPS adaptive history yet."
        />
      </div>
    </Section>
  );
}

function CPSReasoningPanel({ analytics }) {
  const reasoning = analytics?.reasoning || {};
  const losses = reasoning?.losses || {};
  const rows = metricRows({ reasoning, losses }, [
    { label: 'Dominant Loss', paths: ['reasoning.dominantLoss'] },
    { label: 'Availability Loss', paths: ['losses.availability', 'reasoning.availabilityLoss'], formatter: formatPct },
    { label: 'Performance Loss', paths: ['losses.performance', 'reasoning.performanceLoss'], formatter: formatPct },
    { label: 'Quality Loss', paths: ['losses.quality', 'reasoning.qualityLoss'], formatter: formatPct },
  ]);

  return (
    <Section icon={<Route size={18} />} title="Reasoning">
      {rows.length ? (
        <div className={styles.fields}>
          {rows.map((row) => (
            <Field key={row.label} label={row.label} value={row.value} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>No reasoning metrics available yet.</div>
      )}
      <TextBlock label="Explanation" value={reasoning?.explanation} />
      <TextBlock label="Observations" value={reasoning?.observations} />
      <TextBlock label="Inferences" value={reasoning?.inferences} />
      <TextBlock label="Hypotheses" value={reasoning?.hypotheses} />
      <TextBlock label="Probable Cause" value={reasoning?.probableCause} />
      <TextBlock label="Evidence References" value={reasoning?.evidence || reasoning?.supportingEvidence || analytics?.evidence} />
    </Section>
  );
}

function CPSPredictionPanel({ analytics }) {
  const prediction = analytics?.prediction || {};
  const predictedOEE = firstNumericValue(
    prediction?.predictedOEE,
    prediction?.predictedOee,
    analytics?.predictedOEE,
    analytics?.predictedOee,
    prediction?.forecastOEE,
    analytics?.forecastOEE,
    prediction?.expected?.oee,
    prediction?.forecast,
    analytics?.forecast
  );
  const rows = [
    { label: 'Prediction State', value: text(prediction?.state) },
    { label: 'Predicted OEE', value: formatPct(predictedOEE) },
    { label: 'Horizon', value: text(prediction?.horizon) },
    { label: 'Trend', value: text(prediction?.trend || analytics?.learning?.metrics?.oee?.trend || analytics?.trend) },
    {
      label: 'Confidence',
      value: hasValue(prediction?.confidence)
        ? formatNumber(prediction.confidence)
        : formatNumber(analytics?.learning?.confidence),
    },
    { label: 'Historical Evidence', value: compactTextValue(prediction?.historicalWindow || analytics?.evidenceWindow), wide: true },
  ];

  return (
    <Section icon={<BarChart3 size={18} />} title="Prediction" className={styles.compactSection}>
      <div className={styles.fields}>
        {rows.map((row) => (
          <Field key={row.label} label={row.label} value={row.value} />
        ))}
      </div>
    </Section>
  );
}

function CPSRecommendationPanel({ analytics }) {
  const recommendation = selectRecommendationPresentation(analytics);
  const rows = [
    { label: 'Recommendation', value: text(recommendation.text), wide: true },
    { label: 'Recommended Action', value: hasValue(recommendation.action) ? compactTextValue(recommendation.action) : 'Not provided' },
    { label: 'Rationale', value: hasValue(recommendation.rationale) ? compactTextValue(recommendation.rationale) : 'Not provided', wide: true },
    { label: 'Requires Governance', value: hasValue(recommendation.requiresGovernance) ? String(recommendation.requiresGovernance) : DASH },
    { label: 'Execution', value: text(recommendation.execution) },
    { label: 'Evidence References', value: compactTextValue(recommendation.evidence), wide: true },
  ];

  return (
    <Section icon={<Lightbulb size={18} />} title="Recommendation" className={styles.compactSection}>
      <div className={styles.fields}>
        {rows.map((row) => (
          <Field key={row.label} label={row.label} value={row.value} wide={row.wide} />
        ))}
      </div>
    </Section>
  );
}

function CPSCognitiveTrace({ cpsId, className = '' }) {
  const [state, setState] = useState({ loading: true, error: '', episode: null, knowledgeItems: [] });
  const [selectedEpisodeId, setSelectedEpisodeId] = useState('');
  const [deferredReady, setDeferredReady] = useState(false);
  const activeRequestRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDeferredReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const loadTrace = useCallback(async () => {
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;
    setState((prev) => ({
      ...prev,
      loading: prev.knowledgeItems.length === 0 && !prev.episode,
      error: '',
    }));
    try {
      const query = new URLSearchParams({ cpsId, source: 'level1', limit: '1' });
      const [episodeResponse, knowledgeResponse] = await Promise.all([
        fetch('/api/hcm/episodes', { cache: 'no-store', signal: controller.signal }),
        fetch(`/api/hcm/knowledge?${query.toString()}`, { cache: 'no-store', signal: controller.signal }),
      ]);
      const [episodeJson, knowledgeJson] = await Promise.all([
        episodeResponse.json().catch(() => null),
        knowledgeResponse.json().catch(() => null),
      ]);
      if (!episodeResponse.ok) throw new Error(episodeJson?.error || 'Failed to load HCM episodes.');
      if (!knowledgeResponse.ok) throw new Error(knowledgeJson?.error || 'Failed to load Level 1 knowledge.');
      const knowledgeItems = Array.isArray(knowledgeJson?.knowledgeItems) ? knowledgeJson.knowledgeItems : [];
      const episodeSummary = selectedEpisodeId
        ? episodeJson?.episodes?.find((item) => item.episodeId === selectedEpisodeId) || null
        : findCpsEpisode(episodeJson?.episodes, cpsId);
      if (!episodeSummary?.episodeId) {
        setState({ loading: false, error: '', episode: episodeSummary, knowledgeItems });
        return;
      }

      const detailResponse = await fetch(`/api/hcm/episode/${episodeSummary.episodeId}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const detailJson = await detailResponse.json().catch(() => null);
      const episode = detailResponse.ok ? detailJson?.episode || episodeSummary : episodeSummary;
      setState({ loading: false, error: '', episode, knowledgeItems });
    } catch (error) {
      if (error?.name === 'AbortError') return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: error?.message || 'Failed to load HCM trace.',
      }));
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null;
    }
  }, [cpsId, selectedEpisodeId]);

  useEffect(() => {
    if (!deferredReady) return undefined;
    loadTrace();
    const refresh = (event) => {
      if (event?.detail?.cpsId && String(event.detail.cpsId).toLowerCase() !== String(cpsId).toLowerCase()) return;
      loadTrace();
    };
    window.addEventListener('hcm:knowledge-persisted', refresh);
    window.addEventListener('hcm:trace-updated', refresh);
    const refreshTimer = window.setInterval(refresh, 15000);
    return () => {
      activeRequestRef.current?.abort();
      window.removeEventListener('hcm:knowledge-persisted', refresh);
      window.removeEventListener('hcm:trace-updated', refresh);
      window.clearInterval(refreshTimer);
    };
  }, [cpsId, deferredReady, loadTrace]);

  const notifyTraceUpdated = useCallback(() => {
    window.dispatchEvent(new CustomEvent('hcm:trace-updated', { detail: { cpsId, episodeId: selectedEpisodeId } }));
  }, [cpsId, selectedEpisodeId]);

  const steps = buildCognitiveTrace(state);

  return (
    <Section icon={<Brain size={18} />} title="HCM / Cognitive Trace" className={className}>
      {state.error ? <div className={styles.empty}>HCM trace unavailable: {state.error}</div> : null}
      {state.loading ? <div className={styles.empty}>Loading HCM trace...</div> : null}
      <div className={styles.trace}>
        {steps.map(({ label, value, origin }, index) => (
          <React.Fragment key={label}>
            <div className={cx(styles.traceStep, index < steps.length - 1 && styles.traceStepLinked)}>
              <span className={styles.fieldLabel}>{label}</span>
              <strong className={styles.fieldValue}>{hasValue(value) ? compactTextValue(value) : 'Not available'}</strong>
              {origin ? <small className={styles.traceOrigin}>{origin}</small> : null}
            </div>
          </React.Fragment>
        ))}
      </div>
      {deferredReady && String(cpsId || '').toLowerCase() === 'cpslai1' ? (
        <HCMOperationalControls
          cpsId={cpsId}
          onEpisodeSelected={setSelectedEpisodeId}
          onTraceUpdated={notifyTraceUpdated}
        />
      ) : null}
    </Section>
  );
}

export default function CPSDashboard({
  cpsId,
  cps,
  analytics = {},
  adaptiveIntelligence,
  getCanonicalOperationalState,
}) {
  const isPhysicalLai = ['cpslai1', 'cpslai2', 'cpslai3'].includes(String(cpsId || '').toLowerCase());
  const canonicalOperationalState = getOperationalStateFromContext(cps, getCanonicalOperationalState);
  const hasCognitiveAnalytics = hasObject(analytics);
  const cognitiveContextCurrent = hasCognitiveAnalytics &&
    analytics?.stale !== true &&
    analytics?.isStale !== true &&
    !['stale', 'offline', 'unavailable'].includes(String(analytics?.sourceStatus || '').toLowerCase());

  return (
    <div className={styles.dashboard}>
      <CPSHeader
        cps={cps}
        cpsId={cpsId}
        analytics={analytics}
        canonicalOperationalState={canonicalOperationalState}
      />
      <CPSKpiGrid cps={cps} analytics={analytics} />
      {isPhysicalLai ? <CpsLai1PhysicalAnalytics key={cpsId} cpsId={cpsId} cps={cps} analytics={analytics} /> : null}
      {!isPhysicalLai ? <CognitiveArchitectureReadiness cpsId={cpsId} /> : null}
      <div className={styles.grid}>
        <CPSOperationalPanel cpsId={cpsId} cps={cps} analytics={analytics} />
        <CPSHealthPanel cps={cps} analytics={analytics} />
        {!isPhysicalLai && hasCognitiveAnalytics ? (
          <>
            <CPSLearningPanel cpsId={cpsId} analytics={analytics} adaptiveIntelligence={adaptiveIntelligence} />
            <CPSReasoningPanel analytics={analytics} />
            <CPSPredictionPanel analytics={analytics} />
            {String(cpsId || '').toLowerCase() !== 'cpslai1' ? <CPSRecommendationPanel analytics={analytics} /> : null}
          </>
        ) : !isPhysicalLai ? (
          <Section icon={<Brain size={18} />} title="Local Adaptive Intelligence">
            <div className={styles.empty}>Awaiting MQTT analytics telemetry for this CPS.</div>
          </Section>
        ) : null}
        {!isPhysicalLai ? <DecisionSupportRecommendationsPanel
            cpsId={cpsId}
            analytics={analytics}
            operationalState={canonicalOperationalState}
            currentContextAvailable={cognitiveContextCurrent}
          /> : null}
        {!isPhysicalLai ? <CPSCognitiveTrace cpsId={cpsId} className={styles.sectionFull} /> : null}
      </div>
    </div>
  );
}
