'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';
import styles from './CPSDashboard.module.css';

const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

const finiteNumber = (...values) => {
  const value = firstPresent(...values);
  if (value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const formatOee = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1
    ? `${(number * 100).toFixed(1)}%`
    : 'Not available';
};

const label = (value) => String(value || 'not available').replace(/_/g, ' ');

const hasCurrentContext = (context) =>
  Boolean(
    context.operationalState ||
    context.dominantLoss ||
    context.oee !== null ||
    context.trend ||
    context.learningPattern
  );

const timestamp = (analytics) => {
  const explicit = firstPresent(analytics?.timestamp, analytics?.generatedAt, analytics?.lastUpdate);
  if (explicit && !Number.isNaN(Date.parse(explicit))) return new Date(explicit).toISOString();
  const numeric = Number(analytics?.ts);
  if (Number.isFinite(numeric)) {
    const date = new Date(numeric);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date().toISOString();
};

const currentRetrievalContext = ({ cpsId, analytics, operationalState }) => ({
  cpsId,
  operationalState: firstPresent(
    operationalState,
    analytics?.reasoning?.physicalOperationalState,
    analytics?.operationalState,
    analytics?.state
  ),
  dominantLoss: firstPresent(
    analytics?.reasoning?.dominantLoss,
    analytics?.dominantLoss
  ),
  oee: finiteNumber(
    analytics?.oee?.oee,
    analytics?.oee?.value,
    analytics?.oee?.current,
    analytics?.statistics?.oee_mean
  ),
  trend: firstPresent(
    analytics?.learning?.metrics?.oee?.trend,
    analytics?.learning?.trend,
    analytics?.prediction?.trend,
    analytics?.trend
  ),
  learningPattern: firstPresent(
    analytics?.learning?.dominantPattern,
    analytics?.learning?.learningPattern,
    analytics?.learning?.pattern,
    analytics?.learningPattern
  ),
  before: timestamp(analytics),
  currentEpisodeId: firstPresent(analytics?.episodeId, analytics?.hcmEpisodeId),
});

export default function HCMExperienceRetrievalPanel({
  cpsId,
  analytics = {},
  operationalState,
  currentContextAvailable,
}) {
  const [state, setState] = useState({ loading: false, error: '', experiences: [] });
  const context = useMemo(
    () => currentRetrievalContext({ cpsId, analytics, operationalState }),
    [analytics, cpsId, operationalState]
  );
  const canEvaluateSimilarity = currentContextAvailable ?? hasCurrentContext(context);
  const query = useMemo(() => {
    const params = new URLSearchParams({ cpsId: context.cpsId, before: context.before, limit: '3' });
    const comparisonKeys = canEvaluateSimilarity
      ? ['operationalState', 'dominantLoss', 'oee', 'trend', 'learningPattern']
      : [];
    for (const key of [...comparisonKeys, 'currentEpisodeId']) {
      if (context[key] !== undefined && context[key] !== null && context[key] !== '') {
        params.set(key, String(context[key]));
      }
    }
    return params.toString();
  }, [canEvaluateSimilarity, context]);

  useEffect(() => {
    if (String(cpsId || '').toLowerCase() !== 'cpslai1') return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: '' }));
    fetch(`/api/hcm/experiences?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || 'Experience Retrieval failed.');
        return body;
      })
      .then((body) => setState({
        loading: false,
        error: '',
        experiences: Array.isArray(body?.experiences) ? body.experiences : [],
      }))
      .catch((error) => {
        if (error?.name !== 'AbortError') {
          setState({ loading: false, error: error?.message || 'Experience Retrieval failed.', experiences: [] });
        }
      });
    return () => controller.abort();
  }, [cpsId, query]);

  if (String(cpsId || '').toLowerCase() !== 'cpslai1') return null;

  return (
    <section className={`${styles.section} ${styles.sectionFull}`} aria-label="Historical Experience Retrieval">
      <div className={styles.sectionTitle}>
        <History size={18} />
        <h2>Historical Experience</h2>
      </div>
      <p className={styles.experienceNotice}>
        Read-only HCM context. Historical records do not replace the current Recommendation and do not prove causality.
      </p>
      {!canEvaluateSimilarity ? (
        <div className={styles.experienceAwaiting}>Awaiting current CPS cognitive context</div>
      ) : null}
      {state.loading ? <div className={styles.empty}>Searching prior operational episodes...</div> : null}
      {state.error ? <div className={styles.empty}>Historical Experience unavailable: {state.error}</div> : null}
      {!state.loading && !state.error && state.experiences.length === 0 ? (
        <div className={styles.empty}>No eligible prior operational experience was found.</div>
      ) : null}
      {state.experiences.length > 0 ? (
        <div className={styles.experienceList}>
          {state.experiences.map((experience) => (
            <article className={styles.experienceCard} key={experience.episodeId}>
              <div className={styles.experienceHeader}>
                <strong>{experience.episodeId}</strong>
                <span>
                  {experience.similarity?.status === 'evaluated'
                    ? `Similarity ${experience.similarity.score}/100`
                    : 'Historical record · similarity pending'}
                </span>
              </div>
              <div className={styles.experienceMeta}>
                <span>Knowledge: {experience.knowledgeId}</span>
                <span>Origin: {experience.origin?.source} · {experience.origin?.knowledgeTimestamp}</span>
                <span>Historical OEE: {formatOee(experience.historicalContext?.oee)}</span>
                <span>Evidence quality: {experience.evidenceQuality?.score ?? 0}/100</span>
              </div>
              <div className={styles.experienceRecommendation}>
                <span>Historical Recommendation</span>
                <p>{experience.historicalRecommendation || 'Not recorded.'}</p>
              </div>
              <div className={styles.experienceExplanation}>
                {experience.similarity?.status === 'evaluated' ? (
                  <span>Matched: {experience.similarity?.matchedCriteria?.map(label).join(', ') || 'none'}</span>
                ) : (
                  <span>Historical experience recovered; comparison will start when current cognitive data is available.</span>
                )}
                <span>Unavailable: {experience.similarity?.unavailableCriteria?.map(label).join(', ') || 'none'}</span>
                {experience.evidenceQuality?.warnings?.length ? (
                  <span className={styles.experienceWarning}>
                    Quality warnings: {experience.evidenceQuality.warnings.map(label).join(', ')}
                  </span>
                ) : null}
              </div>
              {experience.effectiveness ? (
                <div className={styles.experienceEffectiveness}>
                  Recorded classification: <strong>{label(experience.effectiveness.result)}</strong>. Causal claim: no.
                  {!experience.effectiveness.trustedForScoring ? ' This evaluation was excluded from scoring.' : ''}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
