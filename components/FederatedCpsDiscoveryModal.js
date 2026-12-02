'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FederatedDataAccessPanel } from './CpsServicesCatalog';

const RESOURCE_NAMES = Object.freeze({
  operational: 'Operational Data',
  cognitive: 'Cognitive Knowledge',
  'ppu-events': 'PPU Lifecycle Events',
  'hcm-episodes': 'HCM Episodes',
  'hcm-knowledge': 'HCM Knowledge',
});

function resourceDisplayName(resource) {
  const declaredName = typeof resource?.name === 'string' ? resource.name.trim() : '';
  return declaredName && declaredName !== resource?.id ? declaredName : RESOURCE_NAMES[resource?.id] || 'Unnamed resource';
}

export default function FederatedCpsDiscoveryModal({ open, onClose }) {
  const [keywords, setKeywords] = useState('');
  const [federationId, setFederationId] = useState('');
  const [federations, setFederations] = useState([]);
  const [status, setStatus] = useState('available');
  const [results, setResults] = useState([]);
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [adminCredential, setAdminCredential] = useState('');
  const [authState, setAuthState] = useState('idle');
  const [authError, setAuthError] = useState('');

  const checkAdminSession = useCallback(async () => {
    setAuthState('checking');
    try {
      const response = await fetch('/api/data-space/registration/session', { cache: 'no-store', credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      const authenticated = response.ok && body?.authenticated === true;
      setAdminAuthorized(authenticated);
      setAuthState(authenticated ? 'authenticated' : 'unauthenticated');
      return authenticated;
    } catch {
      setAdminAuthorized(false);
      setAuthState('unauthenticated');
      return false;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    checkAdminSession();
    fetch('/api/data-space/federated/search?status=all', { cache: 'no-store' })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (!cancelled && response.ok) setFederations(Array.isArray(body?.federations) ? body.federations : []);
      })
      .catch(() => { if (!cancelled) setFederations([]); });
    return () => { cancelled = true; };
  }, [checkAdminSession, open]);

  useEffect(() => {
    if (!open || !selectedAsset) return;
    setAuthError('');
    checkAdminSession();
  }, [checkAdminSession, open, selectedAsset]);

  const login = async (event) => {
    event.preventDefault();
    if (!adminCredential || authState === 'signing-in') return;
    setAuthState('signing-in'); setAuthError('');
    try {
      const response = await fetch('/api/data-space/registration/session', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: adminCredential }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.authenticated !== true) throw new Error(body?.error?.message || `Authentication was rejected (${response.status}).`);
      await checkAdminSession();
    } catch (loginError) {
      setAdminAuthorized(false); setAuthState('unauthenticated');
      setAuthError(loginError?.message || 'Administrator sign-in failed.');
    } finally {
      setAdminCredential('');
    }
  };

  const requireAuthentication = useCallback(() => {
    setAdminAuthorized(false);
    setAuthState('unauthenticated');
    setAuthError('Your administrator session has expired. Sign in again to continue.');
  }, []);

  const search = async (event) => {
    event.preventDefault();
    setState('loading'); setError(''); setSelectedAsset(null);
    try {
      const params = new URLSearchParams({ q: keywords.trim(), status });
      if (federationId) params.set('federationId', federationId);
      const response = await fetch(`/api/data-space/federated/search?${params}`, { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message || `Federated discovery failed (${response.status}).`);
      setResults(Array.isArray(body?.results) ? body.results : []);
      setState('success');
    } catch (requestError) {
      setResults([]); setState('error'); setError(requestError?.message || 'Federated discovery is unavailable.');
    }
  };

  if (!open) return null;

  return <div className="modal-overlay cps-services-overlay" role="presentation" onClick={onClose}>
    <div className="modal federated-discovery-modal" role="dialog" aria-modal="true" aria-labelledby="federated-cps-discovery-title" onClick={(event) => event.stopPropagation()}>
      <div className="cps-services-header">
        <div className="cps-services-title-group">
          <span className="play-cps-eyebrow">Federated Data Space</span>
          <h3 id="federated-cps-discovery-title" className="details-modal-title">Federated CPS Discovery</h3>
          <p>Search federated equipment without changing registrations or negotiating automatically.</p>
        </div>
        {selectedAsset ? <button type="button" className="modal-cancel-btn" onClick={() => setSelectedAsset(null)}>Back to Results</button> : null}
      </div>

      {!selectedAsset ? <>
        <form className="federated-discovery-form" onSubmit={search}>
          <label>Keywords<input value={keywords} onChange={(event) => setKeywords(event.target.value)} maxLength={200} placeholder="Name, slug, capability or equipment type" /></label>
          <label>Federation<select value={federationId} onChange={(event) => setFederationId(event.target.value)}><option value="">All Federations</option>{federations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="available">available</option><option value="active">active</option><option value="all">All statuses</option></select></label>
          <button type="submit" className="play-dashboard-btn federated-discovery-search" disabled={state === 'loading'}>{state === 'loading' ? 'Searching…' : 'Search'}</button>
        </form>
        <p className="cps-service-detail-message">Federation options are derived from the assets returned by the currently accessible Data Space catalog; no federation-list endpoint is defined by the current contract.</p>
        {state === 'error' ? <div className="play-api-error" role="alert">{error}</div> : null}
        {state === 'success' && !results.length ? <div className="play-api-message" role="status">No federated CPS matched this search.</div> : null}
        {results.length ? <div className="federated-discovery-results">
          {results.map((asset) => <article className="cps-service-card federated-discovery-card" key={asset.selectionId}>
            <div className="cps-service-card-heading federated-discovery-card-heading"><div><span>Equipment Name</span><h4>{asset.name}</h4></div><div className="federated-availability"><span>Availability Status</span><strong className="cps-service-status is-available">{asset.availability}</strong></div></div>
            <dl className="federated-discovery-summary">
              <div><dt>Equipment ID</dt><dd>{asset.equipmentSlug}</dd></div>
              <div><dt>Equipment Type</dt><dd>{asset.equipmentType || 'Not declared'}</dd></div>
              <div><dt>Organization</dt><dd className={!asset.organization ? 'is-not-declared' : undefined}>{asset.organization || 'Not declared'}</dd></div>
              <div><dt>Federation</dt><dd>{asset.federation?.name || asset.federation?.id || 'Not declared'}</dd></div>
              <div><dt>Capabilities</dt><dd className={!asset.capabilities?.length ? 'is-not-declared' : undefined}>{asset.capabilities?.length ? asset.capabilities.join(', ') : 'Not declared'}</dd></div>
              <div><dt>Published Resources</dt><dd>{asset.resources?.length ? asset.resources.map(resourceDisplayName).join(', ') : 'None published'}</dd></div>
            </dl>
            <details className="federated-technical-details">
              <summary>Technical Details</summary>
              <dl>
                <div><dt>Owner</dt><dd>{asset.participantId || 'Not declared'}</dd></div>
                <div><dt>Asset ID</dt><dd>{asset.assetId || 'Not declared'}</dd></div>
                <div><dt>Sidecar Endpoint</dt><dd>{asset.sidecarEndpoint || 'Not declared'}</dd></div>
                <div><dt>Data URL</dt><dd>{asset.dataUrl || 'Not declared'}</dd></div>
                {asset.resources?.map((resource) => <div key={resource.id}><dt>{resourceDisplayName(resource)} Endpoint</dt><dd>{resource.url || 'Not declared'}</dd></div>)}
              </dl>
            </details>
            {asset.federatedAccessSupported
              ? <button type="button" className="desc-btn federated-discovery-open" onClick={() => setSelectedAsset(asset)}>Open Federated Access</button>
              : <p className="federated-discovery-readonly">Metadata only — federated access is not supported by this ACSM client.</p>}
          </article>)}
        </div> : null}
      </> : <section className="cps-service-detail federated-discovery-access">
        <div className="cps-service-detail-header"><div><span>Federated access</span><h4>{selectedAsset.name} — {selectedAsset.equipmentSlug}</h4></div></div>
        {authState === 'checking' ? <p className="cps-service-detail-message" role="status">Checking administrator session…</p> : null}
        {!adminAuthorized && authState !== 'checking' ? <form className="dataspace-admin-login" onSubmit={login}>
          <label>ACSM Administrative Credential<input type="password" value={adminCredential} onChange={(event) => setAdminCredential(event.target.value)} autoComplete="current-password" /></label>
          <button type="submit" className="desc-btn" disabled={!adminCredential || authState === 'signing-in'}>{authState === 'signing-in' ? 'Signing In…' : 'Sign In as Administrator'}</button>
          <p className="dataspace-publication-note">Administrator authentication is required for contract negotiation and federated data consumption.</p>
          {authError ? <p className="dataspace-publication-error" role="alert">{authError}</p> : null}
        </form> : null}
        {adminAuthorized ? <p className="cps-service-detail-message">Administrator Authenticated</p> : null}
        <FederatedDataAccessPanel
          cpsId={selectedAsset.equipmentSlug}
          adminAuthorized={adminAuthorized}
          initialAsset={selectedAsset}
          selectionId={selectedAsset.selectionId}
          onAuthenticationRequired={requireAuthentication}
        />
      </section>}

      <div className="modal-footer"><button type="button" className="modal-cancel-btn" onClick={onClose}>Close</button></div>
    </div>
  </div>;
}
