'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildCognitiveTrace } from '../lib/hcm/cognitiveTrace.mjs';
import { abbreviateEpisodeId, getEpisodeDisplayName, getEpisodeOptionLabel } from '../lib/hcm/operationalInterface.mjs';
import { formatStoredPercentage, toDisplayNumber } from '../lib/hcm/hcmPresentation.mjs';
import styles from './HCMPanel.module.css';

const HCM_BLUE = '#2563eb';
const HCM_GREEN = '#16a34a';
const HCM_YELLOW = '#d97706';
const HCM_RED = '#dc2626';
const HCM_GRAY = '#64748b';

const getHcmApiBase = () => {
  const configured = process.env.NEXT_PUBLIC_HCM_API_BASE_URL;
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location.port && window.location.port !== '3000') {
    return 'http://localhost:3000/api/hcm';
  }
  return '/api/hcm';
};

const asArray = (value) => (Array.isArray(value) ? value : []);

const episodeCpsId = (episode) =>
  scalarText(
    episode?.targetCps ||
      episode?.cpsId ||
      episode?.contextSnapshot?.cpsId ||
      episode?.contextSnapshot?.targetCps,
    ''
  );

const isStructuredValue = (value) =>
  value !== null && typeof value === 'object' && !React.isValidElement(value);

const scalarText = (value, fallback = '—') => {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') return value.trim() || fallback;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') {
    return `${value}`;
  }
  return fallback;
};

const structuredSummary = (value, fallback = '—') => {
  if (!isStructuredValue(value)) return scalarText(value, fallback);
  if (Array.isArray(value)) {
    if (!value.length) return fallback;
    if (value.every((item) => !isStructuredValue(item))) {
      return value.map((item) => scalarText(item)).join(', ');
    }
    return `${value.length} structured item${value.length === 1 ? '' : 's'}`;
  }

  const preferredKeys = [
    'text',
    'message',
    'summary',
    'recommendation',
    'description',
    'action',
    'category',
    'state',
    'result',
    'pattern',
  ];
  for (const key of preferredKeys) {
    const candidate = value[key];
    if (candidate !== undefined && candidate !== null && candidate !== '') {
      const summary = structuredSummary(candidate, '');
      if (summary) return summary;
    }
  }

  const keys = Object.keys(value);
  return keys.length ? `Structured value (${keys.length} field${keys.length === 1 ? '' : 's'})` : fallback;
};

const text = (value, fallback = '—') => structuredSummary(value, fallback);
const toNumberOrNull = toDisplayNumber;
const formatPct = formatStoredPercentage;

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

const formatDuration = (start, end) => {
  const startTime = Date.parse(start);
  const endTime = Date.parse(end);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return '—';
  const totalSeconds = Math.max(0, Math.round((endTime - startTime) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes ? `${minutes}m ${seconds}s` : `${seconds}s`;
};

const EXPERIMENTAL_EPISODE_NAMES = {
  MAINTAIN_OPERATIONAL_CONDITIONS: 'Historical Replay — Maintain Operational Conditions',
  INVESTIGATE_OR_MONITOR_DEVIATION: 'Historical Replay — Investigate or Monitor Deviation',
  MONITOR_NEXT_QUALIFIED_CYCLES: 'Historical Replay — Monitor Next Qualified Cycles',
  CONTINUE_ACQUISITION: 'Historical Replay — Continue Evidence Acquisition',
};

const experimentalEpisodeName = (episode = {}) => {
  if (episode.modality === 'SYNTHETIC_TEST') return 'Synthetic Test — Request Human Evaluation';
  return EXPERIMENTAL_EPISODE_NAMES[episode.recommendation] || getEpisodeDisplayName(episode);
};

const formatState = (value, fallback = 'NOT_AVAILABLE') =>
  scalarText(value, fallback).replaceAll('_', ' ');

const prettyJson = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (!isStructuredValue(value)) return scalarText(value);
  try {
    const ancestors = [];
    return JSON.stringify(value, function safeJsonReplacer(key, item) {
      if (typeof item === 'bigint') return `${item}`;
      if (typeof item !== 'object' || item === null) return item;
      while (ancestors.length && ancestors.at(-1) !== this) ancestors.pop();
      if (ancestors.includes(item)) return '[Circular]';
      ancestors.push(item);
      return item;
    }, 2);
  } catch {
    return 'Structured details unavailable.';
  }
};

const compactJson = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (!isStructuredValue(value)) return scalarText(value);
  try {
    return JSON.stringify(value);
  } catch {
    return '—';
  }
};

const latestEvent = (events, type) =>
  asArray(events)
    .filter((event) => event.eventType === type)
    .at(-1) || null;

const getNested = (source, paths) => {
  for (const path of paths) {
    const value = path
      .split('.')
      .reduce((current, key) => (current && current[key] !== undefined ? current[key] : undefined), source);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};

const humanizeField = (value) =>
  String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^./, (character) => character.toUpperCase());

const TRACE_SUMMARY_FIELDS = {
  Provenance: [
    ['Classification', ['classification', 'category', 'type', 'evidenceClassification', 'sourceType']],
    ['Origin', ['origin', 'source', 'provider', 'sourceName']],
  ],
  Health: [
    ['State', ['state', 'status', 'healthState', 'classification']],
    ['Value', ['value', 'score', 'health', 'index']],
  ],
  Learning: [
    ['Pattern', ['dominantPattern', 'learningPattern', 'pattern']],
    ['Trend', ['trend', 'oeeTrend', 'metrics.oee.trend']],
    ['Risk', ['risk', 'riskLevel', 'metrics.risk']],
  ],
  Reasoning: [
    ['Dominant loss', ['dominantLoss', 'losses.dominant', 'primaryLoss']],
    ['Probable cause', ['probableCause', 'cause', 'rootCause']],
  ],
  Prediction: [
    ['Predicted value', ['predictedValue', 'value', 'forecastOEE', 'expected.oee', 'expected']],
    ['Horizon', ['horizon', 'predictionHorizon', 'forecastHorizon']],
    ['Confidence', ['confidence', 'confidenceScore', 'probability']],
  ],
  Recommendation: [['Primary recommendation', ['text', 'recommendation', 'action', 'description']]],
  'Operational Evidence': [
    ['Origin', ['evidenceOrigin', 'provenance.evidenceOrigin']],
    ['Reference', ['reference', 'provenance.reference']],
    ['Timestamp', ['timestamp', 'provenance.timestamp']],
  ],
  'Learning Reference': [
    ['Model version', ['modelVersion', 'learningModelVersion']],
    ['Method', ['learningMethod', 'method']],
    ['Reference', ['reference', 'id']],
  ],
  'Selective Governance': [
    ['Selected policy', ['selected.policyCondition', 'selected.policyApplied']],
    ['Governance status', ['selected.governanceStatus', 'governanceStatus']],
    ['Decision', ['selected.governanceDecision', 'governanceDecision']],
    ['Policy alternatives', ['alternativesCount']],
  ],
  'Human Contributions': [
    ['Contributions', ['count']],
    ['Review status', ['reviewStatus']],
  ],
  'Human Decision': [
    ['Decision', ['humanDecision']],
    ['Reviewer', ['reviewerId', 'contributor.subject']],
  ],
  'Operational Authorization': [['Status', ['status', 'actionAuthorization']]],
  Execution: [['Status', ['status', 'executionStatus']]],
  'Human Observation': [
    ['Observation', ['observation', 'text', 'message', 'description']],
    ['Author', ['author', 'operator', 'recordedBy', 'createdBy']],
  ],
  Decision: [
    ['Action', ['action', 'decision', 'selectedAction', 'description']],
    ['Operator', ['operator', 'decidedBy', 'author', 'createdBy']],
  ],
  Feedback: [['Recorded result', ['result', 'outcome', 'feedback', 'status', 'accepted']]],
  Effectiveness: [
    ['Evaluation', ['evaluation', 'result', 'status', 'classification']],
    ['Observed gain', ['observedGain', 'gain', 'globalGain', 'oeeGain', 'improvement']],
  ],
};

