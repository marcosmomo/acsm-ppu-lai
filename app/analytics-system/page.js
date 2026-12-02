'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useCPSContext } from '../../context/CPSContext';
import GenerativeAIInterpretationPanel from '../../components/GenerativeAIInterpretationPanel';
import { getActiveAcsmConfig, normalizeCpsId } from '../../lib/acsm/config';
import { buildLevel2KnowledgePackage } from '../../lib/ai/knowledgePackages';
import { sanitizeTextEncoding } from '../../lib/text/sanitizeTextEncoding';
import styles from './ACSMSystemDashboard.module.css';

const DASH = '\u2014';
const activeAcsm = getActiveAcsmConfig();

const hasValue = (value) => value !== undefined && value !== null && value !== '';
const hasObject = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;
const asArray = (value) => (Array.isArray(value) ? value.filter(Boolean) : hasValue(value) ? [value] : []);

const toNumber = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const pct = (value) => {
  const numeric = toNumber(value);
  return numeric === null ? DASH : `${(numeric * 100).toFixed(1)}%`;
};

const extractOeeValue = (...sources) => {
  for (const source of sources) {
    const candidates = [
      source?.oee?.current,
      source?.oee?.oee,
      source?.oee?.value,
      source?.oee,
      source?.current,
      source?.value,
      source,
    ];
    const value = candidates.find(
      (candidate) => candidate !== null && candidate !== undefined && candidate !== ''
    );
    const numeric = toNumber(value);
    if (numeric !== null) return numeric;
  }
  return null;
};

const extractHealthLabel = (...sources) => {
  const candidates = sources.flatMap((source) => [
    source?.globalState?.healthLabel,
    source?.healthLabel,
    source?.health?.healthLabel,
    source?.health?.label,
    source?.health?.status,
    source?.status?.healthLabel,
  ]);
  return candidates.find(hasValue) ?? null;
};

const extractDominantLoss = (...sources) => {
  const candidates = sources.flatMap((source) => [
    source?.dominantLoss,
    source?.dominantLossNow,
    source?.dominantDimension,
    source?.loss,
    source?.reasoning?.dominantLoss,
    source?.reasoning?.dominantLossNow,
    source?.learning?.dominantLoss,
    source?.learning?.dominantLossNow,
    source?.learning?.reasoning?.dominantLoss,
    source?.analytics?.dominantLoss,
    source?.analytics?.reasoning?.dominantLoss,
    source?.ai?.reasoning?.dominantLoss,
  ]);
  return candidates.find(hasValue) ?? null;
};

const num = (value, digits = 2) => {
  const numeric = toNumber(value);
  if (numeric === null) return DASH;
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(digits);
};

const text = (value, fallback = DASH) => {
  if (!hasValue(value)) return fallback;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return sanitizeTextEncoding(String(value), { fallback });
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => text(item, '')).filter(Boolean);
    return items.length ? items.slice(0, 3).join(' | ') : fallback;
  }
  if (typeof value === 'object') {
    const preferred = [
      'executiveInterpretation',
      'explanation',
      'executiveSummary',
      'summary',
      'recommendation',
      'rationale',
      'action',
      'coordinationAction',
      'dominantLoss',
      'cpsId',
      'name',
      'state',
      'status',
      'message',
    ];
    const direct = preferred.map((key) => value?.[key]).find(hasValue);
    if (hasValue(direct)) return text(direct, fallback);
    const primitives = Object.entries(value)
      .filter(([, entryValue]) => hasValue(entryValue) && typeof entryValue !== 'object')
      .slice(0, 3)
      .map(([key, entryValue]) => `${key}: ${entryValue}`);
    return primitives.length ? primitives.join(' | ') : fallback;
  }
  return fallback;
};

const dateText = (value) => {
  if (!hasValue(value)) return DASH;
  const numeric = Number(value);
  const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value);
  return Number.isNaN(date.getTime()) ? DASH : date.toLocaleString('pt-BR');
};

const formatCpsId = (value) => {
  const normalized = normalizeCpsId(value);
  const match = normalized.match(/^cps(\d+)$/);
  return match ? `CPS-${match[1].padStart(3, '0')}` : text(value);
};

const lastNumericFromSeries = (value) => {
  if (!Array.isArray(value)) return toNumber(value);
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const item = value[index];
    const numeric =
      toNumber(item?.predictedSystemOEE) ??
      toNumber(item?.predictedGlobalOEE) ??
      toNumber(item?.expectedOEE) ??
      toNumber(item?.forecastOEE) ??
      toNumber(item?.oee) ??
      toNumber(item?.value) ??
      toNumber(item);
    if (numeric !== null) return numeric;
  }
  return null;
};

const firstNumeric = (...values) => {
  for (const value of values) {
    const numeric = lastNumericFromSeries(value);
    if (numeric !== null) return numeric;
  }
  return null;
};

const firstPresent = (...values) => values.find(hasValue);

const firstPrimitive = (...values) =>
  values.find((value) => hasValue(value) && ['string', 'number', 'boolean'].includes(typeof value));

const getSystemHealth = (analytics = {}) => {
  const health = analytics?.health;
  return firstPrimitive(
    analytics?.systemHealth,
    analytics?.globalHealth,
    analytics?.healthState,
    health?.label,
    health
  );
};

