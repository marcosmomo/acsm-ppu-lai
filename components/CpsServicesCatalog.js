'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeCpsId } from '../lib/acsm/config';
import { buildCpsServiceCatalog } from '../lib/acsm/cpsServiceCatalog.mjs';
import DataResourcePublicationPanel from './DataResourcePublicationPanel';

const STATUS_LABEL = Object.freeze({ AVAILABLE: 'Available', UNAVAILABLE: 'Unavailable', NO_DATA: 'No Data' });
const PUBLICATION_STATUS_LABEL = Object.freeze({
  NOT_PUBLISHED: 'Not Published',
  CONFIGURATION_INCOMPLETE: 'Configuration Incomplete',
  READY_TO_PUBLISH: 'Ready to Publish',
  REGISTERED_IN_CATALOG: 'Partial Registration',
  M2M_ACCESS_CONFIGURED: 'Registration Successful',
  PUBLICATION_FAILED: 'Registration Failed',
  STATUS_UNAVAILABLE: 'Status Unavailable',
});
const safeDate = (value) => {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
};

function serviceDetails(service, cps, telemetry, history) {
  if (service.id === 'description') {
    return {
      'CPS ID': cps?.id || cps?.cpsId || service.cpsId,
      Name: cps?.nome || cps?.displayName || cps?.assetName || null,
      Description: cps?.aasDescription || cps?.description || null,
      Manufacturer: cps?.manufacturer || null,
      'Asset type': cps?.assetType || null,
      'AAS ID': cps?.aasMetadata?.id || null,
    };
  }
  if (service.id === 'data') {
    return {
      cpsId: service.cpsId,
      timestamp: telemetry?.timestamp || telemetry?.ts || null,
      data: telemetry?.data && typeof telemetry.data === 'object' ? telemetry.data : null,
      communication: telemetry?.communication ? {
        connected: telemetry.communication.connected ?? null,
        dataFresh: telemetry.communication.dataFresh ?? null,
        dataAgeMs: telemetry.communication.dataAgeMs ?? null,
      } : null,
      evidenceStatus: telemetry?.evidence?.evidenceStatus || telemetry?.evidenceStatus || null,
    };
  }
  if (service.id === 'history') return { cpsId: service.cpsId, source: 'Persisted Plug Phase log', events: history };
  if (service.id === 'oee') {
    const oee = cps?.oee || {};
    return {
      cpsId: service.cpsId,
      availability: oee.availability ?? null,
      performance: oee.performance ?? null,
      quality: oee.quality ?? null,
      oee: oee.oee ?? oee.value ?? oee.current ?? null,
      timestamp: oee.lastUpdate || oee.timestamp || oee.ts || null,
      sourceStatus: oee.sourceStatus || oee.evidenceStatus || null,
    };
  }
  if (service.id === 'health') {
    const health = cps?.health || {};
    return {
      cpsId: service.cpsId,
      score: health.score ?? health.healthScore ?? null,
      label: health.label || health.healthLabel || health.state || null,
      healthType: health.healthType || null,
      timestamp: health.lastUpdate || health.timestamp || health.ts || null,
      evidenceStatus: health.evidence?.evidenceStatus || health.evidenceStatus || null,
      communication: health.communication ? {
        connected: health.communication.connected ?? null,
        dataFresh: health.communication.dataFresh ?? null,
        dataAgeMs: health.communication.dataAgeMs ?? null,
      } : null,
    };
  }
  if (service.id === 'datasheet') return { status: 'No datasheet document is currently associated with this AAS.' };
  return { status: 'The ACSM Data Space API requires its existing server-verified authorization. No browser token is requested or exposed.' };
}

function ReadOnlyJson({ label, value }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(value, null, 2)); setCopied(true); }
    catch { setCopied(false); }
  };
  return <div className="federated-json-view">
    <div><strong>{label}</strong><button type="button" className="modal-cancel-btn" onClick={copy}>{copied ? 'JSON Copied' : 'Copy JSON'}</button></div>
    <pre aria-label={`${label} JSON`}>{JSON.stringify(value, null, 2)}</pre>
  </div>;
}

