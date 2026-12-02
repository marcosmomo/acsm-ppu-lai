'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AasFunctionalCapabilitiesPreview from './AasFunctionalCapabilitiesPreview';

export default function CpsFunctionalityPanel({ cps, open, onClose }) {
  const [evolution, setEvolution] = useState({ state: 'idle', projection: null });
  const [selectedEvolutionEventId, setSelectedEvolutionEventId] = useState(null);
  const [reconfirmation, setReconfirmation] = useState({ state: 'idle', demoAccessStatus: 'DISABLED', records: [], error: null });
  const [reconfirmationFormOpen, setReconfirmationFormOpen] = useState(false);
  const [reconfirmationDecision, setReconfirmationDecision] = useState('RECONFIRMED');
  const [reconfirmationNote, setReconfirmationNote] = useState('');
  const [reconfirmationSaving, setReconfirmationSaving] = useState(false);
  const profile = cps?.governanceProfile;
  const cycleKey = useMemo(() => [cps?.id, profile?.plugCycleId, profile?.profileId, profile?.plugEventId].join('|'),
    [cps?.id, profile?.plugCycleId, profile?.profileId, profile?.plugEventId]);

  useEffect(() => {
    setSelectedEvolutionEventId(null);
    setEvolution({ state: 'idle', projection: null });
  }, [cycleKey]);

  useEffect(() => {
    if (!open || !cps) return undefined;
    const controller = new AbortController();
    const identity = {
      cpsId: cps.id,
      plugCycleId: profile?.plugCycleId,
      profileId: profile?.profileId,
      plugEventId: profile?.plugEventId,
    };
    if (Object.values(identity).some((value) => !value)) {
      setEvolution({ state: 'unavailable', projection: null });
      return () => controller.abort();
    }
    setEvolution({ state: 'loading', projection: null });
    const query = new URLSearchParams({
      ...identity,
      ...(selectedEvolutionEventId ? { evolutionEventId: selectedEvolutionEventId } : {}),
    }).toString();
    fetch(`/api/acsm/evolution?${query}`, { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`HTTP_${response.status}`)))
      .then((projection) => {
        setEvolution({ state: 'ready', projection });
        if (!selectedEvolutionEventId && projection?.evolution?.evolutionEventId) {
          setSelectedEvolutionEventId(projection.evolution.evolutionEventId);
        }
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setEvolution({ state: 'unavailable', projection: null });
      });
    return () => controller.abort();
  }, [open, cps, profile?.plugCycleId, profile?.profileId, profile?.plugEventId, selectedEvolutionEventId]);

  const selectedEvolution = evolution.projection?.evolution;
  const selectedAasHash = selectedEvolution?.aasReference?.contentHash;
  const verifiedObservationAvailable = evolution.projection?.correlationStatus === 'CORRELATED' &&
    evolution.projection?.bindingStatus === 'BOUND' && Boolean(selectedEvolution?.evolutionEventId) &&
    /^[a-f0-9]{64}$/i.test(String(selectedAasHash || '')) &&
    ['BASELINE', 'NO_CHANGE', 'CHANGED', 'INDETERMINATE'].includes(selectedEvolution?.status);

  useEffect(() => {
    if (!open || !cps?.id || !verifiedObservationAvailable) {
      setReconfirmation({ state: 'idle', demoAccessStatus: 'DISABLED', records: [], error: null });
      setReconfirmationFormOpen(false);
      return undefined;
    }
    const controller = new AbortController();
    const query = new URLSearchParams({
      cpsId: cps.id,
      plugCycleId: profile?.plugCycleId,
      profileId: profile?.profileId,
      plugEventId: profile?.plugEventId,
      evolutionEventId: selectedEvolution.evolutionEventId,
      aasDocumentHash: selectedAasHash,
    }).toString();
    setReconfirmation({ state: 'loading', demoAccessStatus: 'CHECKING', records: [], error: null });
    fetch(`/api/acsm/evolution/reconfirmation?${query}`, { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : response.json().then((body) => ({ ...body, status: body?.status || 'FORBIDDEN' })))
      .then((result) => setReconfirmation({
        state: 'ready', demoAccessStatus: result?.demoAccessStatus || result?.status || 'DISABLED',
        records: Array.isArray(result?.records) ? result.records : [], error: result?.code || null,
      }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setReconfirmation({ state: 'unavailable', demoAccessStatus: 'DISABLED', records: [], error: 'RECONFIRMATION_READ_UNAVAILABLE' });
      });
    return () => controller.abort();
  }, [open, cps?.id, profile?.plugCycleId, profile?.profileId, profile?.plugEventId,
    selectedEvolution?.evolutionEventId, selectedAasHash, verifiedObservationAvailable]);

  const submitEvolutionReconfirmation = async (event) => {
    event.preventDefault();
    if (!verifiedObservationAvailable || reconfirmation.demoAccessStatus !== 'DEMO_ENABLED' || reconfirmationSaving) return;
    setReconfirmationSaving(true);
    setReconfirmation((current) => ({ ...current, error: null }));
    const identity = {
      cpsId: cps.id, plugCycleId: profile?.plugCycleId, profileId: profile?.profileId,
      plugEventId: profile?.plugEventId, evolutionEventId: selectedEvolution.evolutionEventId,
      aasDocumentHash: selectedAasHash,
    };
    const idempotencyKey = `local-demo:${profile?.profileId}:${selectedEvolution.evolutionEventId}:${selectedAasHash}`;
    try {
      const response = await fetch('/api/acsm/evolution/reconfirmation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...identity, decision: reconfirmationDecision, note: reconfirmationNote, idempotencyKey }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.code || 'RECONFIRMATION_WRITE_FAILED');
      setReconfirmation((current) => ({ ...current, records: current.records.some((item) => item.recordId === result.record?.recordId)
        ? current.records : [...current.records, result.record].filter(Boolean), error: null }));
      setReconfirmationFormOpen(false);
    } catch (error) {
      setReconfirmation((current) => ({ ...current, error: error?.message || 'RECONFIRMATION_WRITE_FAILED' }));
    } finally { setReconfirmationSaving(false); }
  };

  if (!open || !cps) return null;
  const functionalities = Array.isArray(cps?.aasFunctionalities) ? cps.aasFunctionalities : [];

  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div className="modal cps-functionality-modal" role="dialog" aria-modal="true" aria-labelledby="cps-functionality-title" onClick={(event) => event.stopPropagation()}>
        <div className="cps-functionality-header">
          <div>
            <span className="plug-asset-card-eyebrow">{cps?.id || 'CPS'}</span>
            <h3 id="cps-functionality-title" className="details-modal-title">CPS Functionality — {cps?.nome || cps?.displayName || cps?.id}</h3>
          </div>
          <span className="cps-functionality-declaration-badge">AAS declared</span>
        </div>

        <p className="cps-functionality-boundary">
          Declarations originate from the AAS Capabilities submodel. A declaration is not evidence of operational or physical validation.
        </p>

        <section className="cps-functionality-evolution" aria-label="Evolution read-only projection">
          <div className="cps-functionality-evolution-heading">
            <div><span>READ-ONLY</span><h4>Evolution</h4></div>
            <strong>{evolution.state === 'loading' ? 'Loading' :
              evolution.projection?.evolutionStatus === 'DISABLED' ? 'Disabled' :
              evolution.projection?.evolutionStatus || 'Not available'}</strong>
          </div>
          {evolution.state === 'ready' && evolution.projection?.correlationStatus === 'CORRELATED' ? (
            <AasFunctionalCapabilitiesPreview
              cpsId={String(cps.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^cpslai0+([123])$/, 'cpslai$1')}
              evolutionCycleProjection={evolution.projection}
              onEvolutionObservationSelect={setSelectedEvolutionEventId}
            />
          ) : (
            <p className="cps-functionality-evolution-empty">
              {evolution.projection?.evolutionStatus === 'DISABLED' ? 'Evolution disabled' : 'Evolution not available'}
            </p>
          )}
          {verifiedObservationAvailable ? (
            <section className="evolution-reconfirmation" aria-label="Evolution Reconfirmation demo">
              <div className="evolution-reconfirmation-heading">
                <div><strong>Evolution Reconfirmation</strong><span>Separate from Governance Approval</span></div>
                <small>LOCAL DEMO · UNAUTHENTICATED</small>
              </div>
              {reconfirmation.records.map((record) => (
                <div className="evolution-reconfirmation-record" key={record.recordId}>
                  <strong>{record.decision}</strong><span>{record.recordedAt}</span>
                  <code>{record.evolutionEventId} · {record.profileId} · {record.plugCycleId}</code>
                  <code>AAS SHA-256 {record.aasDocumentHash}</code>
                  <small>{record.author?.id} — {record.author?.authenticated === false ? 'not authenticated (demo identity)' : 'identity status unavailable'}</small>
                </div>
              ))}
              {reconfirmation.demoAccessStatus === 'DEMO_ENABLED' ? (
                <>
                  <p className="evolution-reconfirmation-identity">Fixed author: <code>human-operator</code> (not authenticated; demo only).</p>
                  {!reconfirmationFormOpen ? (
                    <button type="button" className="evolution-reconfirmation-button" onClick={() => setReconfirmationFormOpen(true)}>
                      Confirm Evolution
                    </button>
                  ) : (
                    <form className="evolution-reconfirmation-form" onSubmit={submitEvolutionReconfirmation}>
                      <label>Decision<select value={reconfirmationDecision} onChange={(event) => setReconfirmationDecision(event.target.value)}>
                        <option value="RECONFIRMED">RECONFIRMED</option>
                        <option value="NOT_RECONFIRMED">NOT_RECONFIRMED</option>
                      </select></label>
                      <label>Observation (optional)<textarea maxLength={2000} value={reconfirmationNote} onChange={(event) => setReconfirmationNote(event.target.value)} /></label>
                      {reconfirmation.error ? <p role="alert">{reconfirmation.error}</p> : null}
                      <div><button type="submit" disabled={reconfirmationSaving}>{reconfirmationSaving ? 'Recording…' : 'Record decision'}</button>
                        <button type="button" onClick={() => setReconfirmationFormOpen(false)} disabled={reconfirmationSaving}>Cancel</button></div>
                    </form>
                  )}
                </>
              ) : (
                <p className="evolution-reconfirmation-disabled">{reconfirmation.state === 'loading' ? 'Checking local demo availability…' : 'Human confirmation is disabled outside the explicitly enabled local demo.'}</p>
              )}
            </section>
          ) : null}
        </section>

        {functionalities.length ? (
          <div className="cps-functionality-grid">
            {functionalities.map((functionality) => (
              <article className="cps-functionality-card" key={functionality.aasReference || functionality.id}>
                <div className="cps-functionality-card-heading">
                  <h4>{functionality.name}</h4>
                  <span>{functionality.declarationState || 'DECLARED_ONLY'}</span>
                </div>
                {functionality.description ? <p>{functionality.description}</p> : null}
                <dl>
                  <div><dt>AAS reference</dt><dd><code>{functionality.aasReference}</code></dd></div>
                  <div><dt>Source submodel</dt><dd>{functionality.sourceSubmodel} <code>{functionality.sourceSubmodelId}</code></dd></div>
                  <div><dt>Operational validation</dt><dd>{functionality.operationalValidation || 'NOT_OPERATIONALLY_VALIDATED'}</dd></div>
                  {functionality.declaredStatus ? <div><dt>Declared status</dt><dd>{functionality.declaredStatus}</dd></div> : null}
                  <div>
                    <dt>ECLASS / IEC 61360 semantics</dt>
                    <dd>{functionality.semanticReferences?.length ? functionality.semanticReferences.join(', ') : 'Not declared in AAS'}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <div className="cps-functionality-empty">No functionalities declared in AAS</div>
        )}

        <div className="modal-footer"><button className="modal-cancel-btn" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