const getCriticalCpsId = (analytics = {}) => {
  const ranking = asArray(
    analytics?.criticalityRanking ||
      analytics?.cpsContributionRanking ||
      analytics?.criticality ||
      analytics?.coordinatorOutput?.criticalityRanking
  );
  const rankedCritical = ranking
    .map((item) => normalizeCpsId(item?.cpsId || item?.id || item?.baseTopic || item?.cps || item))
    .find(Boolean);
  const bottleneck = analytics?.bottleneck || analytics?.bottleneckCps;
  return (
    rankedCritical ||
    normalizeCpsId(analytics?.criticalCPS?.cpsId || analytics?.criticalCPS || analytics?.criticalCps?.cpsId || analytics?.criticalCps) ||
    normalizeCpsId(bottleneck?.cpsId || bottleneck)
  );
};

const getExecutiveRecommendation = ({ analytics = {}, reasoning = {}, actionPlan = {} } = {}) =>
  firstPresent(
    analytics?.executiveRecommendation,
    analytics?.recommendationSummary,
    reasoning?.executiveRecommendation,
    reasoning?.recommendationSummary,
    actionPlan?.executiveRecommendation,
    actionPlan?.recommendationSummary,
    actionPlan?.summary,
    analytics?.summary,
    analytics?.recommendation,
    reasoning?.recommendation,
    actionPlan?.recommendation,
    analytics?.coordinationAction
  );

const getPredictedSystemOEE = (analytics = {}, forecast = {}) =>
  firstNumeric(
    analytics?.predictedSystemOEE,
    analytics?.predictedGlobalOEE,
    forecast?.predictedSystemOEE,
    forecast?.predictedGlobalOEE,
    forecast?.predictedOEE,
    forecast?.forecastOEE
  );

const isPlayPhase = (cps) =>
  String(
    cps?.lifecyclePhase ??
      cps?.lifecycle?.phase ??
      cps?.lifecycle?.currentPhase ??
      cps?.currentPhase ??
      ''
  )
    .trim()
    .toLowerCase() === 'play';

const uniqueByCpsId = (items) => {
  const map = new Map();
  items.filter(Boolean).forEach((item) => {
    const key = normalizeCpsId(item?.id || item?.cpsId || item?.topic || item?.baseTopic);
    if (key && !map.has(key)) map.set(key, item);
  });
  return [...map.values()];
};

function Field({ label, value }) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <strong className={styles.value}>{hasValue(value) ? value : DASH}</strong>
    </div>
  );
}

function Kpi({ label, value, compact = false }) {
  return (
    <div className={styles.kpi}>
      <span className={styles.label}>{label}</span>
      <strong className={`${styles.value} ${compact ? styles.compactValue : ''}`.trim()}>
        {hasValue(value) ? value : DASH}
      </strong>
    </div>
  );
}