export function FederatedDataAccessPanel({
  cpsId,
  adminAuthorized,
  initialAsset = null,
  selectionId = '',
  onAuthenticationRequired = null,
}) {
  const isSystemAsset = cpsId === 'acsm-ppu-lai';
  const [asset, setAsset] = useState(null);
  const [registration, setRegistration] = useState('Unknown');
  const [contract, setContract] = useState({ status: 'not-negotiated' });
  const [access, setAccess] = useState('Unavailable');
  const [aas, setAas] = useState(null);
  const [data, setData] = useState(null);
  const [offer, setOffer] = useState(null);
  const [offerError, setOfferError] = useState('');
  const [selectedResourceIds, setSelectedResourceIds] = useState([]);
  const [purpose, setPurpose] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [consumerIdentity, setConsumerIdentity] = useState('acsm-ppu-lai');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const publishedResources = offer?.resources?.length ? offer.resources : (asset?.resources || []);
  const purposeRequired = offer?.directives?.purposeBinding === true;
  const negotiationReady = Boolean(asset && offer && selectedResourceIds.length && accepted && (!purposeRequired || purpose.trim()));

  useEffect(() => {
    setAsset(initialAsset); setRegistration(initialAsset ? 'Registered' : 'Unknown'); setContract({ status: 'not-negotiated' });
    setAccess('Unavailable'); setAas(null); setData(null); setError(''); setOffer(null); setOfferError('');
    setSelectedResourceIds([]); setPurpose(''); setAccepted(false); setConsumerIdentity('acsm-ppu-lai');
  }, [cpsId, initialAsset]);

  useEffect(() => {
    if (!initialAsset?.assetId) return;
    let cancelled = false;
    setBusy('offer'); setOfferError('');
    fetch(`/api/data-space/federated/offer?assetId=${encodeURIComponent(initialAsset.assetId)}`, { cache: 'no-store' })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (cancelled) return;
        if (!response.ok || !body?.offer) throw new Error(body?.error?.message || 'Contract offer is unavailable.');
        setOffer(body.offer); setSelectedResourceIds([]); setAccepted(false);
      })
      .catch((requestError) => { if (!cancelled) setOfferError(requestError?.message || 'Contract offer is unavailable.'); })
      .finally(() => { if (!cancelled) setBusy(''); });
    return () => { cancelled = true; };
  }, [initialAsset]);

  useEffect(() => {
    if (!initialAsset || !selectionId || !adminAuthorized) return;
    let cancelled = false;
    const params = new URLSearchParams({ cpsId, selectionId, consumerIdentity });
    fetch(`/api/data-space/federated/contract?${params}`, { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (cancelled) return;
        if (!response.ok) {
          if (body?.error?.code === 'ADMIN_SESSION_REQUIRED') onAuthenticationRequired?.();
          if (body?.error?.code === 'REGISTRATION_NO_LONGER_AVAILABLE') setRegistration('Registration no longer available');
          throw new Error(body?.error?.message || `Contract status failed (${response.status}).`);
        }
        setContract(body.contract || { status: 'not-negotiated' });
      })
      .catch((requestError) => { if (!cancelled) setError(requestError?.message || 'Contract status is unavailable.'); });
    return () => { cancelled = true; };
  }, [adminAuthorized, consumerIdentity, cpsId, initialAsset, onAuthenticationRequired, selectionId]);

  const discover = async () => {
    setBusy('discover'); setError('');
    try {
      const response = await fetch(`/api/data-space/federated/discover?cpsId=${encodeURIComponent(cpsId)}`, { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message || `Discovery failed (${response.status}).`);
      setAsset(body.asset || null); setRegistration(body.registered ? 'Registered' : 'Not Registered');
    } catch (requestError) { setRegistration('Unknown'); setError(requestError?.message || 'Discovery is unavailable.'); }
    finally { setBusy(''); }
  };

  const refreshContract = async () => {
    if (!adminAuthorized) return;
    setBusy('contract'); setError('');
    try {
      const params = new URLSearchParams({ cpsId, consumerIdentity });
      if (selectionId) params.set('selectionId', selectionId);
      const response = await fetch(`/api/data-space/federated/contract?${params}`, { cache: 'no-store', credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (body?.error?.code === 'ADMIN_SESSION_REQUIRED') onAuthenticationRequired?.();
        throw new Error(body?.error?.message || `Contract status failed (${response.status}).`);
      }
      setContract(body.contract || { status: 'not-negotiated' });
    } catch (requestError) { setContract({ status: 'failed' }); setError(requestError?.message || 'Contract status is unavailable.'); }
    finally { setBusy(''); }
  };

  const negotiate = async () => {
    if (!adminAuthorized || !asset || !offer || !accepted || !selectedResourceIds.length) return;
    setBusy('negotiate'); setError('');
    try {
      const response = await fetch('/api/data-space/federated/contract', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpsId, selectionId, consumerIdentity, purpose: purpose.trim(), resources: selectedResourceIds, accepted: true, confirmed: true }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (body?.error?.code === 'ADMIN_SESSION_REQUIRED') onAuthenticationRequired?.();
        if (body?.error?.code === 'REGISTRATION_NO_LONGER_AVAILABLE') setRegistration('Registration no longer available');
        throw new Error(body?.error?.message || `Negotiation failed (${response.status}).`);
      }
      setContract(body.contract); setAccess(body.contract?.status === 'active' ? 'Available' : 'Unavailable');
    } catch (requestError) { setContract({ status: 'failed' }); setAccess('Unauthorized'); setError(requestError?.message || 'Contract negotiation failed.'); }
    finally { setBusy(''); }
  };

  const read = async (resource) => {
    if (!adminAuthorized || contract.status !== 'active') return;
    setBusy(resource); setError('');
    try {
      const params = new URLSearchParams({ cpsId, consumerIdentity });
      if (selectionId) params.set('selectionId', selectionId);
      const response = await fetch(`/api/data-space/federated/consume/${resource}?${params}`, { cache: 'no-store', credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (body?.error?.code === 'ADMIN_SESSION_REQUIRED') onAuthenticationRequired?.();
        if ([401, 403].includes(response.status)) setAccess('Unauthorized');
        else setAccess('Unavailable');
        throw new Error(body?.error?.message || `${resource.toUpperCase()} access failed (${response.status}).`);
      }
      if (resource === 'aas') setAas(body.data); else setData(body.data);
      setAccess('Available');
    } catch (requestError) { setError(requestError?.message || 'Federated data access failed.'); }
    finally { setBusy(''); }
  };

  const contractLabel = ({ status }) => ({
    'not-negotiated': 'Not Negotiated', active: 'Active', pending: 'Pending Approval', expired: 'Expired', failed: 'Failed',
  }[status] || 'Failed');

  return <section className="federated-data-access" aria-labelledby="federated-data-access-title">
    <div className="federated-data-heading">
      <div><span>Data Space client</span><h4 id="federated-data-access-title">Federated Data Access</h4></div>
      {!initialAsset ? <button type="button" className="desc-btn" onClick={discover} disabled={Boolean(busy)}>{busy === 'discover' ? 'Discovering…' : isSystemAsset ? 'Discover ACSM' : 'Discover CPS'}</button> : null}
    </div>
    <div className="federated-status-grid">
      <div><span>Federation Registration</span><strong>{registration}</strong></div>
      <div><span>Contract</span><strong>{contractLabel(contract)}</strong></div>
      <div><span>Data Access</span><strong>{access}</strong></div>
    </div>
    {asset ? <dl className="federated-asset-details">
      <div><dt>Equipment Slug</dt><dd>{asset.equipmentSlug}</dd></div>
      <div><dt>Asset ID</dt><dd>{asset.assetId}</dd></div>
      <div><dt>Participant ID/Owner</dt><dd>{asset.participantId}</dd></div>
      <div><dt>Federation</dt><dd>{asset.federation?.name || 'Unknown'}</dd></div>
      <div><dt>Capabilities</dt><dd>{asset.capabilities?.join(', ') || 'None declared'}</dd></div>
      <div><dt>Sidecar Endpoint</dt><dd>{asset.sidecarEndpoint}</dd></div>
      <div><dt>Catalog Availability</dt><dd>{asset.availability}</dd></div>
      {asset.dataUrl ? <div><dt>Data URL</dt><dd>{asset.dataUrl}</dd></div> : null}
    </dl> : null}
    <p className="cps-service-detail-message">Catalog availability does not represent the current availability or validity of the returned data.</p>
    {offer ? <ReadOnlyJson label="Contract Offer" value={offer} /> : null}
    {offerError ? <p className="dataspace-publication-error" role="alert">{offerError}</p> : null}
    {asset && !offer && !offerError ? <p className="cps-service-detail-message">Loading the official contract offer…</p> : null}
    {offer ? <section className="federated-resource-selection" aria-labelledby="federated-resource-selection-title">
      <div>
        <span className="play-cps-eyebrow">Contract scope</span>
        <h5 id="federated-resource-selection-title">Select Published Resources</h5>
        <p>Only resources returned by the catalog and offer can be contracted. No resource is selected automatically.</p>
      </div>
      <div className="federated-resource-options" aria-label="Published resources">
        {publishedResources.map((resource) => <label key={resource.id} className={selectedResourceIds.includes(resource.id) ? 'is-selected' : ''}>
          <input type="checkbox" value={resource.id} checked={selectedResourceIds.includes(resource.id)} onChange={(event) => {
            setSelectedResourceIds((current) => event.target.checked ? [...current, resource.id] : current.filter((id) => id !== resource.id));
            setAccepted(false);
          }} />
          <span><strong>{resource.name || resource.id}</strong><small>{resource.url || 'Resource URL supplied after negotiation'}</small></span>
        </label>)}
      </div>
      {!publishedResources.length ? <p className="dataspace-publication-error">The offer has no published resources available for negotiation.</p> : null}
      <div className="dataspace-publication-field">
        <label htmlFor={`federated-consumer-${selectionId || cpsId}`}>Consumer Identity</label>
        <select id={`federated-consumer-${selectionId || cpsId}`} value={consumerIdentity} onChange={(event) => { setConsumerIdentity(event.target.value); setContract({ status: 'not-negotiated' }); setAccess('Unavailable'); setAccepted(false); }}>
          <option value="acsm-ppu-lai">ACSM-PPU-LAI</option>
          <option value="mes-lai-01">MES-LAI-01</option>
        </select>
        <small>Each identity is discovered and verified server-side in the selected federation.</small>
      </div>
      <div className="dataspace-publication-field">
        <label htmlFor={`federated-purpose-${selectionId || cpsId}`}>Purpose {purposeRequired ? '(required)' : '(optional)'}</label>
        <input id={`federated-purpose-${selectionId || cpsId}`} value={purpose} onChange={(event) => { setPurpose(event.target.value); setAccepted(false); }} />
      </div>
      <label className="dataspace-publication-confirmation">
        <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} disabled={!selectedResourceIds.length || (purposeRequired && !purpose.trim())} />
        <span>I accept the displayed offer conditions for the current resource selection and purpose.</span>
      </label>
    </section> : null}
    <div className="dataspace-publication-actions">
      <button type="button" className="desc-btn" onClick={negotiate} disabled={!adminAuthorized || !negotiationReady || Boolean(busy)}>Negotiate Contract</button>
      <button type="button" className="modal-cancel-btn" onClick={refreshContract} disabled={!adminAuthorized || Boolean(busy)}>Contract Status</button>
      {(contract.resources || []).map((resourceId) => <button key={resourceId} type="button" className="modal-cancel-btn" onClick={() => read(resourceId)} disabled={!adminAuthorized || contract.status !== 'active' || Boolean(busy)}>Read {resourceId}</button>)}
    </div>
    {!adminAuthorized ? <p className="dataspace-publication-note">Administrator sign-in is required to negotiate and use a contract. Discovery remains read-only.</p> : null}
    {contract.status === 'active' && (contract.agreementValidUntil || contract.expiresAt) ? <p className="cps-service-detail-message">Agreement valid until {safeDate(contract.agreementValidUntil || contract.expiresAt) || contract.agreementValidUntil || contract.expiresAt}. Tokens remain server-side and are not renewed automatically.</p> : null}
    {contract.contractRef ? <ReadOnlyJson label="Agreement Status" value={contract} /> : null}
    {error ? <p className="dataspace-publication-error" role="alert">{error}</p> : null}
    <ReadOnlyJson label="AAS" value={aas} />
    <ReadOnlyJson label="Data" value={data} />
  </section>;
}

