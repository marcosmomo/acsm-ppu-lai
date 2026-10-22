'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { decisionRecommendationText } from '../lib/hcm/decisionSupportRecommendations.mjs';
import styles from './CPSDashboard.module.css';

const first = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const finite = (...values) => {
  const value = first(...values);
  const number = Number(value);
  return value === undefined || !Number.isFinite(number) ? null : number;
};
const label = (value) => String(value || 'not available').replace(/_/g, ' ');
const recommendationObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const fieldValue = (value, fallback = 'Not provided') => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'object') return String(value);
  try { return JSON.stringify(value); } catch { return fallback; }
};

const contextFor = ({ cpsId, analytics, operationalState, fallbackTimestamp }) => ({
  cpsId,
  operationalState: first(operationalState, analytics?.reasoning?.physicalOperationalState, analytics?.operationalState),
  dominantLoss: first(analytics?.reasoning?.dominantLoss, analytics?.dominantLoss),
  oee: finite(analytics?.oee?.oee, analytics?.oee?.value, analytics?.statistics?.oee_mean),
  trend: first(analytics?.learning?.metrics?.oee?.trend, analytics?.learning?.trend, analytics?.prediction?.trend),
  learningPattern: first(analytics?.learning?.dominantPattern, analytics?.learning?.learningPattern),
  currentEpisodeId: first(analytics?.episodeId, analytics?.hcmEpisodeId),
  before: first(analytics?.timestamp, analytics?.generatedAt, analytics?.lastUpdate, fallbackTimestamp),
});