function Card({ title, children }) {
  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function ReadableText({ value }) {
  return <div className={styles.textBlock}>{text(value)}</div>;
}

function getCpsAnalytics(cps, analyticsByCps) {
  const ids = [cps?.id, cps?.cpsId, cps?.topic, cps?.baseTopic].map(normalizeCpsId).filter(Boolean);
  const key = Object.keys(analyticsByCps || {}).find((candidate) =>
    ids.includes(normalizeCpsId(candidate))
  );
  return key ? analyticsByCps[key] : {};
}

function buildContributionRows({ activeCps, analytics, cpsAnalytics }) {
  const ranking = asArray(
    analytics?.criticalityRanking ||
      analytics?.cpsContributionRanking ||
      analytics?.criticality ||
      analytics?.coordinatorOutput?.criticalityRanking
  );

  return activeCps.map((cps) => {
    const cpsId = normalizeCpsId(cps?.id || cps?.cpsId || cps?.topic || cps?.baseTopic);
    const rankingIndex = ranking.findIndex((candidate) =>
      [candidate?.cpsId, candidate?.id, candidate?.baseTopic, candidate?.cps]
        .map(normalizeCpsId)
        .includes(cpsId)
    );
    const item = rankingIndex >= 0 ? ranking[rankingIndex] : {};
    const localAnalytics = getCpsAnalytics(cps, cpsAnalytics);
    const oee = extractOeeValue(localAnalytics, cps, item);
    const row = {
      cps: formatCpsId(cpsId),
      oee: pct(oee),
      health: text(extractHealthLabel(cps, item, localAnalytics)),
      rank: rankingIndex >= 0 ? item?.rank ?? rankingIndex + 1 : DASH,
      dominantLoss: text(extractDominantLoss(item, localAnalytics, cps)),
    };

    return row;
  });
}

function ContributionTable({ rows }) {
  if (!rows.length) return <div className={styles.empty}>No CPS in Play for current ACSM view.</div>;
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>CPS</th>
            <th>OEE</th>
            <th>Health</th>
            <th>Criticality / Rank</th>
            <th>Dominant Loss</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.cps}>
              <td>{row.cps}</td>
              <td>{row.oee}</td>
              <td>{row.health}</td>
              <td>{row.rank}</td>
              <td>{row.dominantLoss}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SystemCognitiveMemory({ acsmId }) {
  const [state, setState] = useState({ loading: true, episodes: [], error: '' });

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/hcm/episodes', { cache: 'no-store', signal: controller.signal });
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.error || 'Failed to load HCM episodes.');
        const normalizedAcsm = String(acsmId || '').toLowerCase();
        const episodes = asArray(json?.episodes)
          .filter((episode) => {
            const haystack = JSON.stringify(episode || {}).toLowerCase();
            return (
              String(episode?.source || '').toLowerCase() === normalizedAcsm ||
              String(episode?.target || '').toLowerCase().includes('acsm') ||
              haystack.includes(normalizedAcsm) ||
              haystack.includes('systemanalytics')
            );
          })
          .sort((a, b) => {
            const aTime = new Date(a?.closedAt || a?.updatedAt || a?.openedAt || a?.createdAt || 0).getTime();
            const bTime = new Date(b?.closedAt || b?.updatedAt || b?.openedAt || b?.createdAt || 0).getTime();
            return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
          });
        setState({ loading: false, episodes, error: '' });
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setState({ loading: false, episodes: [], error: error?.message || 'Failed to load HCM episodes.' });
      }
    };
    load();
    return () => controller.abort();
  }, [acsmId]);

  if (state.loading) return <div className={styles.empty}>Loading system cognitive memory...</div>;
  if (state.error) return <div className={styles.empty}>{state.error}</div>;
  if (!state.episodes.length) return <div className={styles.empty}>No system HCM episodes recorded yet.</div>;

  const [featuredEpisode, ...previousEpisodes] = state.episodes;

  const renderEpisode = (episode, featured = false) => {
    const context = episode?.contextSnapshot || {};
    const steps = [
      ['Learning', context?.learning || context?.systemAnalytics?.learningPattern || episode?.trigger],
      ['Reasoning', context?.reasoning || context?.systemReasoning || episode?.dominantLoss],
      ['Recommendation', episode?.recommendation || context?.recommendation],
      ['Decision', episode?.decision || episode?.action || episode?.strategy],
      ['Feedback', episode?.feedback],
      ['Effectiveness', episode?.effectiveness || episode?.result || episode?.closedAt],
    ];

    return (
      <div key={episode?.episodeId || JSON.stringify(episode)} className={featured ? styles.featuredEpisode : styles.field}>
        <div className={styles.episodeMeta}>
          <Field label="Episode ID" value={episode?.episodeId} />
          <Field label="Status" value={episode?.status} />
          <Field label="Opened At" value={dateText(episode?.openedAt || episode?.createdAt)} />
          <Field label="Closed At" value={dateText(episode?.closedAt)} />
          <Field label="Effectiveness" value={text(episode?.effectiveness)} />
          <Field label="Global Gain" value={pct(episode?.globalOEEGain || episode?.globalGain)} />
        </div>
        <div className={styles.trace}>
          {steps.map(([label, value], index) => (
            <div
              key={label}
              className={`${styles.traceStep} ${index < steps.length - 1 ? styles.traceStepLinked : ''}`.trim()}
            >
              <span className={styles.label}>{label}</span>
              <strong className={styles.traceValue}>{text(value)}</strong>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {renderEpisode(featuredEpisode, true)}
      {previousEpisodes.length ? (
        <details className={styles.previousEpisodes}>
          <summary>Previous Episodes ({previousEpisodes.length})</summary>
          <div className={styles.previousEpisodesList}>
            {previousEpisodes.map((episode) => renderEpisode(episode))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

const provenanceClassifications = (record) => {
  const projection = record?.projection || {};
  const candidates = [
    projection?.provenance?.classification,
    ...(Array.isArray(projection?.evidenceReferences)
      ? projection.evidenceReferences.flatMap((reference) => [
        reference?.classification,
        reference?.before?.classification,
        reference?.after?.classification,
      ])
      : []),
    ...(projection?.human?.observations?.length || projection?.human?.decisions?.length || projection?.human?.feedback?.length
      ? ['HUMAN']
      : []),
  ];
  const known = ['SYNTHETIC', 'INFERRED', 'HUMAN', 'PHYSICAL'];
  return [...new Set(candidates.map((value) => String(value || '').toUpperCase()).filter((value) => known.includes(value)))];
};

const SYSTEMIC_PROVENANCE = ['INFERRED', 'HUMAN', 'SYNTHETIC', 'PHYSICAL'];
const NOT_AVAILABLE = 'NOT_AVAILABLE';
const PROVENANCE_UNKNOWN = 'PROVENANCE UNKNOWN';
const GAIN_FIELDS = new Set(['globalOEEGain', 'oeeGain', 'availabilityGain', 'performanceGain', 'qualityGain']);

const contributionProvenance = (value, fallback) => {
  const values = Array.isArray(value) ? value : [value];
  const candidates = values.flatMap((entry) => [
    entry?.classification,
    entry?.provenance?.classification,
    entry?.evidenceProvenance?.classification,
    entry?.evidenceProvenance?.before?.classification,
    entry?.evidenceProvenance?.after?.classification,
  ]);
  const normalized = [...new Set(
    [...candidates, fallback]
      .map((classification) => String(classification || '').toUpperCase())
      .filter((classification) => SYSTEMIC_PROVENANCE.includes(classification))
  )];
  return normalized.length ? normalized : [PROVENANCE_UNKNOWN];
};

const labelize = (value) => String(value || '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/_/g, ' ')
  .replace(/^./, (letter) => letter.toUpperCase());

const formatContributionValue = (entry, key) => {
  if (!GAIN_FIELDS.has(key)) return text(entry[key], NOT_AVAILABLE);
  const unit = firstPresent(entry[`${key}Unit`], entry.gainUnit, entry.oeeGainUnit, entry.unit);
  return `${text(entry[key], NOT_AVAILABLE)} (${unit ? text(unit) : 'UNIT UNKNOWN'})`;
};

const nestedReadableLines = (value, prefix = '', depth = 0) => {
  if (depth > 2 || !value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entryValue]) => {
    const path = prefix ? `${prefix} ${labelize(key)}` : labelize(key);
    if (hasValue(entryValue) && typeof entryValue !== 'object') return [`${path}: ${text(entryValue)}`];
    return nestedReadableLines(entryValue, path, depth + 1);
  });
};

const readableContribution = (value, preferredKeys = [], emptyText = NOT_AVAILABLE) => {
  if (!hasValue(value) || (Array.isArray(value) && !value.length) || (hasObject(value) && !Object.keys(value).length)) {
    return emptyText;
  }
  const values = Array.isArray(value) ? value : [value];
  const lines = values.slice(-3).flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) return [text(entry, NOT_AVAILABLE)];
    const keys = [...preferredKeys, ...Object.keys(entry)].filter((key, index, all) => all.indexOf(key) === index);
    const directLines = keys
      .filter((key) => hasValue(entry[key]) && typeof entry[key] !== 'object')
      .slice(0, 4)
      .map((key) => `${labelize(key)}: ${formatContributionValue(entry, key)}`);
    return directLines.length ? directLines : nestedReadableLines(entry).slice(0, 4);
  });
  return lines.length ? lines.join('\n') : text(value, emptyText);
};

function ProvenanceBadges({ classifications }) {
  return (
    <div className={styles.systemicBadges} aria-label="Contribution provenance">
      {classifications.map((classification) => (
        <span
          key={classification}
          className={`${styles.systemicBadge} ${styles[`provenance${classification[0]}${classification.slice(1).toLowerCase()}`] || ''}`}
        >
          {classification}
        </span>
      ))}
    </div>
  );
}

function SystemicContribution({ label, value, provenance, compact = false, json = false, preferredKeys = [], emptyText = NOT_AVAILABLE }) {
  const available = hasValue(value) && (!Array.isArray(value) || value.length) && (!hasObject(value) || Object.keys(value).length);
  return (
    <article className={`${styles.systemicContribution} ${compact ? styles.systemicContributionCompact : ''}`.trim()}>
      <div className={styles.systemicContributionHeader}>
        <span className={styles.label}>{label}</span>
        <ProvenanceBadges classifications={provenance} />
      </div>
      <div className={`${styles.systemicReadableSummary} ${available ? '' : styles.systemicUnavailable}`.trim()}>
        {readableContribution(value, preferredKeys, emptyText)}
      </div>
      {json && available ? (
        <details className={styles.systemicJson}>
          <summary>View JSON</summary>
          <pre>{JSON.stringify(value, null, 2)}</pre>
        </details>
      ) : null}
    </article>
  );
}

const systemicDecisionContext = (record, search) => {
  const projection = record?.projection || {};
  const learning = projection?.cognitive?.learning || {};
  const reasoning = projection?.cognitive?.reasoning || {};
  const prediction = projection?.cognitive?.prediction || {};
  const recommendation = projection?.cognitive?.recommendation;
  const latestDecision = asArray(projection?.human?.decisions).at(-1) || {};
  return {
    cpsId: record?.identity?.cpsId || 'cpslai1',
    currentEpisodeId: record?.identity?.episodeId,
    currentKnowledgeId: record?.identity?.knowledgeId,
    operationalState: firstPresent(reasoning?.operationalState, reasoning?.physicalOperationalState, prediction?.expectedState, learning?.state),
    dominantLoss: firstPresent(reasoning?.dominantLoss, learning?.dominantLoss),
    oee: firstPresent(reasoning?.oee, prediction?.oee, prediction?.predictedOEE, learning?.oee),
    trend: firstPresent(learning?.trend, prediction?.trend),
    learningPattern: firstPresent(learning?.learningPattern, learning?.dominantPattern, learning?.pattern),
    recommendation: text(recommendation, ''),
    decision: text(firstPresent(latestDecision?.action, latestDecision?.decision, latestDecision?.recommendation), ''),
    search,
  };
};

function SystemicExperienceDecisionSupport({ record, scopeCpsId = 'cpslai1' }) {
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [state, setState] = useState({ loading: false, error: '', result: null });
  const context = useMemo(() => systemicDecisionContext(record, submittedSearch), [record, submittedSearch]);

  useEffect(() => {
    if (!record || !['cpslai1', 'cpslai2', 'cpslai3'].includes(normalizeCpsId(context.cpsId))) {
      setState({ loading: false, error: '', result: null });
      return undefined;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({ cpsId: scopeCpsId, contextCpsId: normalizeCpsId(context.cpsId), limit: '5' });
    Object.entries(context).forEach(([key, value]) => {
      if (hasValue(value)) params.set(key, String(value));
    });
    setState((current) => ({ ...current, loading: true, error: '' }));
    fetch(`/api/hcm/level2/decision-support?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) throw new Error(body?.error || 'Systemic Decision Support failed.');
        return body.decisionSupport;
      })
      .then((result) => setState({ loading: false, error: '', result }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setState({ loading: false, error: error?.message || 'Systemic Decision Support failed.', result: null });
      });
    return () => controller.abort();
  }, [context, record, scopeCpsId]);

  const experiences = asArray(state.result?.experiences);
  const recommendations = asArray(state.result?.recommendations);
  return (
    <section className={styles.systemicDecisionSupport} aria-label="Experience Retrieval & Decision Support">
      <div className={styles.systemicDecisionSupportHeader}>
        <div>
          <span className={styles.eyebrow}>Read-only historical evidence</span>
          <h3>Experience Retrieval &amp; Decision Support</h3>
        </div>
        <span className={styles.systemicStatus}>{scopeCpsId === 'all' ? 'All LAI CPS' : formatSystemicCps(scopeCpsId)}</span>
      </div>
      <p className={styles.systemicDecisionNotice}>Persisted systemic HCM evidence only. Historical effectiveness does not prove physical success and no action is executed.</p>
      <form
        className={styles.systemicSearch}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmittedSearch(search.trim());
        }}
      >
        <label>
          <span className={styles.label}>Search Learning, Reasoning, recommendation or decision history</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Example: stable_operation or performance" />
        </label>
        <button type="submit" className={styles.systemicRefresh} disabled={state.loading}>Search</button>
      </form>
      {state.loading ? <div className={styles.empty}>Searching consolidated systemic experiences…</div> : null}
      {state.error ? <div className={styles.systemicError} role="alert">Decision support unavailable: {state.error}</div> : null}
      {!state.loading && !state.error && state.result?.status === 'NO_MATCHING_EXPERIENCE' ? (
        <div className={styles.empty}>NO_MATCHING_EXPERIENCE</div>
      ) : null}
      {experiences.length ? (
        <div className={styles.systemicExperienceList}>
          {experiences.map((experience) => (
            <article className={styles.systemicExperienceCard} key={`${experience.episodeId}:${experience.knowledgeId}`}>
              <div className={styles.systemicExperienceHeader}>
                <strong>Similarity {num(experience.similarity?.score)} / 100</strong>
                <ProvenanceBadges classifications={experience.provenance || [PROVENANCE_UNKNOWN]} />
              </div>
              <div className={styles.systemicExperienceMeta}>
                <span>Origin: {formatSystemicCps(experience.cpsId)}</span>
                <span>Episode: {experience.episodeId || NOT_AVAILABLE}</span>
                <span>Knowledge: {experience.knowledgeId || NOT_AVAILABLE}</span>
                <span>Revision: r{experience.revision || 1}</span>
              </div>
              <p className={styles.systemicMatchReason}>{experience.similarity?.justification || NOT_AVAILABLE}</p>
              <div className={styles.systemicHistoricalRecommendation}>
                <span className={styles.label}>Persisted historical recommendation</span>
                <p>{experience.historicalRecommendation || NOT_AVAILABLE}</p>
              </div>
              <div className={styles.systemicDecisionHistory}>
                <span className={styles.label}>Persisted decision history</span>
                <p>{readableContribution(experience.decisionHistory, ['action', 'rationale', 'decidedBy'])}</p>
              </div>
              {experience.effectiveness ? (
                <div className={styles.systemicEffectivenessNotice}>
                  <strong>Effectiveness: {experience.effectiveness.result || NOT_AVAILABLE}</strong>
                  <span>{experience.effectiveness.interpretation}</span>
                </div>
              ) : <div className={styles.systemicUnavailable}>Effectiveness: {NOT_AVAILABLE}</div>}
            </article>
          ))}
        </div>
      ) : null}
      {recommendations.length ? (
        <div className={styles.systemicSupportedRecommendations}>
          <span className={styles.label}>Recommendations grounded in matching history</span>
          {recommendations.map((item) => (
            <div key={`${item.episodeId}:${item.knowledgeId}:${item.recommendation}`}>
              <strong>{item.recommendation}</strong>
              <span>Historical reference only · {formatSystemicCps(item.cpsId)} · {item.episodeId} · {item.knowledgeId} · r{item.revision}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function SystemicHcmKnowledgePanel() {
  const [cpsFilter, setCpsFilter] = useState('cpslai1');
  const [selectedEpisodeKey, setSelectedEpisodeKey] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, setState] = useState({ loading: true, records: [], supportedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'], error: '' });

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setState((previous) => ({ ...previous, loading: true, error: '' }));
      try {
        const response = await fetch(`/api/hcm/level2?cpsId=${encodeURIComponent(cpsFilter)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HCM query failed (${response.status}).`);
        setState({
          loading: false,
          records: Array.isArray(payload.records) ? payload.records : [],
          supportedCpsIds: Array.isArray(payload.supportedCpsIds) && payload.supportedCpsIds.length
            ? payload.supportedCpsIds
            : [payload.cpsId || cpsFilter],
          error: '',
        });
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setState((previous) => ({ ...previous, loading: false, error: error?.message || 'HCM query failed.' }));
      }
    };
    load();
    return () => controller.abort();
  }, [cpsFilter, refreshKey]);

  const episodeGroups = useMemo(() => {
    const groups = new Map();
    state.records.forEach((record) => {
      const episodeId = record?.identity?.episodeId;
      if (!episodeId) return;
      const groupKey = `${record?.identity?.cpsId || PROVENANCE_UNKNOWN}:${episodeId}`;
      const group = groups.get(groupKey) || [];
      group.push(record);
      groups.set(groupKey, group);
    });
    return [...groups.entries()].map(([groupKey, records]) => ({
      groupKey,
      episodeId: records[0]?.identity?.episodeId,
      cpsId: records[0]?.identity?.cpsId,
      records,
      latest: [...records].sort((a, b) => Date.parse(b?.lastSeenAt || 0) - Date.parse(a?.lastSeenAt || 0))[0],
    })).sort((a, b) => Date.parse(b.latest?.projection?.origin?.episodeClosedAt || b.latest?.lastSeenAt || 0) - Date.parse(a.latest?.projection?.origin?.episodeClosedAt || a.latest?.lastSeenAt || 0));
  }, [state.records]);
  const filterOptions = useMemo(() => ['all', ...state.supportedCpsIds], [state.supportedCpsIds]);

  useEffect(() => {
    if (!episodeGroups.some((group) => group.groupKey === selectedEpisodeKey)) {
      setSelectedEpisodeKey(episodeGroups[0]?.groupKey || '');
    }
  }, [episodeGroups, selectedEpisodeKey]);

  const selectedGroup = episodeGroups.find((group) => group.groupKey === selectedEpisodeKey);
  const scopeSupported = cpsFilter === 'all' || state.supportedCpsIds.includes(cpsFilter);
  return (
    <Card title="System-Level Hierarchical Cognitive Memory">
      <div className={styles.systemicToolbar}>
        <label className={styles.systemicFilter}>
          <span className={styles.label}>Filter by CPS</span>
          <select value={cpsFilter} onChange={(event) => setCpsFilter(event.target.value)}>
            {filterOptions.map((cpsId) => <option key={cpsId} value={cpsId}>{formatSystemicCps(cpsId)}</option>)}
          </select>
        </label>
        <label className={styles.systemicFilter}>
          <span className={styles.label}>Select Episode</span>
          <select
            value={selectedEpisodeKey}
            onChange={(event) => setSelectedEpisodeKey(event.target.value)}
            disabled={!episodeGroups.length}
          >
            {episodeGroups.map((group) => {
              const projection = group.latest?.projection || {};
              const status = projection?.origin?.episodeStatus || NOT_AVAILABLE;
              const date = dateText(projection?.origin?.episodeClosedAt || projection?.origin?.episodeStartedAt);
              return <option key={group.groupKey} value={group.groupKey}>{`${formatSystemicCps(group.cpsId)} · ${group.episodeId} · ${status} · ${date} · ${group.records.length} knowledge`}</option>;
            })}
          </select>
        </label>
        <button type="button" className={styles.systemicRefresh} onClick={() => setRefreshKey((value) => value + 1)} disabled={state.loading}>
          {state.loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {state.loading ? <div className={styles.empty}>Loading consolidated HCM knowledge…</div> : null}
      {!state.loading && state.error ? <div className={styles.systemicError} role="alert">Unable to load system HCM knowledge: {state.error}</div> : null}
      {!state.loading && !state.error && !scopeSupported ? (
        <div className={styles.empty}>Systemic consolidation is currently enabled for {state.supportedCpsIds.map(formatSystemicCps).join(', ')} only.</div>
      ) : null}
      {!state.loading && !state.error && scopeSupported && !state.records.length ? (
        <div className={styles.empty}>No eligible, episode-associated system HCM knowledge is available for {formatSystemicCps(cpsFilter)}.</div>
      ) : null}

      {!state.loading && !state.error && state.records.length ? (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Origin CPS</th><th>Episode</th><th>Knowledge</th><th>Status</th><th>Date</th><th>Provenance</th><th>Revision</th></tr></thead>
              <tbody>
                {state.records.map((record) => {
                  const projection = record?.projection || {};
                  const recordGroupKey = `${record?.identity?.cpsId || PROVENANCE_UNKNOWN}:${record?.identity?.episodeId}`;
                  const selected = recordGroupKey === selectedEpisodeKey;
                  const classes = provenanceClassifications(record);
                  return (
                    <tr
                      key={record.recordId}
                      className={selected ? styles.systemicSelectedRow : ''}
                      onClick={() => setSelectedEpisodeKey(recordGroupKey)}
                    >
                      <td>{formatSystemicCps(record?.identity?.cpsId)}</td>
                      <td><button type="button" className={styles.systemicIdButton} onClick={() => setSelectedEpisodeKey(recordGroupKey)}>{record?.identity?.episodeId}</button></td>
                      <td>{record?.identity?.knowledgeId}</td>
                      <td>{projection?.origin?.episodeStatus || NOT_AVAILABLE}</td>
                      <td>{dateText(projection?.origin?.episodeClosedAt || projection?.origin?.knowledgeCreatedAt)}</td>
                      <td><div className={styles.systemicBadges}>{classes.length ? classes.map((classification) => (
                        <span key={classification} className={`${styles.systemicBadge} ${styles[`provenance${classification[0]}${classification.slice(1).toLowerCase()}`] || ''}`}>{classification}</span>
                      )) : <span className={styles.systemicBadge}>{PROVENANCE_UNKNOWN}</span>}</div></td>
                      <td>r{record?.revision || 1}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedGroup ? (
            <div className={styles.systemicDetails}>
              <div className={styles.systemicDetailsHeader}>
                <div><span className={styles.eyebrow}>Selected episode</span><h3>{selectedGroup.episodeId}</h3></div>
                <span className={styles.systemicStatus}>{selectedGroup.latest?.projection?.origin?.episodeStatus || NOT_AVAILABLE}</span>
              </div>
              {selectedGroup.records.map((record) => {
                const projection = record.projection || {};
                const provenance = projection.provenance || {};
                const human = projection.human || {};
                const classifications = provenanceClassifications(record);
                const inferredFallback = provenance?.classification;
                return (
                  <section className={styles.systemicKnowledgeRecord} key={record.recordId}>
                    <div className={styles.systemicRecordMeta}>
                      <Field label="Origin CPS" value={formatSystemicCps(record.identity?.cpsId)} />
                      <Field label="Knowledge ID" value={record.identity?.knowledgeId} />
                      <Field label="Created" value={dateText(projection.origin?.knowledgeCreatedAt)} />
                      <Field label="Revision" value={`r${record.revision || 1}`} />
                    </div>
                    <div className={styles.systemicBadges}>
                      {(classifications.length ? classifications : [PROVENANCE_UNKNOWN]).map((classification) => (
                        <span key={classification} className={`${styles.systemicBadge} ${styles[`provenance${classification[0]}${classification.slice(1).toLowerCase()}`] || ''}`}>{classification}</span>
                      ))}
                      {classifications.includes('SYNTHETIC') ? <span className={styles.systemicSafetyNote}>Synthetic evidence — not physical measurements</span> : null}
                    </div>
                    <div className={styles.systemicCompactGrid}>
                      <SystemicContribution label="Learning" value={projection.cognitive?.learning} provenance={contributionProvenance(projection.cognitive?.learning, inferredFallback)} compact preferredKeys={['learningPattern', 'pattern', 'summary']} />
                      <SystemicContribution label="Reasoning" value={projection.cognitive?.reasoning} provenance={contributionProvenance(projection.cognitive?.reasoning, inferredFallback)} compact preferredKeys={['dominantLoss', 'probableCause', 'rationale']} />
                      <SystemicContribution label="Prediction" value={projection.cognitive?.prediction} provenance={contributionProvenance(projection.cognitive?.prediction, inferredFallback)} compact preferredKeys={['predictedValue', 'horizon', 'risk']} />
                      <SystemicContribution label="Recommendation" value={projection.cognitive?.recommendation} provenance={contributionProvenance(projection.cognitive?.recommendation, inferredFallback)} compact preferredKeys={['text', 'recommendation', 'action']} />
                    </div>
                    <SystemicContribution label="Human Observation" value={human.observations} provenance={contributionProvenance(human.observations, 'HUMAN')} compact preferredKeys={['observation', 'summary', 'timestamp']} />
                    <div className={styles.systemicOutcomeGrid}>
                      <SystemicContribution label="Decision" value={human.decisions} provenance={contributionProvenance(human.decisions, 'HUMAN')} json preferredKeys={['action', 'rationale', 'decidedBy', 'timestamp']} />
                      <SystemicContribution label="Feedback" value={human.feedback} provenance={contributionProvenance(human.feedback, 'HUMAN')} json preferredKeys={['result', 'observation', 'summary', 'timestamp']} />
                      <SystemicContribution label="Effectiveness" value={projection.effectiveness} provenance={contributionProvenance(projection.effectiveness)} json preferredKeys={['result', 'experienceLearned', 'globalOEEGain', 'oeeGain']} />
                    </div>
                    <SystemicContribution label="Original Evidence References" value={projection.evidenceReferences} provenance={contributionProvenance(projection.evidenceReferences)} compact emptyText="NOT_AVAILABLE — no persisted evidence references" />
                  </section>
                );
              })}
              <SystemicExperienceDecisionSupport record={selectedGroup.latest} scopeCpsId={cpsFilter} />
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

const formatSystemicCps = (cpsId) => ({
  all: 'All CPS (consolidated)',
  cpslai1: 'CPS-LAI-01',
  cpslai2: 'CPS-LAI-02',
  cpslai3: 'CPS-LAI-03',
}[normalizeCpsId(cpsId)] || text(cpsId));

function AnalyticsSystemContent() {
  const {
    acsmConfig,
    stableSystemAnalytics,
    systemAnalytics,
    availableCPS = [],
    addedCPS = [],
    playPhaseCPS = [],
    cpsAnalytics = {},
  } = useCPSContext();

  const config = acsmConfig?.id ? acsmConfig : activeAcsm;
  const analytics = useMemo(
    () => (hasObject(stableSystemAnalytics) ? stableSystemAnalytics : systemAnalytics || {}),
    [stableSystemAnalytics, systemAnalytics]
  );
  const level2KnowledgePackage = useMemo(
    () => buildLevel2KnowledgePackage({ analytics }),
    [analytics]
  );
  const activeCps = useMemo(
    () => uniqueByCpsId([...playPhaseCPS, ...addedCPS, ...availableCPS]).filter(isPlayPhase),
    [addedCPS, availableCPS, playPhaseCPS]
  );
  const expectedCpsCount = asArray(config?.managedCpsIds || config?.allowedCpsIds).length || activeCps.length;

  const globalOEE = analytics?.globalOEE || analytics?.oee || {};
  const systemState = analytics?.systemState || {};
  const reasoning = analytics?.systemReasoning || analytics?.reasoning || {};
  const learning = analytics?.systemLearningModel || analytics?.derivedLearning || analytics?.learning || {};
  const forecast = analytics?.systemForecast || analytics?.prediction || analytics?.predictedRisk || {};
  const actionPlan = analytics?.actionPlan || analytics?.coordinationActionPlan || {};
  const bottleneck = analytics?.bottleneck || analytics?.bottleneckCps;
  const criticalCpsId = getCriticalCpsId(analytics);
  const recommendation = firstPresent(
    analytics?.recommendation,
    reasoning?.recommendation,
    actionPlan?.recommendation,
    analytics?.coordinationAction
  );
  const executiveRecommendation = getExecutiveRecommendation({ analytics, reasoning, actionPlan });
  const predictedSystemOEEValue = getPredictedSystemOEE(analytics, forecast);
  const systemHealth = getSystemHealth(analytics);
  const trend = firstPresent(analytics?.trend, learning?.trend, forecast?.trend);
  const confidence = firstPresent(forecast?.confidence, analytics?.confidence, learning?.confidence);
  const risk = firstPresent(analytics?.riskLevel, forecast?.risk, forecast?.level, learning?.riskLevel);
  const interpretation = firstPresent(
    reasoning?.executiveInterpretation,
    analytics?.executiveInterpretation,
    analytics?.explanation,
    analytics?.executiveSummary
  );
  const lastUpdate = firstPresent(
    analytics?.lastUpdate,
    analytics?.timestamp,
    analytics?.ts,
    globalOEE?.lastUpdate,
    globalOEE?.ts
  );
  const activeCpsCount = activeCps.length;
  const predictedSystemOEE = activeCpsCount > 0 ? predictedSystemOEEValue : null;
  const contributionRows = buildContributionRows({ activeCps, analytics, cpsAnalytics });

  return (
    <main className={styles.shell}>
      <div className={styles.dashboard}>
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>ACSM System Analytics Dashboard</span>
            <h1>Manufacturing System Operational and Cognitive Overview</h1>
            <p>Read-only systemic view built from the current ACSM global analytics and CPS population in Play.</p>
          </div>
          <div className={styles.headerGrid}>
            <Field label="ACSM ID" value={config?.code || config?.id} />
            <Field label="Active CPS Population" value={`${activeCpsCount} / ${expectedCpsCount}`} />
            <Field label="Current System State" value={text(systemState?.state || reasoning?.systemState)} />
            <Field label="Last Update" value={dateText(lastUpdate)} />
          </div>
        </header>

        <section className={styles.kpiGrid}>
          <Kpi label="Global OEE" value={pct(globalOEE?.oee ?? globalOEE?.current ?? analytics?.oeeGlobal)} />
          <Kpi label="Active CPS" value={`${activeCpsCount} / ${expectedCpsCount}`} />
          <Kpi label="System Health" value={text(systemHealth)} />
          <Kpi label="Critical CPS" value={criticalCpsId ? formatCpsId(criticalCpsId) : DASH} />
          <Kpi label="System State" value={text(systemState?.state || reasoning?.systemState || risk)} />
        </section>

        <section className={styles.cognitionGrid}>
          <Kpi label="System Learning" value={text(learning?.state || learning?.learningState || learning?.pattern || analytics?.learningPattern)} />
          <Kpi label="Dominant Loss" value={text(reasoning?.dominantLoss || learning?.dominantLoss || analytics?.dominantLoss)} />
          <Kpi label="Predicted OEE" value={pct(predictedSystemOEE)} />
          <Kpi label="Recommendation" value={text(executiveRecommendation)} compact />
        </section>

        <Card title="System Interpretation">
          <ReadableText value={interpretation || 'No system interpretation available yet.'} />
        </Card>

        <div className={styles.twoColumnGrid}>
          <Card title="System Learning">
            <div className={styles.fieldGrid}>
              <Field label="Learning State" value={text(learning?.state || learning?.learningState)} />
              <Field label="Pattern" value={text(learning?.pattern || analytics?.learningPattern)} />
              <Field label="Trend" value={text(trend)} />
              <Field label="Risk" value={text(risk)} />
              <Field label="Confidence" value={num(confidence)} />
            </div>
            <div style={{ marginTop: 12 }}>
              <span className={styles.label}>Evidence</span>
              <ReadableText value={analytics?.systemEvidence || analytics?.systemEvidenceList || learning?.evidence} />
            </div>
          </Card>

          <Card title="System Reasoning">
            <div className={styles.fieldGrid}>
              <Field label="Dominant Loss" value={text(reasoning?.dominantLoss || analytics?.dominantLoss)} />
              <Field label="Critical CPS" value={criticalCpsId ? formatCpsId(criticalCpsId) : DASH} />
              <Field label="Causality" value={text(analytics?.systemCausality || reasoning?.causality)} />
              <Field label="Bottleneck" value={text(bottleneck?.cpsId || bottleneck)} />
              <Field label="Recommendation" value={text(recommendation)} />
            </div>
            <div style={{ marginTop: 12 }}>
              <span className={styles.label}>Explanation</span>
              <ReadableText value={reasoning?.explanation || analytics?.explanation} />
            </div>
          </Card>
        </div>

        <div className={styles.twoColumnGrid}>
          <Card title="Prediction">
            <div className={styles.fieldGrid}>
              <Field label="Predicted System OEE" value={pct(predictedSystemOEE)} />
              <Field label="Trend" value={text(forecast?.trend || analytics?.trend)} />
              <Field label="Confidence" value={num(confidence)} />
              <Field label="Risk" value={text(risk)} />
            </div>
          </Card>

          <Card title="System Coordination">
            <div className={styles.fieldGrid}>
              <Field label="Coordination Action" value={text(analytics?.coordinationAction || actionPlan?.action || actionPlan?.actionType)} />
              <Field label="Target CPS" value={text(actionPlan?.targetCPS || actionPlan?.targetCps || criticalCpsId)} />
              <Field label="Priority" value={text(actionPlan?.priority || analytics?.priority)} />
              <Field label="Expected Gain" value={pct(actionPlan?.expectedGain)} />
            </div>
            <div style={{ marginTop: 12 }}>
              <span className={styles.label}>Rationale</span>
              <ReadableText value={actionPlan?.rationale || reasoning?.rationale} />
            </div>
          </Card>
        </div>

        <Card title="CPS Contribution and Criticality">
          <ContributionTable rows={contributionRows} />
        </Card>

        <Card title="System Cognitive Memory">
          <SystemCognitiveMemory acsmId={config?.id || activeAcsm.id} />
        </Card>

        <SystemicHcmKnowledgePanel />

        <GenerativeAIInterpretationPanel
          level="level2"
          contextType="system"
          knowledgePackage={level2KnowledgePackage}
          language="en"
          outputType="summary"
          title="Generative AI Interpretation - System-Level Intelligence"
        />
      </div>
    </main>
  );
}

export default function AnalyticsSystemPage() {
  return (
    <Suspense fallback={<div className={styles.shell}>Loading system analytics dashboard...</div>}>
      <AnalyticsSystemContent />
    </Suspense>
  );
}
