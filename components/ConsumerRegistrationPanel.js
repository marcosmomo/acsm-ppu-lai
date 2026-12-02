'use client';
import React, { useEffect, useState } from 'react';

const EMPTY = Object.freeze({ registered: false, participantId: null, assetId: null, federationId: null, sidecarRegistered: null, resources: [] });
export default function ConsumerRegistrationPanel() {
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [credential, setCredential] = useState('');
  const [payload, setPayload] = useState(null);
  const [status, setStatus] = useState(EMPTY);
  const [authentication, setAuthentication] = useState(null);
  const [reviewed, setReviewed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { fetch('/api/data-space/registration/session', { cache: 'no-store', credentials: 'same-origin' }).then(async (response) => ({ response, body: await response.json().catch(() => null) })).then(({ response, body }) => setAdminAuthorized(response.ok && body?.authenticated === true)).catch(() => setAdminAuthorized(false)); }, []);
  const load = async () => {
    if (!adminAuthorized) return; setBusy(true); setMessage(''); setReviewed(false); setConfirmed(false);
    try {
      const configResponse = await fetch('/api/data-space/consumer-registration?configuration=true', { cache: 'no-store', credentials: 'same-origin' });
      const config = await configResponse.json().catch(() => null); if (!configResponse.ok) throw new Error(config?.error?.message || 'Consumer configuration is unavailable.');
      const statusResponse = await fetch('/api/data-space/consumer-registration', { cache: 'no-store', credentials: 'same-origin' });
      const current = await statusResponse.json().catch(() => null); if (!statusResponse.ok) throw new Error(current?.error?.message || 'Consumer identity reconciliation failed.');
      setPayload(config.payload); setAuthentication(config.authentication); setStatus(current.status || EMPTY);
      setMessage(current.status?.registered ? 'The ACSM consumer identity already exists in IFSC. Duplicate registration is disabled.' : 'No ACSM consumer identity was found in IFSC. No registration has been sent.');
    } catch (error) { setPayload(null); setStatus(EMPTY); setMessage(error?.message || 'Consumer registration is unavailable.'); } finally { setBusy(false); }
  };
  useEffect(() => { if (adminAuthorized) load(); }, [adminAuthorized]); // eslint-disable-line react-hooks/exhaustive-deps
  const login = async (event) => { event.preventDefault(); if (!credential || busy) return; setBusy(true); setMessage(''); try { const response = await fetch('/api/data-space/registration/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) }); const body = await response.json().catch(() => null); if (!response.ok || body?.authenticated !== true) throw new Error(body?.error?.message || 'Authentication was rejected.'); setAdminAuthorized(true); } catch (error) { setAdminAuthorized(false); setMessage(error?.message || 'Administrator sign-in failed.'); } finally { setCredential(''); setBusy(false); } };
  const register = async () => { if (!adminAuthorized || !reviewed || !confirmed || status.registered || busy) return; setBusy(true); setMessage(''); try { const response = await fetch('/api/data-space/consumer-registration', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmed: true }) }); const body = await response.json().catch(() => null); if (!response.ok) throw new Error(body?.error?.message || 'Consumer registration failed.'); setStatus(body.status || EMPTY); setConfirmed(false); setReviewed(false); setMessage(body.duplicatePrevented ? 'Existing ACSM consumer identity reused; no duplicate POST was sent.' : body.diagnostics || 'ACSM consumer identity was confirmed by discovery.'); } catch (error) { setMessage(error?.message || 'Consumer registration failed.'); } finally { setBusy(false); } };
  const canConfirm = authentication?.organizationSecretConfigured === true && authentication?.organizationAuthorized === true && !status.registered;
  return <section className="data-resource-publication" aria-labelledby="consumer-registration-title">
    <div><span className="play-cps-eyebrow">Independent Data Space client</span><h4 id="consumer-registration-title">Register ACSM as Consumer</h4></div>
    <p className="dataspace-publication-note">Creates only the ACSM participant identity in IFSC. It does not publish system resources, create offers, negotiate contracts or issue tokens.</p>
    {!adminAuthorized ? <form className="dataspace-admin-login" onSubmit={login}><label>ACSM Administrative Credential<input type="password" value={credential} onChange={(event) => setCredential(event.target.value)} autoComplete="current-password" /></label><button type="submit" className="desc-btn" disabled={!credential || busy}>Sign In as Administrator</button></form> : <p className="cps-service-detail-message">Administrator Authenticated</p>}
    <div className="data-publication-fields"><label>Consumer Identity<input readOnly value={status.registered ? 'Registered' : 'Not registered'} /></label><label>Organization Identity<input readOnly value={status.participantId || 'Not assigned'} /></label><label>Federated Asset ID<input readOnly value={status.assetId || 'Not assigned'} /></label><label>Federation ID<input readOnly value={status.federationId || 'Not confirmed'} /></label><label>Sidecar Registered<input readOnly value={status.sidecarRegistered === true ? 'Yes' : status.sidecarRegistered === false ? 'No' : 'Not confirmed'} /></label><label>Published Resources<input readOnly value={status.resources?.length ? status.resources.join(', ') : 'None'} /></label></div>
    <div className="dataspace-publication-actions"><button type="button" className="desc-btn" onClick={() => { setReviewed(true); setConfirmed(false); }} disabled={!adminAuthorized || !payload || busy}>Review Consumer Registration</button><button type="button" className="modal-cancel-btn" onClick={load} disabled={!adminAuthorized || busy}>{busy ? 'Checking…' : 'Reconcile Identity'}</button></div>
    {reviewed && payload ? <><pre aria-label="Consumer Registration JSON">{JSON.stringify(payload, null, 2)}</pre><div className="dataspace-publication-confirm"><label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={!canConfirm} /> I confirm registration of ACSM-PPU-LAI as a consumer in IFSC without publishing resources.</label><button type="button" className="desc-btn" onClick={register} disabled={!confirmed || !canConfirm || busy}>Confirm Consumer Registration</button></div></> : null}
    {status.registered ? <p className="cps-service-detail-message">This confirmed participantId is resolved by Discovery Data at negotiation time.</p> : null}{message ? <p className="cps-service-detail-message" role="status">{message}</p> : null}
  </section>;
}