const traceSummaryFields = (label, value) => {
  if (!hasDisplayValue(value)) return [];
  if (!isStructuredValue(value)) {
    return [[TRACE_SUMMARY_FIELDS[label]?.[0]?.[0] || label, value]];
  }
  const selected = (TRACE_SUMMARY_FIELDS[label] || [])
    .map(([fieldLabel, paths]) => [fieldLabel, getNested(value, paths)])
    .filter(([, fieldValue]) => hasDisplayValue(fieldValue));
  if (selected.length) return selected;
  if (Array.isArray(value)) return [['Recorded items', value]];
  return Object.entries(value)
    .filter(([, fieldValue]) => hasDisplayValue(fieldValue) && !isStructuredValue(fieldValue))
    .slice(0, 3)
    .map(([key, fieldValue]) => [humanizeField(key), fieldValue]);
};

const getLocalMetrics = (value) => {
  if (!value || typeof value !== 'object') return null;
  const source = [value.metrics, value.globalOEE, value.oee, value.systemAnalytics?.globalOEE, value.analytics?.globalOEE]
    .find((candidate) => candidate && typeof candidate === 'object' && !Array.isArray(candidate)) || value;
  const availability = toNumberOrNull(source.availability);
  const performance = toNumberOrNull(source.performance);
  const quality = toNumberOrNull(source.quality);
  const oee = toNumberOrNull(source.oee ?? source.current ?? source.globalOEE ?? value.oee);
  if ([availability, performance, quality, oee].every((metric) => metric === null)) return null;
  return { availability, performance, quality, oee };
};

const hasInvalidEffectivenessMetrics = (effectivenessItem) => {
  if (!effectivenessItem) return false;
  return [effectivenessItem.beforeMetrics, effectivenessItem.afterMetrics]
    .filter((metrics) => metrics && typeof metrics === 'object')
    .some((metrics) => ['availability', 'performance', 'quality', 'oee']
      .some((key) => {
        const numeric = toNumberOrNull(metrics[key]);
        return numeric !== null && (numeric < 0 || numeric > 1);
      }));
};

const metricGain = (before, after, key) => {
  const beforeValue = toNumberOrNull(before?.[key]);
  const afterValue = toNumberOrNull(after?.[key]);
  if (beforeValue === null || afterValue === null) return null;
  return afterValue - beforeValue;
};

const gainTone = (value) => {
  const numeric = toNumberOrNull(value);
  if (numeric === null) return HCM_GRAY;
  if (numeric > 0) return HCM_GREEN;
  if (numeric < 0) return HCM_RED;
  return HCM_GRAY;
};

const scoreDecision = (effectivenessItem) => {
  if (!effectivenessItem) return null;
  if (effectivenessItem.result === 'effective') return 100;
  if (effectivenessItem.result === 'partially_effective') return 60;
  if (effectivenessItem.result === 'ineffective') return 20;
  return null;
};

const statusTone = (status) => {
  if (status === 'open') return { bg: '#dbeafe', color: HCM_BLUE, border: '#bfdbfe' };
  if (status === 'closed') return { bg: '#dcfce7', color: HCM_GREEN, border: '#bbf7d0' };
  if (status === 'timeout') return { bg: '#fef3c7', color: HCM_YELLOW, border: '#fde68a' };
  return { bg: '#f1f5f9', color: '#334155', border: '#e2e8f0' };
};

const resultTone = (result) => {
  if (result === 'effective') return { bg: '#dcfce7', color: HCM_GREEN, border: '#bbf7d0' };
  if (result === 'partially_effective') return { bg: '#fef3c7', color: HCM_YELLOW, border: '#fde68a' };
  if (result === 'ineffective') return { bg: '#fee2e2', color: HCM_RED, border: '#fecaca' };
  return { bg: '#f1f5f9', color: '#334155', border: '#e2e8f0' };
};

const normalizeResult = (result) => text(result, 'unknown').replace(/_/g, ' ').toUpperCase();

const getOriginalKnowledge = (item) =>
  item?.originalKnowledge && typeof item.originalKnowledge === 'object' ? item.originalKnowledge : {};

const knowledgeText = (item) => {
  const original = getOriginalKnowledge(item);
  return text(
    original.pattern ||
      original.learning?.pattern ||
      original.learning?.learned ||
      original.reasoning?.dominantLoss ||
      original.dominantLoss ||
      original.reasoning?.probableCause ||
      original.probableCause ||
      original.learning?.state
  );
};

const knowledgeEvidence = (item) => {
  const original = getOriginalKnowledge(item);
  return (
    original.evidence ||
    original.learning?.evidence ||
    original.reasoning?.evidence ||
    original.reasoning?.supportingEvidence ||
    original.learning?.basis
  );
};

const knowledgeRecommendation = (item) => {
  const original = getOriginalKnowledge(item);
  return (
    original.recommendation ||
    original.reasoning?.recommendation ||
    original.learning?.recommendation ||
    null
  );
};

const summarizeExperience = ({ result, globalGain, availabilityGain, dominantLoss }) => {
  if (result === 'effective') {
    return 'This strategy consistently improved operational performance and should be preferred in future similar episodes.';
  }
  if (result === 'partially_effective') {
    return `This strategy produced limited improvement. Future similar episodes should monitor ${text(
      dominantLoss,
      'the dominant loss'
    )} before repeating the same action.`;
  }
  if (result === 'ineffective') {
    return 'This strategy did not improve the global OEE. Future episodes with similar conditions should consider another maintenance strategy.';
  }
  if (availabilityGain !== null) {
    return `This strategy changed availability by ${formatPct(availabilityGain)}; additional feedback is needed before reusing it.`;
  }
  if (globalGain !== null) {
    return `This strategy produced a global OEE gain of ${formatPct(globalGain)}; classification is still pending.`;
  }
  return 'No operational feedback has been recorded yet for this strategy.';
};

const cardStyle = {
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  background: '#ffffff',
  padding: 16,
};

function Badge({ children, tone }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '5px 9px',
        borderRadius: 999,
        background: tone.bg,
        color: tone.color,
        border: `1px solid ${tone.border}`,
        fontSize: 11,
        fontWeight: 900,
        letterSpacing: 0.2,
      }}
    >
      {React.isValidElement(children) ? children : structuredSummary(children)}
    </span>
  );
}

function SectionHeader({ title, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <h3 style={{ margin: 0, color: '#0f172a', fontSize: 16, fontWeight: 900 }}>{title}</h3>
      {action || null}
    </div>
  );
}

function DisplayValue({ value, fallback = '—' }) {
  if (React.isValidElement(value)) return value;
  if (!isStructuredValue(value)) return scalarText(value, fallback);

  return (
    <details>
      <summary style={{ cursor: 'pointer' }}>{structuredSummary(value, fallback)}</summary>
      <pre
        style={{
          whiteSpace: 'pre-wrap',
          margin: '8px 0 0',
          color: '#334155',
          fontSize: 12,
          fontWeight: 500,
          lineHeight: 1.45,
          maxHeight: 260,
          overflow: 'auto',
        }}
      >
        {prettyJson(value)}
      </pre>
    </details>
  );
}

function FieldCard({ label, value, wide = false, origin }) {
  return (
    <div
      style={{
        border: '1px solid #e2e8f0',
        borderRadius: 10,
        padding: 12,
        background: '#f8fafc',
        gridColumn: wide ? '1 / -1' : undefined,
        minWidth: 0,
      }}
    >
      <div style={{ color: '#64748b', fontSize: 11, fontWeight: 900, marginBottom: 6 }}>
        {label}
        {origin ? <span className={styles.originTag}>{origin}</span> : null}
      </div>
      <div style={{ color: '#0f172a', fontSize: 14, fontWeight: 800, wordBreak: 'break-word' }}>
        <DisplayValue value={value} />
      </div>
    </div>
  );
}

function KnowledgeIdentityField({ label, value, truncate = false, nowrap = false }) {
  const displayValue = scalarText(value);
  return (
    <div className={styles.identityField}>
      <div className={styles.identityLabel}>{label}</div>
      <div
        className={`${styles.identityValue} ${truncate ? styles.identityEllipsis : ''} ${nowrap ? styles.identityNoWrap : ''}`}
        title={displayValue}
        aria-label={`${label}: ${displayValue}`}
      >
        {displayValue}
      </div>
    </div>
  );
}