export default function DecisionSupportRecommendationsPanel({ cpsId, analytics = {}, operationalState, currentContextAvailable }) {
  const [state, setState] = useState({ loading: false, error: '', result: null });
  const fallbackTimestampRef = useRef(new Date().toISOString());
  const requestRef = useRef(0);
  const context = useMemo(
    () => contextFor({ cpsId, analytics, operationalState, fallbackTimestamp: fallbackTimestampRef.current }),
    [analytics, cpsId, operationalState]
  );
  const query = useMemo(() => {
    const params = new URLSearchParams({
      cpsId: context.cpsId,
      before: context.before,
      limit: '3',
      currentContextAvailable: String(Boolean(currentContextAvailable)),
    });
    if (currentContextAvailable) {
      ['operationalState', 'dominantLoss', 'oee', 'trend', 'learningPattern'].forEach((key) => {
        if (context[key] !== undefined && context[key] !== null && context[key] !== '') params.set(key, String(context[key]));
      });
    }
    if (context.currentEpisodeId) params.set('currentEpisodeId', context.currentEpisodeId);
    if (analytics?.recommendation !== undefined) params.set('originalRecommendation', JSON.stringify(analytics.recommendation));
    const alternatives = first(analytics?.recommendation?.alternatives, analytics?.alternativeRecommendations);
    if (Array.isArray(alternatives)) params.set('cognitiveAlternatives', JSON.stringify(alternatives));
    const originalTimestamp = first(
      analytics?.recommendation?.timestamp,
      analytics?.recommendationLastUpdate,
      analytics?.timestamp,
      analytics?.generatedAt,
      analytics?.lastUpdate
    );
    if (originalTimestamp) params.set('originalTimestamp', String(originalTimestamp));
    return params.toString();
  }, [analytics, context, currentContextAvailable]);

  useEffect(() => {
    if (String(cpsId || '').toLowerCase() !== 'cpslai1') return undefined;
    const controller = new AbortController();
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setState((current) => ({ ...current, loading: true, error: '' }));
    fetch(`/api/hcm/decision-support?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || 'Decision Support Recommendations failed.');
        return body?.decisionSupport ?? null;
      })
      .then((result) => {
        if (requestRef.current === requestId) setState({ loading: false, error: '', result });
      })
      .catch((error) => {
        if (error?.name !== 'AbortError' && requestRef.current === requestId) {
          setState({ loading: false, error: error?.message || 'Decision Support Recommendations failed.', result: null });
        }
      });
    return () => {
      controller.abort();
      if (requestRef.current === requestId) requestRef.current += 1;
    };
  }, [cpsId, query]);

  if (String(cpsId || '').toLowerCase() !== 'cpslai1') return null;
  const result = state.result;
  const primary = recommendationObject(result?.primaryRecommendation?.recommendation);

  return (
    <section className={`${styles.section} ${styles.sectionFull}`} aria-label="Decision Support Recommendations">
      <div className={styles.sectionTitle}><Lightbulb size={18} /><h2>Decision Support Recommendations</h2></div>
      <p className={styles.experienceNotice}>Unified, read-only cognitive and HCM evidence for human evaluation.</p>
      {!currentContextAvailable ? <div className={styles.experienceAwaiting}>Current cognitive context unavailable. Historical records remain references only.</div> : null}
      {state.loading ? <div className={styles.empty}>Loading decision support evidence...</div> : null}
      {state.error ? <div className={styles.empty}>Decision support unavailable: {state.error}</div> : null}
      {result ? (
        <div className={styles.decisionSupportStack}>
          <section className={styles.decisionSupportPrimary}>
            <h3>Primary Recommendation</h3>
            <p>{result.primaryRecommendation?.text || 'No current Recommendation available'}</p>
            <dl>
              <div><dt>Origin</dt><dd>Cognitive Layer</dd></div>
              <div><dt>Timestamp</dt><dd>{result.primaryRecommendation?.provenance?.timestamp || 'Not available'}</dd></div>
              <div><dt>Recommended action</dt><dd>{fieldValue(primary.recommendedAction ?? primary.action)}</dd></div>
              <div><dt>Priority</dt><dd>{fieldValue(primary.priority)}</dd></div>
              <div><dt>Rationale</dt><dd>{fieldValue(primary.rationale)}</dd></div>
              <div><dt>Requires governance</dt><dd>{fieldValue(primary.requiresGovernance)}</dd></div>
              <div><dt>Execution</dt><dd>{fieldValue(primary.execution)}</dd></div>
              <div><dt>Evidence references</dt><dd>{fieldValue(primary.evidence)}</dd></div>
            </dl>
          </section>

          <section className={styles.decisionSupportGroup}>
            <h3>Alternatives for Operator Evaluation</h3>
            {result.alternatives?.length ? result.alternatives.map((alternative) => (
              <article className={styles.decisionSupportAlternative} key={`${alternative.provenance?.source}-${alternative.text}`}>
                <strong>{alternative.text}</strong>
                <span>Origin: {label(alternative.provenance?.source)}</span>
                <span>Justification: {alternative.justification || 'Explicit source data; no additional inference.'}</span>
              </article>
            )) : <div className={styles.empty}>No additional evidence-supported alternatives available</div>}
          </section>

          <section className={styles.decisionSupportGroup}>
            <h3>Historical Evidence</h3>
            {result.historicalEvidence?.length ? result.historicalEvidence.map((evidence) => (
              <article className={styles.decisionSupportHistory} key={evidence.episodeId}>
                <div className={styles.experienceHeader}>
                  <strong>{evidence.episodeId}</strong><span>{evidence.eligibilityClassification}</span>
                </div>
                <dl>
                  <div><dt>Knowledge ID</dt><dd>{evidence.knowledgeId || 'Not available'}</dd></div>
                  <div><dt>Contextual similarity</dt><dd>{evidence.similarity?.status === 'evaluated' ? `${evidence.similarity.score}/100` : 'Not evaluated'}</dd></div>
                  <div><dt>Retrieval quality</dt><dd>{Number.isFinite(evidence.retrievalEvidenceQuality?.score) ? `${evidence.retrievalEvidenceQuality.score}/100` : 'Not available'}</dd></div>
                  <div><dt>B.2a evidence quality</dt><dd>{label(evidence.qualificationEvidenceQuality?.status)}</dd></div>
                </dl>
                <div className={styles.experienceRecommendation}><span>Historical Recommendation — prior knowledge</span><p>{decisionRecommendationText(evidence.historicalRecommendation) || 'Not recorded.'}</p></div>
                <p className={styles.decisionSupportCodes}>Reason codes: {evidence.reasonCodes?.join(', ') || 'Not available'}</p>
              </article>
            )) : <div className={styles.empty}>No eligible prior operational experience was found.</div>}
          </section>

          <section className={styles.decisionSupportGovernance}>
            <h3>Governance and Human Decision</h3>
            <strong>Decision support only · Human evaluation required</strong>
            <span>No action executed · No PPU authorization granted</span>
          </section>
        </div>
      ) : null}
    </section>
  );
}
