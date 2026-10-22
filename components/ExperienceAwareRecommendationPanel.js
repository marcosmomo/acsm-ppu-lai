'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import {
  beginExperienceAwareRequest,
  isCurrentExperienceAwareRequest,
  recommendationText,
  rejectExperienceAwareRequest,
  resolveExperienceAwareRequest,
} from '../lib/hcm/experienceAwarePresentation.mjs';
import styles from './CPSDashboard.module.css';

const firstPresent = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const finiteNumber = (...values) => {
  const value = firstPresent(...values);
  const number = Number(value);
  return value === undefined || !Number.isFinite(number) ? null : number;
};
const display = (value, fallback = 'Not available') => {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value).replace(/_/g, ' ');
};
const timestamp = (analytics, fallbackTimestamp) => {
  const value = firstPresent(analytics?.timestamp, analytics?.generatedAt, analytics?.lastUpdate);
  return value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : fallbackTimestamp;
};

const contextFor = ({ cpsId, analytics, operationalState, fallbackTimestamp }) => ({
  cpsId,
  operationalState: firstPresent(operationalState, analytics?.reasoning?.physicalOperationalState, analytics?.operationalState),
  dominantLoss: firstPresent(analytics?.reasoning?.dominantLoss, analytics?.dominantLoss),
  oee: finiteNumber(analytics?.oee?.oee, analytics?.oee?.value, analytics?.statistics?.oee_mean),
  trend: firstPresent(analytics?.learning?.metrics?.oee?.trend, analytics?.learning?.trend, analytics?.prediction?.trend),
  learningPattern: firstPresent(analytics?.learning?.dominantPattern, analytics?.learning?.learningPattern),
  currentEpisodeId: firstPresent(analytics?.episodeId, analytics?.hcmEpisodeId),
  before: timestamp(analytics, fallbackTimestamp),
});

export default function ExperienceAwareRecommendationPanel({ cpsId, analytics = {}, operationalState, currentContextAvailable }) {
  const [state, setState] = useState({ loading: false, error: '', result: null });
  const fallbackTimestampRef = useRef(new Date().toISOString());
  const activeRequestIdRef = useRef(0);
  const context = useMemo(
    () => contextFor({ cpsId, analytics, operationalState, fallbackTimestamp: fallbackTimestampRef.current }),
    [analytics, cpsId, operationalState]
  );
  const query = useMemo(() => {
    const params = new URLSearchParams({ cpsId: context.cpsId, before: context.before, limit: '3' });
    if (currentContextAvailable) {
      for (const key of ['operationalState', 'dominantLoss', 'oee', 'trend', 'learningPattern']) {
        if (context[key] !== undefined && context[key] !== null && context[key] !== '') params.set(key, String(context[key]));
      }
    }
    if (context.currentEpisodeId) params.set('currentEpisodeId', context.currentEpisodeId);
    if (analytics?.recommendation !== undefined) params.set('originalRecommendation', JSON.stringify(analytics.recommendation));
    return params.toString();
  }, [analytics?.recommendation, context, currentContextAvailable]);

  useEffect(() => {
    if (String(cpsId || '').toLowerCase() !== 'cpslai1') return undefined;
    const controller = new AbortController();
    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    setState(beginExperienceAwareRequest());
    fetch(`/api/hcm/experience-aware-recommendation?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || 'Experience-Aware Recommendation failed.');
        return body?.experienceAwareRecommendation ?? null;
      })
      .then((result) => {
        if (isCurrentExperienceAwareRequest(requestId, activeRequestIdRef.current)) {
          setState(resolveExperienceAwareRequest(result));
        }
      })
      .catch((error) => {
        if (error?.name !== 'AbortError' && isCurrentExperienceAwareRequest(requestId, activeRequestIdRef.current)) {
          setState(rejectExperienceAwareRequest(error));
        }
      });
    return () => {
      controller.abort();
      if (isCurrentExperienceAwareRequest(requestId, activeRequestIdRef.current)) activeRequestIdRef.current += 1;
    };
  }, [cpsId, query]);

  if (String(cpsId || '').toLowerCase() !== 'cpslai1') return null;
  const result = state.result;
  const provenance = result?.provenance?.find((item) => result.matchedExperienceIds?.includes(item.episodeId)) ?? result?.provenance?.[0];

  return (
    <section className={`${styles.section} ${styles.sectionFull}`} aria-label="Experience-Aware Recommendation">
      <div className={styles.sectionTitle}><Lightbulb size={18} /><h2>Experience-Aware Recommendation</h2></div>
      <p className={styles.experienceNotice}>Informational enrichment only. The original Recommendation is preserved and no action was executed.</p>
      {state.loading ? <div className={styles.empty}>Evaluating historical context...</div> : null}
      {state.error ? <div className={styles.empty}>Experience-Aware Recommendation unavailable: {state.error}</div> : null}
      {result ? (
        <div className={styles.experienceCard}>
          <div className={styles.experienceAwareStatus}>
            <strong>{result.experienceAwareExplanation}</strong>
            <span>Contextual influence only · no action executed</span>
          </div>
          <div className={styles.experienceAwareRecommendations}>
            <div className={styles.experienceRecommendation}>
              <span>Original Recommendation</span>
              <p>{recommendationText(result.originalRecommendation)}</p>
            </div>
            <div className={styles.experienceRecommendation}>
              <span>Historical Recommendation</span>
              <p>{recommendationText(result.historicalRecommendation, 'Not available')}</p>
            </div>
          </div>
          <div className={styles.experienceAwareMetrics}>
            <div><span>Similarity</span><strong>{Number.isFinite(result.similarityScore) ? `${result.similarityScore}/100` : 'Not evaluated'}</strong></div>
            <div><span>Evidence Quality</span><strong>{Number.isFinite(result.evidenceQuality?.score) ? `${result.evidenceQuality.score}/100` : 'Not available'}</strong></div>
            <div><span>Historical Influence</span><strong>{display(result.historicalInfluenceStatus)}</strong></div>
            <div><span>Outcome Evidence Trusted</span><strong>{result.outcomeEvidenceTrusted ? 'Yes' : 'No'}</strong></div>
          </div>
          <div className={styles.experienceAwareOrigin}>
            <h3>Provenance</h3>
            <dl>
              <div><dt>Episode</dt><dd>{provenance?.episodeId ?? 'Not available'}</dd></div>
              <div><dt>Knowledge</dt><dd>{provenance?.knowledgeId ?? 'Not available'}</dd></div>
              <div><dt>Source</dt><dd>{provenance?.source ?? 'Not available'}</dd></div>
              <div><dt>Recorded outcome</dt><dd>{display(result.observedOutcome?.recordedClassification)}</dd></div>
            </dl>
          </div>
          {result.limitations?.length ? (
            <div className={styles.experienceAwareLimitations}>
              <h3>Limitations</h3>
              <ul>{result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