export function DataSpacePublicationPanel({ cpsId }) {
  const [preview, setPreview] = useState(null);
  const [fields, setFields] = useState({ organization: '', federationName: '', federationType: '', sidecarEndpoint: '' });
  const [state, setState] = useState('STATUS_UNAVAILABLE');
  const [statusMessage, setStatusMessage] = useState('Checking the Data Space catalog…');
  const [statusResult, setStatusResult] = useState(null);
  const [remoteState, setRemoteState] = useState('STATUS_UNAVAILABLE');
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [adminCredential, setAdminCredential] = useState('');
  const [validatedPayload, setValidatedPayload] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatedJson, setGeneratedJson] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const statusRequestInFlight = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setValidatedPayload(null);
    setStatusResult(null);
    setState('STATUS_UNAVAILABLE');
    setRemoteState('STATUS_UNAVAILABLE');
    setStatusMessage('Checking the Data Space catalog…');
    setError('');
    const requestToken = Symbol('initial-status-request');
    setStatusBusy(true);
    statusRequestInFlight.current = requestToken;
    Promise.all([
      fetch(`/api/data-space/registration/preview?cpsId=${encodeURIComponent(cpsId)}`, { cache: 'no-store' })
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          if (!response.ok) throw new Error(body?.error?.message || `Official AAS unavailable (${response.status}).`);
          return body;
        }),
      fetch('/api/data-space/registration/session', { cache: 'no-store', credentials: 'same-origin' })
        .then(async (response) => ({ response, body: await response.json().catch(() => null) })),
    ]).then(async ([publicationAsset, remoteStatus]) => {
      if (cancelled) return;
      setPreview(publicationAsset);
      setFields({
        organization: publicationAsset.organization || '',
        federationName: publicationAsset.federation?.create?.name || '',
        federationType: publicationAsset.federation?.create?.type || '',
        sidecarEndpoint: publicationAsset.sidecarEndpoint || '',
      });
      if (remoteStatus.response.ok && remoteStatus.body?.authenticated === true) {
        const remoteStatus = await fetch(`/api/data-space/registration?cpsId=${encodeURIComponent(cpsId)}`, { cache: 'no-store', credentials: 'same-origin' })
          .then(async (response) => ({ response, body: await response.json().catch(() => null) }));
        if (cancelled) return;
        setAdminAuthorized(true);
        if (remoteStatus.response.ok) {
          setStatusResult(remoteStatus.body);
          const nextState = remoteStatus.body.state || 'STATUS_UNAVAILABLE';
          setRemoteState(nextState);
          setState(nextState);
          setStatusMessage('Registration status checked without creating or changing records.');
        } else {
          const code = remoteStatus.body?.error?.code;
          setRemoteState('STATUS_UNAVAILABLE');
          setState(code === 'M2M_NOT_CONFIGURED' ? 'CONFIGURATION_INCOMPLETE' : 'STATUS_UNAVAILABLE');
          setStatusMessage(`${code ? `${code}: ` : ''}${remoteStatus.body?.error?.message || 'The M2M registration status is unavailable.'}`);
        }
      } else {
        setAdminAuthorized(false);
        setState('STATUS_UNAVAILABLE');
        setStatusMessage('Sign in as an ACSM administrator to check publication status.');
      }
    }).catch((loadError) => {
      if (!cancelled) setError(loadError?.message || 'Unable to load the publication identity.');
    }).finally(() => {
      if (statusRequestInFlight.current === requestToken) {
        statusRequestInFlight.current = null;
        if (!cancelled) setStatusBusy(false);
      }
    });
    return () => { cancelled = true; };
  }, [cpsId]);

  const draft = useMemo(() => preview ? {
    name: preview.name,
    baseUrl: preview.baseUrl,
    sidecarEndpoint: fields.sidecarEndpoint.trim(),
    organization: fields.organization.trim(),
    equipmentSlug: preview.cpsId,
    capabilities: preview.capabilities,
    federation: { create: { name: fields.federationName.trim(), type: fields.federationType.trim() } },
    governance: { accessTokenTtlMinutes: 15, requiresManualApproval: false },
  } : null, [preview, fields]);

  const updateField = (name) => (event) => {
    setFields((current) => ({ ...current, [name]: event.target.value }));
    setValidatedPayload(null);
    setConfirmed(false);
    setConfirming(false);
    setCopied(false);
    setGeneratedJson(false);
    if (!['REGISTERED_IN_CATALOG', 'M2M_ACCESS_CONFIGURED'].includes(remoteState)) {
      setState('CONFIGURATION_INCOMPLETE');
      setStatusMessage('Configuration changed. Validate it before publication.');
    }
  };

  const validate = async () => {
    if (!adminAuthorized) return;
    setBusy(true); setError(''); setValidatedPayload(null); setConfirmed(false); setConfirming(false);
    try {
      const response = await fetch('/api/data-space/registration/validate', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cpsId, ...fields }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.valid !== true) {
        const missing = Array.isArray(body?.error?.missingFields)
          ? ` Missing: ${body.error.missingFields.map((field) => field.label || field.name).join(', ')}.` : '';
        const code = body?.error?.code ? `${body.error.code}: ` : '';
        throw new Error(`${code}${body?.error?.message || `Configuration is invalid (${response.status}).`}${missing}`);
      }
      setValidatedPayload(body.payload);
      if (body.readyToPublish === true && remoteState === 'NOT_PUBLISHED') {
        setState('READY_TO_PUBLISH');
        setStatusMessage('Configuration validated. Ready for explicit publication confirmation.');
      } else if (body.readyToPublish !== true) {
        const blocker = body?.blockers?.[0];
        setState('CONFIGURATION_INCOMPLETE');
        setStatusMessage(`${blocker?.code ? `${blocker.code}: ` : ''}${blocker?.message || 'Server configuration is incomplete.'}`);
      } else {
        setState(remoteState);
        setStatusMessage('Configuration is valid, but publication is not available for the current remote state.');
      }
    } catch (validationError) {
      setState('CONFIGURATION_INCOMPLETE');
      setError(validationError?.message || 'Configuration validation failed.');
      setStatusMessage(validationError?.message || 'Configuration validation failed.');
    }
    finally { setBusy(false); }
  };

  const login = async () => {
    if (!adminCredential || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/data-space/registration/session', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: adminCredential }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.authenticated !== true) throw new Error(body?.error?.message || `Authentication was rejected (${response.status}).`);
      setAdminCredential('');
      setAdminAuthorized(true);
      await refreshStatus();
    } catch (loginError) { setAdminAuthorized(false); setError(loginError?.message || 'Administrator sign-in failed.'); }
    finally { setBusy(false); }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await fetch('/api/data-space/registration/session', {
        method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
    } finally {
      setAdminAuthorized(false); setValidatedPayload(null); setConfirmed(false); setConfirming(false);
      setState('STATUS_UNAVAILABLE'); setStatusMessage('Administrator session signed out.'); setBusy(false);
    }
  };

  const copyJson = async () => {
    const payload = validatedPayload || draft;
    if (!payload) return;
    try { await navigator.clipboard.writeText(JSON.stringify(payload, null, 2)); setCopied(true); }
    catch { setError('Clipboard access is unavailable in this browser.'); }
  };

  const refreshStatus = async () => {
    if (statusRequestInFlight.current) return;
    const requestToken = Symbol('status-request');
    statusRequestInFlight.current = requestToken;
    setStatusBusy(true); setError(''); setStatusResult(null);
    setStatusMessage('Refreshing registration status…');
    try {
      const sessionResponse = await fetch('/api/data-space/registration/session', { method: 'GET', cache: 'no-store', credentials: 'same-origin' });
      const sessionBody = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok || sessionBody?.authenticated !== true) {
        setAdminAuthorized(false);
        if (sessionResponse.status === 503) throw new Error(sessionBody?.error?.message || 'Administrative session service is unavailable (503).');
        if (sessionResponse.status === 403) throw new Error(sessionBody?.error?.message || 'Administrative session was forbidden (403).');
        if (sessionResponse.status >= 500) throw new Error(sessionBody?.error?.message || `Administrative session check failed (${sessionResponse.status}).`);
        throw new Error(sessionBody?.error?.message || 'Administrator session is required or has expired (401).');
      }
      setAdminAuthorized(true);
      const response = await fetch(`/api/data-space/registration?cpsId=${encodeURIComponent(cpsId)}`, { method: 'GET', cache: 'no-store', credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const code = body?.error?.code;
        setRemoteState('STATUS_UNAVAILABLE');
        setState(code === 'M2M_NOT_CONFIGURED' ? 'CONFIGURATION_INCOMPLETE' : 'STATUS_UNAVAILABLE');
        if (response.status === 401) {
          setAdminAuthorized(false);
          setStatusMessage(body?.error?.message || 'Administrator session is required or has expired (401).');
        } else if (response.status === 403) {
          setStatusMessage(body?.error?.message || 'Registration status access was forbidden (403).');
        } else if (response.status === 503) {
          setStatusMessage(`${code ? `${code}: ` : ''}${body?.error?.message || 'Registration status service is unavailable (503).'}`);
        } else if (response.status >= 500) {
          setStatusMessage(body?.error?.message || `Registration status service failed (${response.status}).`);
        } else {
          setStatusMessage(body?.error?.message || `Status refresh failed (${response.status}).`);
        }
        return;
      }
      const nextState = body.state || 'STATUS_UNAVAILABLE';
      setAdminAuthorized(true); setStatusResult(body); setRemoteState(nextState); setState(nextState); setStatusMessage('Registration status checked without creating or changing records.');
    } catch (statusError) { setAdminAuthorized(false); setState('STATUS_UNAVAILABLE'); setStatusMessage(statusError?.message || 'Registration status is unavailable.'); }
    finally {
      if (statusRequestInFlight.current === requestToken) {
        statusRequestInFlight.current = null;
        setStatusBusy(false);
      }
    }
  };

  const publish = async () => {
    if (!confirmed || !validatedPayload || !adminAuthorized || remoteState !== 'NOT_PUBLISHED') return;
    setBusy(true); setError(''); setState('STATUS_UNAVAILABLE');
    try {
      const response = await fetch('/api/data-space/registration', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cpsId, ...fields, confirmed: true }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 409 && body?.alreadyRegistered) {
        const existingState = body.state || 'REGISTERED_IN_CATALOG';
        setStatusResult(body); setRemoteState(existingState); setState(existingState); setStatusMessage('An existing registration was found; no duplicate was created.'); return;
      }
      if (!response.ok && response.status !== 202) throw new Error(body?.error?.message || `Publication was rejected (${response.status}).`);
      setStatusResult(body); setRemoteState(body?.state || 'PUBLICATION_FAILED'); setState(body?.state || 'PUBLICATION_FAILED');
      setStatusMessage(body?.sidecarRegistered === false
        ? 'Partial Registration: listed in the catalog, but the Sidecar did not confirm registration; M2M access is not configured.'
        : 'Registration Successful. This does not change operational Plug → Play governance.');
      if (!body?.sidecarRegistered) setError('Partial Registration: sidecarRegistered=false. Refresh the status before trying again.');
      setConfirmed(false);
      setConfirming(false);
    } catch (publishError) { setState('PUBLICATION_FAILED'); setStatusMessage('Registration Failed.'); setError(publishError?.message || 'Publication failed.'); }
    finally { setBusy(false); }
  };

  const visiblePayload = validatedPayload || (generatedJson ? draft : null);
  const catalogRegistration = statusResult
    ? (['REGISTERED_IN_CATALOG', 'M2M_ACCESS_CONFIGURED'].includes(remoteState) ? 'Registered' : 'Not Registered')
    : (remoteState === 'NOT_PUBLISHED' ? 'Not Registered' : 'Unknown');
  const sidecarAssociation = statusResult
    ? (statusResult.sidecarRegistered === true ? 'Associated' : 'Not Associated')
    : 'Unknown';
  return (
    <div className="dataspace-publication-panel">
      <div className="dataspace-publication-status" aria-live="polite">
        <strong>Publication Status: {PUBLICATION_STATUS_LABEL[state] || PUBLICATION_STATUS_LABEL.STATUS_UNAVAILABLE}</strong>
        <span>{statusMessage}</span>
        <span>Federation Catalog: {catalogRegistration}</span>
        <span>Sidecar Association: {sidecarAssociation}</span>
        {statusResult?.participantId ? <span>participantId: {statusResult.participantId}</span> : null}
        {statusResult?.assetId ? <span>assetId: {statusResult.assetId}</span> : null}
        {statusResult?.equipmentSlug ? <span>equipmentSlug: {statusResult.equipmentSlug}</span> : null}
        {statusResult?.sidecarRegistered !== undefined ? <span>sidecarRegistered: {String(statusResult.sidecarRegistered)}</span> : null}
        <button type="button" className="modal-cancel-btn" onClick={refreshStatus} disabled={busy || statusBusy} aria-busy={statusBusy}>{statusBusy ? 'Refreshing Status…' : 'Refresh Status'}</button>
        {adminAuthorized ? <button type="button" className="modal-cancel-btn" onClick={logout} disabled={busy}>Sign Out</button> : null}
      </div>
      {error ? <p className="dataspace-publication-error" role="alert">{error}</p> : null}
      {preview ? <p className="cps-service-detail-message">{preview.aasId
        ? <>Official AAS: {preview.aasId} · SHA-256 {preview.aasSha256}.</>
        : <>System identity: {preview.name}. No ACSM AAS is declared.</>} Federated registration is independent of operational Plug → Play approval.</p> : <p className="cps-service-detail-message">Loading publication identity…</p>}
      <div className="dataspace-publication-fields">
        <label>Organization<input value={fields.organization} onChange={updateField('organization')} maxLength={160} autoComplete="organization" /></label>
        <label>Federation<input value={fields.federationName} onChange={updateField('federationName')} maxLength={160} /></label>
        <label>Federation Type<input value={fields.federationType} onChange={updateField('federationType')} maxLength={80} /></label>
        <label>Sidecar HTTPS Endpoint<input value={fields.sidecarEndpoint} onChange={updateField('sidecarEndpoint')} maxLength={300} placeholder="https://sidecar.example.org" inputMode="url" /></label>
      </div>
      {!adminAuthorized ? <div className="dataspace-admin-login">
        <label>ACSM Administrative Credential<input type="password" value={adminCredential} onChange={(event) => setAdminCredential(event.target.value)} autoComplete="current-password" maxLength={4096} /></label>
        <button type="button" className="desc-btn" onClick={login} disabled={!adminCredential || busy}>{busy ? 'Signing In…' : 'Sign In as Administrator'}</button>
      </div> : null}
      {visiblePayload ? <pre aria-label="Generated M2M JSON">{JSON.stringify(visiblePayload, null, 2)}</pre> : null}
      <div className="dataspace-publication-actions">
        <button type="button" className="desc-btn" onClick={() => { setGeneratedJson(true); setValidatedPayload(null); setError(''); }} disabled={!preview || busy}>Generate JSON</button>
        <button type="button" className="modal-cancel-btn" onClick={copyJson} disabled={!visiblePayload || busy}>{copied ? 'JSON Copied' : 'Copy JSON'}</button>
        <button type="button" className="desc-btn" onClick={validate} disabled={!preview || !adminAuthorized || busy}>Validate Configuration</button>
        <button type="button" className="desc-btn" onClick={() => { setConfirming(true); setConfirmed(false); }} disabled={!validatedPayload || !adminAuthorized || remoteState !== 'NOT_PUBLISHED' || state !== 'READY_TO_PUBLISH' || busy}>Publish to Data Space</button>
      </div>
      {confirming && validatedPayload && adminAuthorized && remoteState === 'NOT_PUBLISHED' && state === 'READY_TO_PUBLISH' ? (
        <div className="dataspace-publication-confirm">
          <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I confirm this real federated registration request for {preview?.cpsId}.</label>
          <button type="button" className="desc-btn" onClick={publish} disabled={!confirmed || busy}>{busy ? 'Publishing…' : 'Confirm Publication'}</button>
          <button type="button" className="modal-cancel-btn" onClick={() => { setConfirming(false); setConfirmed(false); }} disabled={busy}>Cancel</button>
        </div>
      ) : null}
      {!adminAuthorized ? <p className="dataspace-publication-note">Configuration validation and publication require an authenticated ACSM administrator session. The credential is sent only to the same-origin sign-in route; the M2M key is never sent to the browser.</p> : null}
      <FederatedDataAccessPanel cpsId={cpsId} adminAuthorized={adminAuthorized} />
    </div>
  );
}