const hasDisplayValue = (value) => {
  if (value === null || value === undefined || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (isStructuredValue(value)) return Object.keys(value).length > 0;
  return true;
};

const readableEvidenceSummary = (value) => {
  if (!hasDisplayValue(value)) return 'NO_DATA';
  if (Array.isArray(value)) return `${value.length} evidence reference${value.length === 1 ? '' : 's'}`;
  if (!isStructuredValue(value)) return scalarText(value, 'NO_DATA');
  const direct = structuredSummary(value, '');
  if (direct && !direct.startsWith('Structured value')) return direct;
  const keys = Object.keys(value);
  return `${keys.length} evidence field${keys.length === 1 ? '' : 's'}: ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? '…' : ''}`;
};

function KnowledgeDataPreview({ label, value, evidence = false }) {
  const available = hasDisplayValue(value);
  const summary = evidence
    ? readableEvidenceSummary(value)
    : structuredSummary(value, 'NO_DATA');
  return (
    <div className={styles.knowledgePreview}>
      <div className={styles.previewLabel}>{label}</div>
      <div className={styles.previewSummary}>{summary}</div>
      {available ? (
        <details className={styles.jsonDisclosure}>
          <summary>View JSON</summary>
          <pre>{prettyJson(value)}</pre>
        </details>
      ) : null}
    </div>
  );
}

function MetricBar({ label, value, score = false, invalid = false }) {
  const numeric = toNumberOrNull(value);
  const barValue = numeric === null
    ? null
    : score ? numeric / 100 : Math.min(Math.abs(numeric), 0.12) / 0.12;
  const color = score ? HCM_BLUE : gainTone(numeric);
  return (
    <div style={{ ...cardStyle, padding: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
        <div style={{ color: '#0f172a', fontSize: 13, fontWeight: 900 }}>
          <span style={{ color, marginRight: 6 }}>[+]</span>
          {label}
        </div>
        <div style={{ color, fontSize: 13, fontWeight: 900 }}>
          {invalid ? 'INVALID' : score ? (numeric === null ? 'NO_DATA' : `${numeric}/100`) : formatPct(numeric)}
        </div>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
        <div
          style={{
            width: invalid || barValue === null ? '0%' : `${Math.max(0, Math.min(1, barValue)) * 100}%`,
            height: '100%',
            background: color,
          }}
        />
      </div>
    </div>
  );
}

function TinyButton({ children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: '1px solid #cbd5e1',
        background: '#ffffff',
        color: '#1d4ed8',
        borderRadius: 9,
        padding: '7px 10px',
        fontWeight: 900,
        cursor: 'pointer',
        fontSize: 12,
      }}
    >
      {children}
    </button>
  );
}

function EpisodeId({ episodeId }) {
  const [copied, setCopied] = useState(false);
  if (!episodeId) return '—';
  const copyId = async () => {
    await navigator.clipboard.writeText(episodeId);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    <span title={episodeId}>{abbreviateEpisodeId(episodeId)}</span>
    <TinyButton onClick={copyId}>{copied ? 'Copied' : 'Copy ID'}</TinyButton>
  </span>;
}

function RawBlock({ title, value }) {
  return (
    <details style={{ ...cardStyle, padding: 12 }}>
      <summary style={{ cursor: 'pointer', color: '#0f172a', fontWeight: 900 }}>{title}</summary>
      <pre
        style={{
          whiteSpace: 'pre-wrap',
          margin: '12px 0 0',
          color: '#334155',
          fontSize: 12,
          lineHeight: 1.45,
          maxHeight: 340,
          overflow: 'auto',
        }}
      >
        {prettyJson(value)}
      </pre>
    </details>
  );
}

function TimelineStep({ icon, title, status, summaryFields, details, origin, association, expanded, onToggle, last = false }) {
  const active = status === 'RECORDED';
  const reference = status === 'REFERENCE_AVAILABLE';
  const pending = status === 'PENDING';
  const tone = active ? styles.recorded : reference ? styles.referenceAvailable : pending ? styles.pending : styles.notAvailable;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr', columnGap: 12 }}>
      <div style={{ display: 'grid', justifyItems: 'center' }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            display: 'grid',
            placeItems: 'center',
            background: active ? '#dcfce7' : reference ? '#dbeafe' : '#f1f5f9',
            color: active ? HCM_GREEN : reference ? HCM_BLUE : HCM_GRAY,
            border: `1px solid ${active ? '#bbf7d0' : reference ? '#bfdbfe' : '#e2e8f0'}`,
            fontSize: 11,
            fontWeight: 900,
          }}
        >
          {icon}
        </div>
        {!last ? <div style={{ width: 2, minHeight: 34, background: '#dbeafe' }} /> : null}
      </div>
      <div className={`${styles.timelineCard} ${tone}`} style={{ marginBottom: last ? 0 : 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <strong style={{ color: '#0f172a', fontSize: 14 }}>{title}</strong>
          <span className={styles.timelineStatus}>
            {association === 'UNASSOCIATED_CONTEXT' ? 'UNASSOCIATED CONTEXT' : status}
          </span>
        </div>
        {summaryFields.length ? (
          <dl className={styles.traceSummary}>
            {summaryFields.map(([label, value]) => (
              <div key={label} className={styles.traceSummaryItem}>
                <dt>{label}</dt>
                <dd>{structuredSummary(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className={styles.traceEmpty}>
            {status === 'PENDING'
              ? 'Awaiting episode record.'
              : status === 'NOT_EVALUATED'
                ? 'No operational action was executed; effectiveness has not been evaluated.'
                : status === 'NOT_APPLICABLE'
                  ? 'Not applicable because no operational action was executed.'
                  : '—'}
          </div>
        )}
        {(active || reference) && hasDisplayValue(details) ? (
          <details className={styles.traceDisclosure} open={expanded} onToggle={onToggle}>
            <summary>{expanded ? 'Hide JSON' : 'View JSON'}</summary>
            <div className={styles.traceOrigin}>{origin || 'Stored HCM record'}</div>
            <pre>{prettyJson(details)}</pre>
          </details>
        ) : null}
      </div>
    </div>
  );
}

export default function HCMPanel() {
  const [memoryScope, setMemoryScope] = useState('operational');
  const [episodes, setEpisodes] = useState([]);
  const [openEpisodes, setOpenEpisodes] = useState([]);
  const [effectiveness, setEffectiveness] = useState([]);
  const [knowledgeItems, setKnowledgeItems] = useState([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState(null);
  const hcmApiBase = `${getHcmApiBase()}${memoryScope === 'experimental' ? '/experimental' : ''}`;
  const [episodeCpsFilter, setEpisodeCpsFilter] = useState('ALL');
  const [curationDrafts, setCurationDrafts] = useState({});
  const [curationSaving, setCurationSaving] = useState({});
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [rawContextVisible, setRawContextVisible] = useState(false);
  const [technicalVisible, setTechnicalVisible] = useState(false);
  const [expandedTraceStep, setExpandedTraceStep] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const selectedEpisodeIdRef = useRef(null);
  const episodeCpsFilterRef = useRef('ALL');

  const selectedEpisode = episodes.find((episode) => episode.episodeId === selectedEpisodeId) || null;
  const filteredEpisodes = useMemo(
    () => episodes.filter((episode) => episodeCpsFilter === 'ALL' || episodeCpsId(episode) === episodeCpsFilter),
    [episodeCpsFilter, episodes]
  );
  const episodeCpsOptions = useMemo(
    () => [...new Set(episodes.map(episodeCpsId).filter(Boolean))].sort(),
    [episodes]
  );
  const latestEvents = asArray(selectedDetail?.events);
  const latestDecisions = asArray(selectedDetail?.decisions);
  const latestEffectiveness = asArray(selectedDetail?.effectiveness).at(-1) || null;
  const latestDecision = latestDecisions.at(-1) || null;
  const reasoningEvent = latestEvent(latestEvents, 'reasoning');
  const recommendationEvent = latestEvent(latestEvents, 'recommendation');
  const predictionEvent = latestEvent(latestEvents, 'prediction');
  const feedbackEvent = latestEvent(latestEvents, 'feedback');
  const experienceEvent = latestEvent(latestEvents, 'experience_learned');
  const learningEvent = latestEvent(latestEvents, 'learning');
  const governanceEvents = latestEvents.filter((event) => event.eventType === 'governance_check');
  const humanContributionEvents = latestEvents.filter((event) => event.eventType === 'human_observation');
  const humanContributions = humanContributionEvents.map((event) => event.content);
  const selectedGovernance = governanceEvents.find((event) =>
    humanContributions.some((review) =>
      review?.governanceProfile?.profileId === event.content?.experimentalProfileId
    )
  )?.content || (governanceEvents.length === 1 ? governanceEvents[0].content : null);
  const governanceTrace = governanceEvents.length ? {
    selected: selectedGovernance,
    alternativesCount: governanceEvents.length,
    alternatives: governanceEvents.map((event) => event.content),
    matrixNature: 'EXPERIMENTAL POLICY COMPARISON — NOT MULTIPLE OPERATIONAL DECISIONS',
  } : null;
  const humanReviewStatus = humanContributions.length
    ? humanContributions.every((review) => review.reviewStatus === 'COMPLETED') ? 'COMPLETED' : 'RECORDED'
    : 'NOT_REQUIRED_OR_NOT_RECORDED';
  const cognitiveTrace = (() => {
    const selectedCpsId = episodeCpsId(selectedEpisode).toLowerCase();
    const relevantKnowledge = selectedEpisode
      ? knowledgeItems.filter((item) => scalarText(item?.cpsId, '').toLowerCase() === selectedCpsId)
      : [];
    const trace = buildCognitiveTrace({ knowledgeItems: relevantKnowledge, episode: selectedDetail || selectedEpisode });
    const byLabel = new Map(trace.map((step) => [step.label, step]));
    if (memoryScope !== 'experimental') {
      return [
        'Provenance', 'Health', 'Learning', 'Reasoning', 'Prediction', 'Recommendation',
        'Human Observation', 'Decision', 'Feedback', 'Effectiveness',
      ].map((label) => byLabel.get(label) || { label, value: null, origin: '' });
    }
    const referenceFromReviews = humanContributions[0] || null;
    const get = (label) => byLabel.get(label) || { label, value: null, origin: '' };
    const learning = get('Learning');
    const reasoning = get('Reasoning');
    const prediction = get('Prediction');
    return [
      get('Provenance'),
      {
        label: 'Operational Evidence',
        value: selectedEpisode?.contextSnapshot?.provenance || referenceFromReviews?.evidence || null,
        origin: selectedEpisode?.contextSnapshot?.sourceExperimentId || '',
      },
      get('Health'),
      { ...learning, label: 'Learning Reference', status: learning.value ? 'RECORDED' : referenceFromReviews?.learningModelVersion ? 'REFERENCE_AVAILABLE' : 'NOT_AVAILABLE', value: learning.value || (referenceFromReviews ? { modelVersion: referenceFromReviews.learningModelVersion } : null) },
      { ...reasoning, status: reasoning.value ? 'RECORDED' : referenceFromReviews?.cognitiveReferences?.reasoningId ? 'REFERENCE_AVAILABLE' : 'NOT_AVAILABLE', value: reasoning.value || (referenceFromReviews ? { reasoningId: referenceFromReviews.cognitiveReferences?.reasoningId } : null) },
      { ...prediction, status: prediction.value ? 'RECORDED' : referenceFromReviews?.cognitiveReferences?.predictionId ? 'REFERENCE_AVAILABLE' : 'NOT_AVAILABLE', value: prediction.value || (referenceFromReviews ? { predictionId: referenceFromReviews.cognitiveReferences?.predictionId } : null) },
      get('Recommendation'),
      { label: 'Selective Governance', value: governanceTrace, origin: 'Stored experimental governance evaluations' },
      { label: 'Human Contributions', value: humanContributions.length ? { count: humanContributions.length, reviewStatus: humanReviewStatus, contributions: humanContributions } : null, origin: 'Stored Human Review records' },
      { label: 'Human Decision', value: humanContributions.at(-1) || null, origin: 'Declared human evaluation — not operational authorization' },
      { label: 'Operational Authorization', value: { status: selectedEpisode?.authorizationStatus || selectedEpisode?.contextSnapshot?.authorizationStatus }, origin: 'Stored episode state' },
      { label: 'Execution', value: { status: selectedEpisode?.executionStatus || selectedEpisode?.contextSnapshot?.executionStatus }, origin: 'Stored episode state' },
      { ...get('Feedback'), status: selectedEpisode?.executionStatus === 'NOT_EXECUTED' ? 'NOT_APPLICABLE' : undefined },
      { ...get('Effectiveness'), status: selectedEpisode?.effectivenessStatus === 'NOT_EVALUATED' ? 'NOT_EVALUATED' : undefined },
    ];
  })();
  const traceEpisodeOpen = (selectedDetail?.status || selectedEpisode?.status) === 'open';
  const initialContext = selectedDetail?.chain?.initialContext || selectedEpisode?.contextSnapshot || {};
  const targetContext = initialContext?.analytics ? initialContext : initialContext?.global || initialContext;
  const systemAnalytics = targetContext?.systemAnalytics || initialContext?.systemAnalytics || {};
  const systemReasoning =
    targetContext?.systemReasoning ||
    targetContext?.reasoning ||
    systemAnalytics?.systemReasoning ||
    {};
  const beforeMetrics =
    getLocalMetrics(latestEffectiveness?.beforeMetrics) ||
    getLocalMetrics(targetContext) ||
    getLocalMetrics(initialContext?.global) ||
    getLocalMetrics(selectedEpisode);
  const feedbackContent = feedbackEvent?.content || {};
  const afterMetrics =
    getLocalMetrics(latestEffectiveness?.afterMetrics) ||
    getLocalMetrics(feedbackContent) ||
    getLocalMetrics(feedbackContent.feedback) ||
    getLocalMetrics({ globalOEE: latestEffectiveness?.afterGlobalOEE });
  const availabilityGain = metricGain(beforeMetrics, afterMetrics, 'availability');
  const performanceGain = metricGain(beforeMetrics, afterMetrics, 'performance');
  const qualityGain = metricGain(beforeMetrics, afterMetrics, 'quality');
  const globalGain =
    toNumberOrNull(latestEffectiveness?.oeeGain ?? latestEffectiveness?.globalOEEGain) ??
    metricGain(beforeMetrics, afterMetrics, 'oee');
  const healthChange = toNumberOrNull(latestEffectiveness?.healthChange);
  const decisionScore = scoreDecision(latestEffectiveness);
  const invalidHistoricalMetrics = hasInvalidEffectivenessMetrics(latestEffectiveness);
  const dominantLoss = text(
    getNested(targetContext, [
      'systemAnalytics.dominantLosses.0.dominantDimension',
      'systemAnalytics.dominantLosses.0.dominantLoss',
      'systemAnalytics.dominantLoss',
      'systemReasoning.dominantLoss',
      'reasoning.dominantLoss',
    ])
  );
  const criticalCps = text(
    selectedEpisode?.targetCps ||
      latestDecision?.targetCps ||
      initialContext?.global?.bottleneck ||
      initialContext?.bottleneck ||
      getNested(targetContext, [
        'systemAnalytics.criticalCPS.cpsId',
        'systemAnalytics.criticalCps',
        'criticalCPS.cpsId',
      ])
  );
  const criticalAssetName = text(
    getNested(targetContext, [
      'systemAnalytics.criticalCPS.cpsName',
      'criticalCPS.cpsName',
      'systemAnalytics.criticalityRanking.0.cpsName',
    ])
  );
  const risk = text(
    initialContext?.global?.risk ||
      initialContext?.risk ||
      systemAnalytics?.riskLevel ||
      systemReasoning?.riskLevel
  );
  const probableCause = text(systemReasoning?.probableCause || systemReasoning?.primaryIssue);
  const systemState = text(systemReasoning?.systemState || systemAnalytics?.systemState?.state);
  const recommendation =
    recommendationEvent?.content?.recommendation ||
    latestDecision?.recommendation ||
    selectedEpisode?.recommendation ||
    systemReasoning?.recommendation ||
    'No recommendation recorded.';
  const lessonLearned = text(
    experienceEvent?.content?.experienceLearned || latestEffectiveness?.experienceLearned,
    summarizeExperience({
    result: latestEffectiveness?.result,
    globalGain,
    availabilityGain,
    dominantLoss,
    })
  );

  const closedCount = useMemo(
    () => episodes.filter((episode) => episode.status === 'closed').length,
    [episodes]
  );

  const similarEpisodes = useMemo(() => {
    if (!selectedEpisode) return [];
    return episodes
      .filter((episode) => episode.episodeId !== selectedEpisode.episodeId)
      .filter(
        (episode) =>
          episode.trigger === selectedEpisode.trigger ||
          episode.targetCps === selectedEpisode.targetCps ||
          compactJson(episode.contextSnapshot).toLowerCase().includes(dominantLoss.toLowerCase())
      )
      .sort((left, right) => Number(right.modality === selectedEpisode.modality) - Number(left.modality === selectedEpisode.modality))
      .slice(0, 3)
      .map((episode) => {
        const episodeEffectiveness = effectiveness.find((item) => item.episodeId === episode.episodeId);
        return {
          episode,
          effectiveness: episodeEffectiveness,
          recommendation:
            episode.recommendation ||
            episode.contextSnapshot?.recommendation ||
            '-',
        };
      });
  }, [dominantLoss, effectiveness, episodes, selectedEpisode]);

  const setDraftComment = useCallback((knowledgeId, comment) => {
    setCurationDrafts((prev) => ({
      ...prev,
      [knowledgeId]: {
        ...(prev[knowledgeId] || {}),
        comment,
      },
    }));
  }, []);

  const setDraftOperator = useCallback((knowledgeId, curatedBy) => {
    setCurationDrafts((prev) => ({
      ...prev,
      [knowledgeId]: { ...(prev[knowledgeId] || {}), curatedBy },
    }));
  }, []);

  const saveCuration = useCallback(async (knowledgeId, status) => {
    const comment = text(curationDrafts[knowledgeId]?.comment, '');
    setCurationSaving((prev) => ({ ...prev, [knowledgeId]: true }));
    setError('');
    try {
      if (memoryScope === 'experimental') throw new Error('Experimental imported knowledge is read-only.');
      const response = await fetch(`${hcmApiBase}/knowledge/${knowledgeId}/curation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          comment,
          curatedBy: text(curationDrafts[knowledgeId]?.curatedBy, '') || undefined,
        }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error || 'Failed to save knowledge curation.');
      const updated = json?.knowledgeItem;
      setKnowledgeItems((prev) =>
        prev.map((item) => (item.knowledgeId === knowledgeId ? updated || item : item))
      );
      setCurationDrafts((prev) => ({
        ...prev,
        [knowledgeId]: {
          ...(prev[knowledgeId] || {}),
          comment: '',
          curatedBy: '',
        },
      }));
    } catch (error) {
      setError(error?.message || 'Failed to save knowledge curation.');
    } finally {
      setCurationSaving((prev) => ({ ...prev, [knowledgeId]: false }));
    }
  }, [curationDrafts, hcmApiBase, memoryScope]);

  const loadEpisodeDetail = useCallback(async (episodeId, signal) => {
    if (!episodeId) {
      setSelectedDetail(null);
      return null;
    }

    setSelectedDetail(null);
    setDetailsLoading(true);
    setDetailsError('');
    const timeoutController = new AbortController();
    let timedOut = false;
    const abortFromParent = () => timeoutController.abort();
    if (signal?.aborted) abortFromParent();
    signal?.addEventListener('abort', abortFromParent, { once: true });
    const timeoutId = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, 10000);
    try {
      const detailResponse = await fetch(`${hcmApiBase}/episode/${episodeId}`, {
        cache: 'no-store',
        signal: timeoutController.signal,
      });
      const detailJson = await detailResponse.json().catch(() => null);
      if (!detailResponse.ok) {
        throw new Error(detailJson?.error || 'Failed to load HCM episode detail.');
      }

      setSelectedDetail(detailJson?.episode || null);
      return detailJson?.episode || null;
    } catch (error) {
      if (signal?.aborted) throw error;
      const message = timedOut
        ? 'HCM episode detail timed out after 10 seconds.'
        : error?.message || 'Failed to load HCM episode detail.';
      setDetailsError(message);
      throw new Error(message);
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', abortFromParent);
      setDetailsLoading(false);
    }
  }, [hcmApiBase]);

  const selectEpisode = useCallback((episodeId) => {
    const nextEpisodeId = episodeId || null;
    selectedEpisodeIdRef.current = nextEpisodeId;
    setSelectedEpisodeId(nextEpisodeId);
    setExpandedTraceStep(null);
    loadEpisodeDetail(nextEpisodeId).catch((error) => {
      if (error?.name !== 'AbortError') console.warn('[HCM_DETAIL_WARN]', error?.message || error);
    });
  }, [loadEpisodeDetail]);

  const filterEpisodesByCps = useCallback((cpsId) => {
    episodeCpsFilterRef.current = cpsId;
    setEpisodeCpsFilter(cpsId);
    const eligibleEpisodes = episodes.filter(
      (episode) => cpsId === 'ALL' || episodeCpsId(episode) === cpsId
    );
    const retainedEpisode = eligibleEpisodes.find(
      (episode) => episode.episodeId === selectedEpisodeIdRef.current
    );
    selectEpisode(retainedEpisode?.episodeId || eligibleEpisodes[0]?.episodeId || null);
  }, [episodes, selectEpisode]);

  const loadEpisodes = useCallback(
    async (signal) => {
      setError('');
      setLoading(true);
      const fetchCollection = async (path, label) => {
        const timeoutController = new AbortController();
        let timedOut = false;
        const abortFromParent = () => timeoutController.abort();
        if (signal?.aborted) abortFromParent();
        signal?.addEventListener('abort', abortFromParent, { once: true });
        const timeoutId = setTimeout(() => {
          timedOut = true;
          timeoutController.abort();
        }, 10000);

        try {
          const response = await fetch(`${hcmApiBase}${path}`, {
            cache: 'no-store',
            signal: timeoutController.signal,
          });
          const json = await response.json().catch(() => null);
          if (!response.ok) throw new Error(json?.error || `${label} request failed.`);
          return json;
        } catch (error) {
          if (signal?.aborted) throw error;
          if (timedOut) throw new Error(`${label} timed out after 10 seconds.`);
          throw new Error(`${label}: ${error?.message || 'request failed.'}`);
        } finally {
          clearTimeout(timeoutId);
          signal?.removeEventListener('abort', abortFromParent);
        }
      };

      let detailEpisodeId = null;
      try {
        const results = await Promise.allSettled([
          fetchCollection('/episodes?limit=20', 'Episodes'),
          fetchCollection(memoryScope === 'experimental' ? '/episodes?status=open' : '/episodes/open', 'Open episodes'),
          fetchCollection('/effectiveness?limit=20', 'Effectiveness'),
          fetchCollection('/knowledge?limit=20', 'Knowledge'),
        ]);
        const errors = [];
        const [episodesResult, openResult, effectivenessResult, knowledgeResult] = results;

        if (episodesResult.status === 'fulfilled') {
          const loadedEpisodes = asArray(episodesResult.value?.episodes);
          setEpisodes(loadedEpisodes);
          const activeFilter = episodeCpsFilterRef.current;
          const eligibleEpisodes = loadedEpisodes.filter(
            (episode) => activeFilter === 'ALL' || episodeCpsId(episode) === activeFilter
          );
          const retainedEpisode = eligibleEpisodes.find(
            (episode) => episode.episodeId === selectedEpisodeIdRef.current
          );
          detailEpisodeId = retainedEpisode?.episodeId || eligibleEpisodes[0]?.episodeId || null;
          selectedEpisodeIdRef.current = detailEpisodeId;
          setSelectedEpisodeId(detailEpisodeId);
        } else if (!signal?.aborted) {
          errors.push(episodesResult.reason?.message || 'Failed to load HCM episodes.');
        }

        if (openResult.status === 'fulfilled') {
          setOpenEpisodes(asArray(openResult.value?.episodes));
        } else if (!signal?.aborted) {
          errors.push(openResult.reason?.message || 'Failed to load open HCM episodes.');
        }

        if (effectivenessResult.status === 'fulfilled') {
          setEffectiveness(asArray(effectivenessResult.value?.effectiveness));
        } else if (!signal?.aborted) {
          errors.push(effectivenessResult.reason?.message || 'Failed to load HCM effectiveness.');
        }

        if (knowledgeResult.status === 'fulfilled') {
          setKnowledgeItems(asArray(knowledgeResult.value?.knowledgeItems));
        } else if (!signal?.aborted) {
          errors.push(knowledgeResult.reason?.message || 'Failed to load HCM knowledge.');
        }

        if (errors.length) setError(errors.join(' '));
      } finally {
        setLoading(false);
      }

      if (!signal?.aborted) {
        loadEpisodeDetail(detailEpisodeId, signal).catch((error) => {
          if (error?.name !== 'AbortError') console.warn('[HCM_DETAIL_WARN]', error?.message || error);
        });
      }
    },
    [hcmApiBase, loadEpisodeDetail, memoryScope]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadEpisodes(controller.signal).catch((err) => {
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Failed to load HCM data.');
      setLoading(false);
      setDetailsLoading(false);
    });

    return () => controller.abort();
  }, [loadEpisodes]);

  return (
    <section className={styles.shell}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#0f172a' }}>
            Hierarchical Cognitive Memory (HCM)
          </h2>
          <div style={{ marginTop: 4, color: '#64748b', fontSize: 13 }}>
            Local cognitive episode memory for ACSM learning, reasoning, decisions, feedback, and effectiveness.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <TinyButton onClick={() => setMemoryScope((value) => value === 'operational' ? 'experimental' : 'operational')}>
            {memoryScope === 'experimental' ? 'View Operational HCM' : 'View Experimental HCM'}
          </TinyButton>
          {memoryScope === 'experimental' ? <TinyButton onClick={async () => {
            setError('');
            const response = await fetch(`${getHcmApiBase()}/experimental/integrate`, { method: 'POST' });
            const body = await response.json().catch(() => null);
            if (!response.ok) return setError(body?.error || 'Experimental integration failed.');
            loadEpisodes().catch((err) => setError(err?.message || 'Failed to refresh experimental HCM.'));
          }}>Integrate Experiment Artifacts</TinyButton> : null}
          <TinyButton onClick={() => { window.location.href = '/experiments/human-review'; }}>Open Human Review</TinyButton>
          <TinyButton onClick={() => loadEpisodes().catch((err) => setError(err?.message || 'Failed to refresh HCM data.'))}>Refresh</TinyButton>
        </div>
      </div>

      <div style={{ ...cardStyle, borderColor: memoryScope === 'experimental' ? '#c4b5fd' : '#bfdbfe', background: memoryScope === 'experimental' ? '#f5f3ff' : '#eff6ff' }}>
        <strong>{memoryScope === 'experimental' ? 'EXPERIMENTAL ISOLATED HCM' : 'OPERATIONAL HCM'}</strong>
        <div style={{ marginTop: 4, fontSize: 12, color: '#475569' }}>
          {memoryScope === 'experimental'
            ? 'Explicit import only. Historical replay and synthetic test knowledge remain isolated from operational physical knowledge.'
            : 'Existing operational repository. Experimental integration does not write to this scope.'}
        </div>
      </div>

      {error ? (
        <div style={{ ...cardStyle, borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b' }}>
          <DisplayValue value={error} fallback="Failed to load HCM data." />
        </div>
      ) : null}

      {loading ? <div style={{ color: '#64748b', fontWeight: 800 }}>Loading HCM episodes...</div> : null}

      {!loading ? (
        <div className={styles.industrialCard}>
          <SectionHeader title="Original CPS Knowledge - read only" />
          <div style={{ marginTop: 8, color: '#64748b', fontSize: 13 }}>
            Human curation is stored separately and never edits the original CPS knowledge.
          </div>
          <div className={styles.knowledgeGrid}>
            {knowledgeItems.length ? (
              knowledgeItems.slice(0, 20).map((item) => {
                const curation = item.humanCuration || {};
                const status = curation.status || 'Not reviewed';
                const saving = Boolean(curationSaving[item.knowledgeId]);
                return (
                  <div key={text(item.knowledgeId)} className={styles.knowledgeCard}>
                    <div className={styles.knowledgeIdentity}>
                      <KnowledgeIdentityField label="Knowledge ID" value={item.knowledgeId} truncate />
                      <KnowledgeIdentityField label="CPS" value={item.cpsId} nowrap />
                      <KnowledgeIdentityField label="Source" value={item.source} nowrap />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
                      <FieldCard label="Created at" value={formatDate(item.createdAt)} />
                      <FieldCard label="Episode ID" value={item.episodeId || '—'} />
                      <FieldCard label="Review" value={status} />
                    </div>
                    <KnowledgeDataPreview label="Knowledge / Pattern / Reasoning" value={knowledgeText(item)} />
                    <div className={styles.knowledgePreviewGrid}>
                      <KnowledgeDataPreview label="Evidence" value={knowledgeEvidence(item)} evidence />
                      <KnowledgeDataPreview label="Recommendation" value={knowledgeRecommendation(item)} />
                    </div>
                    {curation.comment ? (
                      <div style={{ marginTop: 10, color: '#334155', fontSize: 13 }}>
                        <strong>Last curation:</strong>{' '}
                        <DisplayValue value={curation.status} /> by{' '}
                        <DisplayValue value={curation.curatedBy} fallback="unattributed" /> ({text(curation.contributor?.trust, 'historical trust unknown')}) at {formatDate(curation.curatedAt)}
                        {curation.comment ? (
                          <>
                            {' | '}
                            <DisplayValue value={curation.comment} />
                          </>
                        ) : null}
                      </div>
                    ) : null}
                    {memoryScope === 'operational' ? <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                      <input
                        value={curationDrafts[item.knowledgeId]?.curatedBy ?? ''}
                        onChange={(event) => setDraftOperator(item.knowledgeId, event.target.value)}
                        placeholder="Curator ID (declared, optional)"
                        style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, fontSize: 13 }}
                      />
                      <textarea
                        value={curationDrafts[item.knowledgeId]?.comment ?? ''}
                        onChange={(event) => setDraftComment(item.knowledgeId, event.target.value)}
                        placeholder="Comment for reject or annotation"
                        rows={2}
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          border: '1px solid #cbd5e1',
                          borderRadius: 10,
                          padding: 10,
                          fontSize: 13,
                          resize: 'vertical',
                        }}
                      />
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <TinyButton onClick={() => saveCuration(item.knowledgeId, 'CONFIRMED')}>
                          {saving ? 'Saving...' : 'Confirm'}
                        </TinyButton>
                        <TinyButton onClick={() => saveCuration(item.knowledgeId, 'REJECTED')}>
                          Reject
                        </TinyButton>
                        <TinyButton onClick={() => saveCuration(item.knowledgeId, 'ANNOTATED')}>
                          Annotate
                        </TinyButton>
                      </div>
                    </div> : null}
                  </div>
                );
              })
            ) : (
              <div style={{ color: '#64748b', fontSize: 13 }}>No CPS knowledge items recorded yet.</div>
            )}
          </div>
        </div>
      ) : null}

      {!loading && !episodes.length ? (
        <div style={{ ...cardStyle, borderStyle: 'dashed', color: '#64748b' }}>
          No cognitive episodes recorded yet.
        </div>
      ) : null}

      {episodes.length ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            <FieldCard label="Loaded Episodes" value={episodes.length} />
            <FieldCard label="Open Episodes" value={openEpisodes.length} />
            <FieldCard label="Closed in Loaded Window" value={closedCount} />
            <FieldCard label="Recent Effectiveness" value={effectiveness.length} />
          </div>

          <div className={`${styles.industrialCard} ${styles.episodeSelector}`}>
            <SectionHeader title="Select HCM Episode" />
            <div className={styles.episodeSelectorGrid}>
              <label className={styles.episodeSelectField}>
                <span>Filter by CPS</span>
                <select value={episodeCpsFilter} onChange={(event) => filterEpisodesByCps(event.target.value)}>
                  <option value="ALL">All CPS</option>
                  {episodeCpsOptions.map((cpsId) => <option key={cpsId} value={cpsId}>{cpsId}</option>)}
                </select>
              </label>
              <label className={styles.episodeSelectField}>
                <span>Episode</span>
                <select
                  value={selectedEpisodeId || ''}
                  onChange={(event) => selectEpisode(event.target.value)}
                  disabled={!filteredEpisodes.length}
                >
                  {!filteredEpisodes.length ? <option value="">No episodes for this CPS</option> : null}
                  {filteredEpisodes.map((episode) => (
                    <option key={episode.episodeId} value={episode.episodeId}>
                      {memoryScope === 'experimental'
                        ? `${experimentalEpisodeName(episode)} — ${formatState(episode.status)}`
                        : getEpisodeOptionLabel(episode)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={styles.episodeWindowNote}>
              Showing {filteredEpisodes.length} of {episodes.length} episodes from the latest 20-record query window.
            </div>
          </div>

          {selectedEpisode ? <div className={styles.industrialCard}>
            <SectionHeader title="Episode Summary" />
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <FieldCard label="Episode Name" value={memoryScope === 'experimental' ? experimentalEpisodeName(selectedEpisode) : getEpisodeDisplayName(selectedEpisode)} wide origin={memoryScope === 'experimental' ? 'SEMANTIC PRESENTATION' : selectedEpisode.displayName ? 'STORED HCM NAME' : 'DERIVED LABEL'} />
              <FieldCard label="Episode ID" value={<EpisodeId episodeId={selectedEpisode.episodeId} />} wide origin="IMMUTABLE KEY" />
              <FieldCard label="CPS" value={episodeCpsId(selectedEpisode)} origin="RECORDED IDENTITY" />
              <FieldCard label="Execution Mode" value={formatState(selectedEpisode.modality || 'OPERATIONAL')} origin="PROVENANCE" />
              <FieldCard label="Knowledge Origin" value={selectedEpisode.knowledgeOrigin || 'OPERATIONAL'} origin="PROVENANCE" />
              <FieldCard label="Governance Status" value={selectedGovernance?.governanceStatus || (governanceEvents.length ? 'COMPARATIVE_MATRIX_RECORDED' : 'NOT_AVAILABLE')} origin={selectedGovernance ? 'SELECTED EXPERIMENTAL POLICY' : 'PRESENTATION'} />
              <FieldCard label="Human Review Status" value={humanReviewStatus} origin="HUMAN CONTRIBUTIONS" />
              <FieldCard label="Operational Authorization" value={selectedEpisode.authorizationStatus || 'NOT_AVAILABLE'} origin="RECORDED STATE" />
              <FieldCard label="Execution Status" value={selectedEpisode.executionStatus || 'NOT_AVAILABLE'} origin="RECORDED STATE" />
              <FieldCard label="Effectiveness Status" value={selectedEpisode.effectivenessStatus || normalizeResult(latestEffectiveness?.result)} origin="RECORDED STATE" />
              <FieldCard
                label="Episode Status"
                value={
                  <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Badge tone={statusTone(selectedEpisode?.status)}>{text(selectedEpisode?.status).toUpperCase()}</Badge>
                    <Badge tone={resultTone(latestEffectiveness?.result)}>
                      {normalizeResult(latestEffectiveness?.result)}
                    </Badge>
                  </span>
                }
              />
              <FieldCard label="Evidence Timestamp" value={formatDate(selectedEpisode?.contextSnapshot?.provenance?.timestamp || selectedEpisode?.startedAt)} origin="ORIGINAL EVIDENCE" />
              <FieldCard label="Experimental Time" value={formatDate(selectedGovernance?.experimentalTime || recommendationEvent?.timestamp)} origin="EXPERIMENT" />
              <FieldCard label="Recommendation Generated" value={formatDate(recommendationEvent?.timestamp || recommendationEvent?.content?.timestamp)} origin="COGNITIVE OUTPUT" />
              <FieldCard label="Governance Evaluated" value={formatDate(selectedGovernance?.experimentalTime)} origin="GOVERNANCE" />
              <FieldCard label="Human Review Timestamp" value={formatDate(humanContributions.at(-1)?.reviewedAt)} origin="HUMAN REVIEW" />
              <FieldCard label="HCM Integration Timestamp" value="NOT_AVAILABLE" origin="NOT RECORDED IN V1" />
              <FieldCard label="Operational Duration" value={memoryScope === 'experimental' ? 'NOT_AVAILABLE' : formatDuration(selectedEpisode?.startedAt, selectedEpisode?.closedAt)} origin={memoryScope === 'experimental' ? 'NOT DERIVABLE' : 'HISTORICAL'} />
            </div>
          </div> : (
            <div className={styles.episodeEmpty}>No episode is available for the selected CPS filter.</div>
          )}

          {selectedEpisode ? <div className={styles.industrialCard}>
            <SectionHeader
              title="Context"
              action={<TinyButton onClick={() => setRawContextVisible((value) => !value)}>{rawContextVisible ? 'Hide JSON' : 'View JSON'}</TinyButton>}
            />
            <div className={styles.contextLegend}><span className={styles.historicalDot} />Stored historical snapshot — not live operational data. Missing values are not reconstructed from later or current telemetry.</div>
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
              <FieldCard label="CPS" value={criticalCps} origin="HISTORICAL" />
              <FieldCard label="Asset" value={criticalAssetName === '—' ? 'NOT_AVAILABLE' : criticalAssetName} origin="HISTORICAL CONTEXT" />
              <FieldCard label="OEE" value={toNumberOrNull(selectedEpisode?.oee ?? selectedEpisode?.globalOEE) === null ? 'NOT_AVAILABLE' : formatPct(selectedEpisode?.oee ?? selectedEpisode?.globalOEE)} origin="HISTORICAL CONTEXT" />
              <FieldCard label="Availability" value={beforeMetrics?.availability === null || beforeMetrics?.availability === undefined ? 'NOT_AVAILABLE' : formatPct(beforeMetrics.availability)} origin="HISTORICAL CONTEXT" />
              <FieldCard label="Performance" value={beforeMetrics?.performance === null || beforeMetrics?.performance === undefined ? 'NOT_AVAILABLE' : formatPct(beforeMetrics.performance)} origin="HISTORICAL CONTEXT" />
              <FieldCard label="Quality" value={beforeMetrics?.quality === null || beforeMetrics?.quality === undefined ? 'NOT_AVAILABLE' : formatPct(beforeMetrics.quality)} origin="HISTORICAL CONTEXT · QUALITY PROXY WHEN PRESENT" />
              <FieldCard label="Health" value={hasDisplayValue(initialContext?.health || targetContext?.health) ? initialContext?.health || targetContext?.health : 'NOT_AVAILABLE'} origin="HISTORICAL CONTEXT" />
              <FieldCard label="Target OEE Reference" value={formatPct(selectedEpisode?.targetOEE)} origin="HCM DEFAULT CONFIGURATION · NOT OBSERVED EVIDENCE" />
              <FieldCard label="Risk" value={risk} origin="HISTORICAL" />
              <FieldCard label="Dominant Loss" value={dominantLoss} origin="HISTORICAL" />
              <FieldCard label="Probable Cause" value={probableCause} origin="HISTORICAL" />
              <FieldCard label="System State" value={systemState === '—' ? 'NOT_AVAILABLE' : systemState} origin="HISTORICAL CONTEXT" />
            </div>
            {rawContextVisible ? <RawBlock title="Raw Context" value={initialContext} /> : null}
          </div> : null}

          {selectedEpisode ? <div className={styles.industrialCard}>
            <SectionHeader
              title="Cognitive Trace / Decision Timeline"
              action={
                <TinyButton onClick={() => setTechnicalVisible((value) => !value)}>
                  Show technical details
                </TinyButton>
              }
            />
            <div style={{ marginTop: 14 }}>
              {cognitiveTrace.map((step, index) => {
                const recorded = hasDisplayValue(step.value);
                const status = step.status || (recorded ? 'RECORDED' : traceEpisodeOpen ? 'PENDING' : 'NOT_AVAILABLE');
                const icon = ({ Provenance: 'PR', 'Operational Evidence': 'OE', Health: 'H', 'Learning Reference': 'L', Reasoning: 'R', Prediction: 'P', Recommendation: 'RC', 'Selective Governance': 'SG', 'Human Contributions': 'HC', 'Human Decision': 'HD', 'Operational Authorization': 'OA', Execution: 'EX', Feedback: 'F', Effectiveness: 'E' })[step.label];
                return (
                  <TimelineStep
                    key={step.label}
                    icon={icon}
                    title={step.label}
                    status={status}
                    summaryFields={recorded ? traceSummaryFields(step.label, step.value) : []}
                    details={step.value}
                    origin={step.origin}
                    association={step.association}
                    expanded={expandedTraceStep === step.label}
                    onToggle={(event) => {
                      const isOpen = event.currentTarget.open;
                      setExpandedTraceStep((current) => (isOpen ? step.label : current === step.label ? null : current));
                    }}
                    last={index === cognitiveTrace.length - 1}
                  />
                );
              })}
            </div>
          </div> : null}

          {memoryScope === 'experimental' && selectedEpisode && governanceEvents.length ? <div className={styles.industrialCard}>
            <SectionHeader title="Selective Governance" />
            <div style={{ marginTop: 8, color: '#475569', fontSize: 12 }}>
              Experimental policy alternatives associated with one recommendation. These are not three executed operational decisions.
            </div>
            <div className={styles.contributionGrid}>
              {governanceEvents.map((event) => {
                const item = event.content || {};
                const selected = selectedGovernance?.experimentalProfileId === item.experimentalProfileId;
                return <div key={event.eventId} className={`${styles.contributionCard} ${selected ? styles.selectedAlternative : ''}`}>
                  <div className={styles.cardHeading}>{item.policyCondition || 'Experimental policy'} {selected ? '· SELECTED FOR HUMAN-REVIEW SCENARIO' : '· COMPARATIVE ALTERNATIVE'}</div>
                  <dl className={styles.detailList}>
                    <div><dt>Governance Profile</dt><dd>{item.experimentalProfileId || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Profile Version</dt><dd>{item.experimentalProfileVersion || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Applicable Policy</dt><dd>{item.applicablePolicy || item.policyApplied || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Governance Status</dt><dd>{item.governanceStatus || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Governance Decision</dt><dd>{item.governanceDecision || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Decision Rationale</dt><dd>{item.decisionRationale || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Human Review Requirement</dt><dd>{item.humanReviewRequirement || 'NOT_AVAILABLE'}</dd></div>
                    <div><dt>Governance Timestamp</dt><dd>{formatDate(item.experimentalTime || event.timestamp)}</dd></div>
                  </dl>
                </div>;
              })}
            </div>
          </div> : null}

          {memoryScope === 'experimental' && selectedEpisode ? <div className={styles.industrialCard}>
            <SectionHeader title="Human Contributions" />
            {humanContributions.length ? <div className={styles.contributionGrid}>
              {humanContributions.map((contribution) => <div key={contribution.humanReviewId} className={styles.contributionCard}>
                <div className={styles.cardHeading}>HUMAN KNOWLEDGE CONTRIBUTION · DECLARED IDENTITY</div>
                <dl className={styles.detailList}>
                  <div><dt>Human Review ID</dt><dd>{contribution.humanReviewId}</dd></div>
                  <div><dt>Reviewer</dt><dd>{contribution.reviewerId}</dd></div>
                  <div><dt>Human Decision</dt><dd>{contribution.humanDecision}</dd></div>
                  <div><dt>Rationale</dt><dd>{contribution.rationale}</dd></div>
                  <div><dt>Additional Knowledge</dt><dd>{contribution.additionalKnowledge}</dd></div>
                  <div><dt>Review Timestamp</dt><dd>{formatDate(contribution.reviewedAt)}</dd></div>
                  <div><dt>Execution Mode</dt><dd>{contribution.executionMode}</dd></div>
                  <div><dt>Contribution Origin</dt><dd>{contribution.provenance?.contributionOrigin || 'HUMAN'}</dd></div>
                </dl>
                <div className={styles.safetyNote}>Informational recommendation evaluation only · NOT_AUTHORIZED · NOT_EXECUTED</div>
              </div>)}
            </div> : <div className={styles.traceEmpty}>No human contribution is associated with this episode.</div>}
          </div> : null}

          <div style={cardStyle}>
            <SectionHeader title="Decision Evaluation" />
            {selectedEpisode?.effectivenessStatus === 'NOT_EVALUATED' ? (
              <div role="status" className={styles.notEvaluatedNotice}>
                No operational action was executed; effectiveness has not been evaluated. Human knowledge is recorded, but no operational lesson has been proven.
              </div>
            ) : null}
            {invalidHistoricalMetrics ? (
              <div role="alert" style={{ marginTop: 10, border: '1px solid #fca5a5', borderRadius: 8, background: '#fef2f2', color: '#991b1b', padding: 10, fontSize: 12, fontWeight: 900 }}>
                INVALID HISTORICAL METRICS — stored values are preserved but are outside the trusted 0–1 scale and are not presented as physical improvement or degradation.
              </div>
            ) : null}
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              <MetricBar label="Availability Gain" value={availabilityGain} invalid={invalidHistoricalMetrics} />
              <MetricBar label="Performance Gain" value={performanceGain} invalid={invalidHistoricalMetrics} />
              <MetricBar label="Quality Gain" value={qualityGain} invalid={invalidHistoricalMetrics} />
                <MetricBar label="OEE Gain" value={globalGain} invalid={invalidHistoricalMetrics} />
                <MetricBar label="Health Change" value={healthChange} />
                <MetricBar label="Decision Score" value={decisionScore} score invalid={invalidHistoricalMetrics} />
            </div>
          </div>

          <div style={cardStyle}>
            <SectionHeader title="Lesson Learned" />
            <div
              style={{
                marginTop: 12,
                borderLeft: `4px solid ${invalidHistoricalMetrics ? HCM_GRAY : gainTone(globalGain)}`,
                background: '#f8fafc',
                padding: 14,
                borderRadius: 10,
                color: '#0f172a',
                fontSize: 15,
                fontWeight: 800,
                lineHeight: 1.55,
              }}
            >
              &quot;{selectedEpisode?.effectivenessStatus === 'NOT_EVALUATED'
                ? 'Human knowledge was recorded without an operational intervention; no effectiveness conclusion is available.'
                : invalidHistoricalMetrics
                  ? 'Historical effectiveness metrics are outside the trusted 0–1 scale; no operational effectiveness conclusion is presented.'
                  : lessonLearned}&quot;
            </div>
          </div>

          <div style={cardStyle}>
            <SectionHeader title="Similar Episodes" />
            <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
              {similarEpisodes.length ? (
                similarEpisodes.map(({ episode, effectiveness: item, recommendation: similarRecommendation }) => (
                  <div key={text(episode.episodeId)} style={{ ...cardStyle, padding: 12, background: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ color: '#0f172a', fontSize: 13 }}>
                        <DisplayValue value={memoryScope === 'experimental' ? experimentalEpisodeName(episode) : getEpisodeDisplayName(episode)} />
                      </strong>
                      <span style={{ display: 'flex', gap: 6 }}>
                        <Badge tone={episode.modality === selectedEpisode.modality ? statusTone('closed') : resultTone('unknown')}>{formatState(episode.modality || 'OPERATIONAL')}</Badge>
                        <Badge tone={statusTone(episode.status)}>{text(episode.status).toUpperCase()}</Badge>
                        <Badge tone={resultTone(item?.result)}>{normalizeResult(item?.result)}</Badge>
                      </span>
                    </div>
                    <div style={{ marginTop: 6, color: '#64748b', fontSize: 12 }}>
                      <EpisodeId episodeId={episode.episodeId} />
                    </div>
                    <div style={{ marginTop: 8, color: '#475569', fontSize: 13 }}>
                      Context: <strong>{episode.modality === selectedEpisode.modality ? 'SAME MODALITY' : 'CROSS-MODALITY · INFORMATIONAL ONLY'}</strong> | Operational reuse:{' '}
                      <strong>{episode.modality === 'SYNTHETIC_TEST' ? 'NOT ELIGIBLE' : 'NOT AUTOMATICALLY ELIGIBLE'}</strong>
                    </div>
                    <div style={{ marginTop: 6, color: '#334155', fontSize: 13 }}>
                      <DisplayValue value={similarRecommendation} />
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ color: '#64748b', fontSize: 13 }}>No similar episodes found yet.</div>
              )}
            </div>
          </div>

          {technicalVisible ? (
            <div style={cardStyle}>
              <SectionHeader title="Technical Details" />
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                <RawBlock title="Raw Context" value={initialContext} />
                <RawBlock title="Raw Reasoning" value={reasoningEvent?.content || systemReasoning} />
                <RawBlock title="Raw Prediction" value={predictionEvent?.content || systemAnalytics?.systemForecast} />
                <RawBlock title="Raw Recommendation" value={recommendationEvent?.content || recommendation} />
                <RawBlock title="Raw Decision" value={latestDecision} />
                <RawBlock title="Raw Feedback" value={feedbackEvent?.content} />
                <RawBlock title="Raw Effectiveness" value={latestEffectiveness} />
                <RawBlock title="Raw Events" value={latestEvents} />
              </div>
            </div>
          ) : null}

          {detailsLoading ? <div style={{ color: '#64748b', fontWeight: 800 }}>Loading technical details...</div> : null}
          {detailsError ? (
            <div style={{ ...cardStyle, borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b' }}>
              <DisplayValue value={detailsError} fallback="Failed to load HCM episode detail." />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
