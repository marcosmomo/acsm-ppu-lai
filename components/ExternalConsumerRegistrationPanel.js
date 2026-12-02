'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';

const INITIAL = Object.freeze({
  mode: 'same-organization', name: 'MES-LAI-01', equipmentSlug: 'mes-lai-01', consumerType: 'MES',
  organization: 'IFSC-GASPAR', federationName: 'IFSC', baseUrl: '', sidecarEndpoint: '',
});
const MES_RESOURCES = Object.freeze([{ id: 'production-orders', name: 'Production Orders', path: '/api/v1/production-orders' }]);

export default function ExternalConsumerRegistrationPanel() {
  const [form, setForm] = useState(INITIAL);
  const [configuration, setConfiguration] = useState(null);
  const [status, setStatus] = useState(null);
  const [message, setMessage] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [credential, setCredential] = useState('');
  const [configurationChecked, setConfigurationChecked] = useState(false);
  const update = (field, value) => { setForm((current) => ({ ...current, [field]: value })); setReviewed(false); setConfirmed(false); setStatus(null); setMessage(''); };

  useEffect(() => {
    fetch('/api/data-space/registration/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => setAdminAuthorized(response.ok && body?.authenticated === true))
      .catch(() => setAdminAuthorized(false));
  }, []);

  const loadConfiguration = useCallback(async () => {
    if (!adminAuthorized) return;
    setConfigurationChecked(false);
    try {
      const response = await fetch('/api/data-space/external-consumer-registration?reconcile=true', { cache: 'no-store', credentials: 'same-origin' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message || 'Unable to inspect the registration contract.');
      setConfiguration(body);
      setStatus(body.status || null);
      setForm((current) => ({ ...current, organization: body.authorizedOrganization || current.organization, federationName: body.authorizedFederation || current.federationName }));
      setMessage(body.status ? 'Existing MES-LAI-01 identity reconciled by read-only discovery. No registration was sent.' : 'MES-LAI-01 was not found in the authorized organization and federation.');
    } catch (error) {
      setConfiguration(null);
      setMessage(error?.message || 'Unable to inspect the registration contract.');
    } finally {
      setConfigurationChecked(true);
    }
  }, [adminAuthorized]);

  useEffect(() => { loadConfiguration(); }, [loadConfiguration]);

  const login = async (event) => {
    event.preventDefault(); if (!credential || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/data-space/registration/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.authenticated !== true) throw new Error(body?.error?.message || 'Authentication was rejected.');
      setAdminAuthorized(true);
    } catch (error) {
      setAdminAuthorized(false);
      setMessage(error?.message || 'Administrator sign-in failed.');
    } finally {
      setCredential(''); setBusy(false);
    }
  };
  const complete = useMemo(() => ['name', 'equipmentSlug', 'consumerType', 'organization', 'federationName', 'baseUrl', 'sidecarEndpoint'].every((field) => String(form[field]).trim()), [form]);
  const review = () => { if (!complete) { setMessage('Complete every contract-required field before review.'); return; } setReviewed(true); setConfirmed(false); setMessage('Review prepared. No registration request has been sent yet.'); };
  const register = async () => {
    if (!reviewed || !confirmed || !configuration?.registrationEnabled || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/data-space/external-consumer-registration', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, confirmed: true }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message || 'Experimental consumer registration failed.');
      setStatus(body.status || null); setConfirmed(false); setReviewed(false);
      setMessage(body.duplicatePrevented ? 'Existing experimental consumer identity reused; no duplicate POST was sent.' : 'Experimental consumer identity registered and reconciled by discovery. Access still requires a separate resource contract.');
    } catch (error) { setMessage(error?.message || 'Experimental consumer registration failed.'); }
    finally { setBusy(false); }
  };

  return <section className="data-resource-publication" aria-labelledby="external-consumer-registration-title">
    <div><span className="play-cps-eyebrow">Same-organization experimental identity</span><h4 id="external-consumer-registration-title">Register External Consumer</h4></div>
    <p className="dataspace-publication-note">Scenario A registers MES-LAI-01 as a provider-consumer in the configured ACSM organization. It publishes production-orders, while consuming other resources still requires a separate contract.</p>
    {!adminAuthorized ? <form className="dataspace-admin-login" onSubmit={login}><label>ACSM Administrative Credential<input type="password" value={credential} onChange={(event) => setCredential(event.target.value)} autoComplete="current-password" /></label><button type="submit" className="desc-btn" disabled={!credential || busy}>Sign In as Administrator</button></form> : <p className="cps-service-detail-message">Administrator Authenticated</p>}
    <fieldset className="federated-resource-options"><legend>Registration Mode</legend>
      <label className="is-selected"><input type="radio" name="external-consumer-mode" checked={form.mode === 'same-organization'} onChange={() => update('mode', 'same-organization')} /><span><strong>Same Organization — Experimental MES/ERP</strong><small>Uses only the authorized organization credentials stored on the backend.</small></span></label>
      <label><input type="radio" name="external-consumer-mode" disabled /><span><strong>Independent Organization — Not Supported</strong><small>Requires an independent authentication and secret-provisioning channel.</small></span></label>
    </fieldset>
    <div className="data-publication-fields">
      <label>Consumer Name<input value={form.name} onChange={(event) => update('name', event.target.value)} /></label>
      <label>Consumer ID / equipmentSlug<input value={form.equipmentSlug} onChange={(event) => update('equipmentSlug', event.target.value)} /></label>
      <label>Consumer Type<select value={form.consumerType} onChange={(event) => update('consumerType', event.target.value)}><option>MES</option><option>ERP</option><option>External System</option></select></label>
      <label>Owner / Organization<input value={form.organization} onChange={(event) => update('organization', event.target.value)} /></label>
      <label>Federation<input value={form.federationName} onChange={(event) => update('federationName', event.target.value)} /></label>
      <label>Federation Registration<input readOnly value="Join existing federation" /></label>
      <label>Consumer Base URL<input type="url" value={form.baseUrl} onChange={(event) => update('baseUrl', event.target.value)} placeholder="Real URL reachable by the consumer Sidecar" /></label>
      <label>Consumer Sidecar Endpoint<input type="url" value={form.sidecarEndpoint} onChange={(event) => update('sidecarEndpoint', event.target.value)} placeholder="Real HTTPS Sidecar endpoint" /></label>
      <label>Published Resources<input readOnly value={form.consumerType === 'MES' ? 'production-orders' : 'None'} /></label>
    </div>
    <div className="data-publication-actions"><button type="button" className="modal-cancel-btn" onClick={review}>Review External Consumer</button></div>
    {reviewed ? <div className="data-publication-review">
      <strong>Registration review</strong>
      <pre className="play-api-json">{JSON.stringify({ name: form.name, equipmentSlug: form.equipmentSlug, assetType: form.consumerType, baseUrl: form.baseUrl, sidecarEndpoint: form.sidecarEndpoint, organization: form.organization, federation: { joinByName: form.federationName }, capabilities: form.consumerType === 'MES' ? ['ProductionOrderProvider', 'FederatedDataConsumer'] : ['FederatedDataConsumer'], resources: form.consumerType === 'MES' ? MES_RESOURCES : [], governance: { accessTokenTtlMinutes: 30, requiresManualApproval: false, purposeBinding: false } }, null, 2)}</pre>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={!adminAuthorized || configuration?.registrationEnabled !== true || Boolean(status)} /> I confirm this same-organization experimental consumer registration.</label>
      <button type="button" className="desc-btn" disabled={!confirmed || !adminAuthorized || configuration?.registrationEnabled !== true || Boolean(status) || busy} onClick={register}>{status ? 'Identity Reconciled' : busy ? 'Registering…' : 'Register External Consumer'}</button>
    </div> : null}
    {configurationChecked && configuration?.registrationEnabled === false ? <div className="play-api-error" role="status"><strong>Registration unavailable</strong><span>The backend requires the M2M key, a valid IFSC-GASPAR organization secret and its organization binding.</span></div> : null}
    {status ? <div className="play-api-meta"><div><strong>Participant ID:</strong> {status.participantId || '—'}</div><div><strong>Asset ID:</strong> {status.assetId || '—'}</div><div><strong>Federation ID:</strong> {status.federationId || '—'}</div><div><strong>Resources:</strong> {status.resources?.join(', ') || 'None'}</div><div><strong>Sidecar Registered:</strong> {status.sidecarRegistered === true ? 'Yes' : status.sidecarRegistered === false ? 'No' : 'Not confirmed'}</div><div><strong>Data Access:</strong> Not authorized until a resource contract is negotiated</div></div> : null}
    {message ? <div className="play-api-message" role="status">{message}</div> : null}
  </section>;
}