export default function CpsServicesCatalog({ cps, telemetry, open, onClose }) {
  const cpsId = normalizeCpsId(cps?.id || cps?.cpsId || cps?.topic);
  const [historyState, setHistoryState] = useState({ status: 'NO_DATA', events: [], error: '' });
  const [selectedServiceId, setSelectedServiceId] = useState('');

  useEffect(() => {
    if (!open || !cpsId) return undefined;
    let cancelled = false;
    setHistoryState({ status: 'NO_DATA', events: [], error: '' });
    fetch(`/api/plug-log?cpsId=${encodeURIComponent(cpsId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || `History request failed (${response.status}).`);
        if (!Array.isArray(body?.events)) throw new Error('Invalid lifecycle-history response.');
        if (!cancelled) setHistoryState({ status: body.events.length ? 'AVAILABLE' : 'NO_DATA', events: body.events, error: '' });
      })
      .catch((error) => {
        if (!cancelled) setHistoryState({ status: 'UNAVAILABLE', events: [], error: error?.message || 'History is unavailable.' });
      });
    return () => { cancelled = true; };
  }, [open, cpsId]);

  const services = useMemo(() => buildCpsServiceCatalog({
    cps,
    telemetry,
    historyStatus: historyState.status,
    dataSpaceAuthorized: false,
  }), [cps, telemetry, historyState.status]);

  if (!open || !cps) return null;
  const selectedService = services.find((service) => service.id === selectedServiceId) || null;
  const detail = selectedService ? serviceDetails(selectedService, cps, telemetry, historyState.events) : null;
  const availableCount = services.filter((service) => service.status === 'AVAILABLE').length;
  const cpsLabel = cps?.nome || cps?.displayName || cps?.assetName || cpsId;

  const openService = (service) => {
    if (service.status === 'UNAVAILABLE') return;
    setSelectedServiceId(service.id);
  };

  return (
    <div className="modal-overlay cps-services-overlay" role="presentation" onClick={onClose}>
      <div className="modal cps-services-modal" role="dialog" aria-modal="true" aria-labelledby="cps-services-title" onClick={(event) => event.stopPropagation()}>
        <div className="cps-services-header">
          <div className="cps-services-title-group">
            <span className="play-cps-eyebrow">{cps?.id || cpsId}</span>
            <h3 id="cps-services-title" className="details-modal-title">CPS Services — {cpsLabel}</h3>
            <p>Read-only services for this CPS. Availability reflects evidence, not just a configured URL.</p>
          </div>
          <span className="cps-services-count">{availableCount} available</span>
        </div>

        <div className="cps-services-grid">
          {services.map((service) => {
            const statusClass = service.status === 'AVAILABLE' ? 'is-available'
              : service.status === 'NO_DATA' ? 'is-no-data' : 'is-unavailable';
            return (
              <article className={`cps-service-card ${statusClass}`} key={service.id}>
                <div className="cps-service-card-heading">
                  <div><span>{service.category}</span><h4>{service.name}</h4></div>
                  <span className={`cps-service-status ${statusClass}`}>{STATUS_LABEL[service.status]}</span>
                </div>
                <p>{service.description}</p>
                <div className="cps-service-source">Source: {service.source}</div>
                <button
                  type="button"
                  className="desc-btn"
                  onClick={() => openService(service)}
                  disabled={service.status === 'UNAVAILABLE'}
                  aria-label={`Open ${service.name} service for ${cpsLabel}`}
                >
                  Open service
                </button>
              </article>
            );
          })}
        </div>

        {selectedService && detail ? (
          <section className="cps-service-detail" aria-live="polite" aria-labelledby="cps-service-detail-title">
            <div className="cps-service-detail-header">
              <div>
                <span>{STATUS_LABEL[selectedService.status]}</span>
                <h4 id="cps-service-detail-title">{selectedService.name} — {cpsLabel}</h4>
              </div>
              <button type="button" className="modal-cancel-btn" onClick={() => setSelectedServiceId('')}>Close service</button>
            </div>
            {selectedService.id === 'history' && historyState.status === 'UNAVAILABLE' ? (
              <p className="cps-service-detail-message">History unavailable: {historyState.error}</p>
            ) : selectedService.id === 'history' && !historyState.events.length ? (
              <p className="cps-service-detail-message">No persisted lifecycle records are available for this CPS.</p>
            ) : selectedService.id === 'data-publication' ? (
              <DataResourcePublicationPanel pinnedProviderId={cpsId} />
            ) : selectedService.id === 'datasheet' ? (
              <p className="cps-service-detail-message">{detail.status}</p>
            ) : selectedService.id === 'history' ? (
              <div className="cps-service-history-list">
                {historyState.events.map((event, index) => (
                  <article key={event.id || `${event.ts}-${index}`}>
                    <strong>{event.eventType || event.eventClass || 'Lifecycle event'}</strong>
                    <span>{event.phase || '—'} · {safeDate(event.isoDate || event.ts) || 'Time unavailable'}</span>
                    <p>{event.message || `${event.eventClass || 'Persisted'} record for this lifecycle phase.`}</p>
                  </article>
                ))}
              </div>
            ) : selectedService.status === 'NO_DATA' ? (
              <p className="cps-service-detail-message">No current, verified data is available for this service.</p>
            ) : (
              <pre>{JSON.stringify(detail, null, 2)}</pre>
            )}
          </section>
        ) : null}

        <div className="modal-footer"><button className="modal-cancel-btn" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
