'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './page.module.css';

const CPS_OPTIONS = [
  { id: 'cpslai1', label: 'CPS-LAI-01 · AVM-1B' },
  { id: 'cpslai2', label: 'CPS-LAI-02 · Joining Station' },
  { id: 'cpslai3', label: 'CPS-LAI-03 · Sorting Station' },
];

const ACTIONS = [
  { id: 'initialize-v1', label: 'Initialize V1', allowed: (phase) => phase === 'V1_REQUIRED' },
  { id: 'return-v2', label: 'Return with V2', allowed: (phase) => phase === 'V2_REQUIRED' },
  { id: 'return-v3', label: 'Return with V3', allowed: (phase) => phase === 'V3_REQUIRED' },
];

export default function EvolutionDemo() {
  const [cpsId, setCpsId] = useState('cpslai1');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const [decisions, setDecisions] = useState({});

  const viewHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/acsm/evolution-local-demo?cpsId=${encodeURIComponent(cpsId)}`, { cache: 'no-store' });
      const result = await response.json();
      setData(result);
      if (!response.ok) setError(result.code || result.status || 'LOCAL_DEMO_UNAVAILABLE');
    } catch (failure) {
      setData(null);
      setError(failure?.message || 'LOCAL_DEMO_UNAVAILABLE');
    } finally { setLoading(false); }
  }, [cpsId]);

  useEffect(() => { viewHistory(); }, [viewHistory]);

  const act = async (action) => {
    setPending(action);
    setError(null);
    try {
      const response = await fetch('/api/acsm/evolution-local-demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpsId, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.code || result.status || 'LOCAL_DEMO_ACTION_FAILED');
      setData(result.history);
    } catch (failure) {
      setError(failure?.message || 'LOCAL_DEMO_ACTION_FAILED');
      await viewHistory();
    } finally { setPending(null); }
  };

  const confirmEvolution = async (evolutionEventId) => {
    const decision = decisions[evolutionEventId] || 'RECONFIRMED';
    setPending(`confirm:${evolutionEventId}`);
    setError(null);
    try {
      const response = await fetch('/api/acsm/evolution-local-demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpsId, action: 'confirm-evolution', evolutionEventId, decision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.code || result.status || 'EVOLUTION_RECONFIRMATION_FAILED');
      setData(result.history);
    } catch (failure) {
      setError(failure?.message || 'EVOLUTION_RECONFIRMATION_FAILED');
    } finally { setPending(null); }
  };

  const enabled = data?.status === 'DEMO_ENABLED' && data?.demoOnly === true;
  const phase = data?.phase || 'V1_REQUIRED';
  const observations = Array.isArray(data?.observations) ? data.observations : [];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div><span className={styles.eyebrow}>ACSM · ISOLATED EXPERIMENT</span><h1>Evolution V1 / V2 / V3</h1></div>
        <span className={styles.localBadge}>LOCAL ONLY</span>
      </header>

      <section className={styles.notice} aria-label="Experimental boundary">
        <strong>DECLARATION SCENARIO — NOT PHYSICAL EVIDENCE</strong>
        <p>Synthetic cycle, profile and Return events only. This demonstration is disconnected from Plug, Play, Maintenance, Return, Unplug, governance, MQTT and physical CPS.</p>
        <p>Every result is stored in a dedicated local Evolution Store and AAS archive.</p>
      </section>

      <section className={styles.controlCard}>
        <label className={styles.selector}>Select CPS
          <select value={cpsId} onChange={(event) => setCpsId(event.target.value)}>
            {CPS_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <div className={styles.sequence} aria-label="Required sequence">
          <span className={phase !== 'V1_REQUIRED' ? styles.done : styles.active}>01 · V1 BASELINE</span>
          <i aria-hidden="true">→</i>
          <span>{phase === 'V3_REQUIRED' || phase === 'COMPLETE' ? <b>02 · V2 ADDED</b> : '02 · V2 ADDED'}</span>
          <i aria-hidden="true">→</i><span>03 · V3 REMOVED</span>
        </div>
        <div className={styles.actions}>
          {ACTIONS.map((action) => (
            <button key={action.id} type="button" onClick={() => act(action.id)}
              disabled={!enabled || !action.allowed(phase) || Boolean(pending)}>
              {pending === action.id ? 'Recording…' : action.label}
            </button>
          ))}
          <button type="button" className={styles.secondary} onClick={viewHistory} disabled={loading || Boolean(pending)}>
            {loading ? 'Loading…' : 'View Evolution History'}
          </button>
        </div>
        <div className={styles.status} aria-live="polite">
          <span>Demo state</span><strong>{enabled ? phase.replaceAll('_', ' ') : data?.status || 'Checking local access'}</strong>
          {data?.identity ? <small>Cycle {data.identity.plugCycleId} · Profile {data.identity.profileId}</small> : null}
        </div>
        {!enabled && !error ? <p className={styles.disabled}>Local demo is disabled by default. Enable the local-only server flag to use this page.</p> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section>

      <section className={styles.history} aria-label="Persisted Evolution history">
        <div className={styles.sectionHeading}><div><span>READ FROM DEMO STORE</span><h2>Evolution History</h2></div><span>{observations.length} persisted observations</span></div>
        {observations.length ? observations.map((observation, index) => (
          <article className={styles.observation} key={observation.evolutionEventId}>
            <div className={styles.observationTitle}>
              <span className={styles.order}>0{index + 1}</span>
              <div><h3>{observation.aasReference?.revision === '1' ? 'V1' : `V${observation.aasReference?.revision || '—'}`}
                <small>{observation.observationType || 'PLUG'} observation</small></h3>
                <code>{observation.evolutionEventId}</code></div>
              <strong className={styles.result}>{observation.status === 'BASELINE' ? 'BASELINE' :
                `${observation.status} / ${(observation.differences || []).map((change) => change.type).join(' + ') || 'NO DIFFERENCE'}`}</strong>
            </div>
            <dl>
              <div><dt>Functional change</dt><dd>{observation.status === 'BASELINE' ? 'BASELINE' : (observation.differences || []).map((change) => `${change.type}: ${change.name || change.identity || 'declared function'}`).join(' · ') || 'No difference recorded'}</dd></div>
              <div><dt>AAS document SHA-256</dt><dd><code>{observation.aasReference?.contentHash || 'Not recorded'}</code></dd></div>
              <div><dt>AAS reference</dt><dd><code>{observation.aasReference?.referenceId || 'Not recorded'}</code></dd></div>
              <div><dt>Return event</dt><dd><code>{observation.triggerEventId || 'Synthetic Plug baseline'}</code></dd></div>
              <div><dt>Originating Plug / profile</dt><dd><code>{observation.originatingPlugEventId || data?.identity?.plugEventId} · {observation.profileId || data?.identity?.profileId}</code></dd></div>
              <div><dt>Provenance</dt><dd>{observation.provenance?.sourceClassification || 'LOCAL_SYNTHETIC_DEMO_ONLY'} · {observation.provenance?.scenarioType || 'experimental declaration scenario'} · no physical implementation evidence</dd></div>
            </dl>
            {data?.reconfirmationEnabled ? (
              <div className={styles.reconfirmation}>
                <span>Evolution Reconfirmation · separate from Governance Approval</span>
                {(data.reconfirmations?.[observation.evolutionEventId] || []).map((record) => (
                  <p key={record.recordId}><strong>{record.decision}</strong> · {record.author?.id} (unauthenticated demo) · {record.recordedAt}</p>
                ))}
                <label>Human demo decision
                  <select value={decisions[observation.evolutionEventId] || 'RECONFIRMED'}
                    onChange={(event) => setDecisions((current) => ({ ...current, [observation.evolutionEventId]: event.target.value }))}>
                    <option value="RECONFIRMED">RECONFIRMED</option><option value="NOT_RECONFIRMED">NOT_RECONFIRMED</option>
                  </select>
                </label>
                <button type="button" onClick={() => confirmEvolution(observation.evolutionEventId)}
                  disabled={Boolean(pending) || (data.reconfirmations?.[observation.evolutionEventId] || []).length > 0}>
                  {pending === `confirm:${observation.evolutionEventId}` ? 'Recording…' : 'Confirm Evolution'}
                </button>
              </div>
            ) : null}
          </article>
        )) : <p className={styles.empty}>No persisted observations for this CPS yet. Start with Initialize V1.</p>}
      </section>
      <footer className={styles.footer}>A demonstration record is not a governance decision, authorization to Play, or evidence of equipment change.</footer>
    </main>
  );
}
