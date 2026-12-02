'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DATA_PUBLICATION_PROVIDERS, prepareResourcePublication, publicationResources, validateSidecarEndpoint } from '../lib/acsm/dataResourcePublication.mjs';

const EMPTY_STATUS = Object.freeze({ registeredInCatalog: false, resourcesMatch: false, updateBlocked: false, additiveUpdateAllowed: false, desiredResourceIds: [], publishedResourceIds: [], resourcesToAdd: [], resourcesToRemove: [], assetId: null, participantId: null, federationId: null, sidecarRegistered: null, sidecarRegistration: { status: 'not-confirmed', synchronizedResourceCount: 0, totalPublishedResources: 0 }, contractOfferId: null });
const EMPTY_SEMANTIC_METADATA = Object.freeze({ available: false, publicationEligible: false, eclassIrdi: '', absenceReason: null });

const sidecarRegistrationLabel = (value) => ({ confirmed: 'Confirmed', 'partially-synchronized': 'Partially synchronized', 'not-registered': 'Not registered', 'not-confirmed': 'Not confirmed' }[value] || 'Not confirmed');

export default function DataResourcePublicationPanel({ pinnedProviderId = '' } = {}) {
  const [providerId, setProviderId] = useState(pinnedProviderId || 'cpslai1');
  const [selectedResourceIds, setSelectedResourceIds] = useState([]);
  const [organization, setOrganization] = useState('IFSC-GASPAR');
  const [federationName, setFederationName] = useState('IFSC');
  const [sidecarEndpoint, setSidecarEndpoint] = useState('');
  const [allowedSidecarHosts, setAllowedSidecarHosts] = useState([]);
  const [federationAction, setFederationAction] = useState('joinByName');
  const [accessTokenTtlMinutes, setAccessTokenTtlMinutes] = useState(30);
  const [purposeBinding, setPurposeBinding] = useState(false);
  const [review, setReview] = useState(null);
  const [status, setStatus] = useState(EMPTY_STATUS);
  const [secretConfigured, setSecretConfigured] = useState(null);
  const [organizationAuthorized, setOrganizationAuthorized] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [credential, setCredential] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingCatalog, setCheckingCatalog] = useState(false);
  const [memberships, setMemberships] = useState([]);
  const [selectedFederationId, setSelectedFederationId] = useState('');
  const [additionalResourceIds, setAdditionalResourceIds] = useState([]);
  const [additionalReview, setAdditionalReview] = useState(null);
  const [additionalConfirmed, setAdditionalConfirmed] = useState(false);
  const [semanticMetadata, setSemanticMetadata] = useState(EMPTY_SEMANTIC_METADATA);
  const [semanticMetadataLoading, setSemanticMetadataLoading] = useState(false);
  const [semanticMetadataState, setSemanticMetadataState] = useState('awaiting-authentication');
  const [sidecarConfigurationState, setSidecarConfigurationState] = useState('awaiting-authentication');
  const resources = useMemo(() => publicationResources(providerId), [providerId]);
  const provider = DATA_PUBLICATION_PROVIDERS.find((item) => item.id === providerId);
  const selectedMembership = memberships.find((item) => item.federationId === selectedFederationId) || null;
  const publishedInSelected = selectedMembership?.resources || [];
  const resourcesAvailableToAdd = resources.filter((resource) => !publishedInSelected.includes(resource.id));
  const confirmationBlockReason = !adminAuthorized
    ? 'Administrator authentication is required before confirmation.'
    : checkingCatalog
      ? 'Catalog reconciliation must finish before confirmation.'
      : status.updateBlocked
        ? 'Confirmation is disabled because the selection omits existing resources; replacement or removal is not permitted in this flow.'
        : secretConfigured !== true
          ? 'Confirmation is disabled until the organization Sidecar secret is confirmed server-side.'
          : organizationAuthorized !== true
            ? 'Confirmation is disabled until the selected organization is authorized by the configured Sidecar secret.'
            : '';

  useEffect(() => {
    fetch('/api/data-space/registration/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => setAdminAuthorized(response.ok && body?.authenticated === true))
      .catch(() => setAdminAuthorized(false));
  }, []);

  useEffect(() => {
    if (!adminAuthorized) { setSidecarConfigurationState('awaiting-authentication'); return undefined; }
    const controller = new AbortController();
    setSidecarConfigurationState('loading');
    fetch('/api/data-space/resource-publication?configuration=true', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (!response.ok) throw new Error(body?.error?.message || 'Unable to load the public Sidecar configuration.');
        setAllowedSidecarHosts(body.allowedSidecarHosts || []);
        setSidecarEndpoint((current) => current || body.sidecarEndpoint || '');
        setSidecarConfigurationState('loaded');
      })
      .catch((error) => { if (!controller.signal.aborted) { setSidecarConfigurationState('error'); setMessage(error?.message || 'Unable to load the public Sidecar configuration.'); } });
    return () => controller.abort();
  }, [adminAuthorized]);

  useEffect(() => {
    if (!adminAuthorized || !providerId) {
      setSemanticMetadata(EMPTY_SEMANTIC_METADATA);
      setSemanticMetadataState(adminAuthorized ? 'no-approved-classification' : 'awaiting-authentication');
      return undefined;
    }
    const controller = new AbortController();
    setSemanticMetadataLoading(true);
    setSemanticMetadataState('loading');
    fetch(`/api/data-space/resource-publication?mode=semantic&providerId=${encodeURIComponent(providerId)}`, {
      cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
    })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (!response.ok) throw new Error(body?.error?.message || 'Unable to resolve official AAS semantic metadata.');
        if (!controller.signal.aborted) {
          const resolved = body?.semanticMetadata || EMPTY_SEMANTIC_METADATA;
          setSemanticMetadata(resolved);
          setSemanticMetadataState(resolved.publicationEligible ? 'verified' : 'no-approved-classification');
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setSemanticMetadata({
          ...EMPTY_SEMANTIC_METADATA,
          absenceReason: { message: error?.message || 'Official AAS semantic metadata is unavailable.' },
        });
        if (!controller.signal.aborted) setSemanticMetadataState('retrieval-failed');
      })
      .finally(() => { if (!controller.signal.aborted) setSemanticMetadataLoading(false); });
    return () => controller.abort();
  }, [adminAuthorized, providerId]);

  const loadMemberships = useCallback(async (signal) => {
    if (!adminAuthorized || !providerId) return;
    const response = await fetch(`/api/data-space/resource-publication?mode=memberships&providerId=${encodeURIComponent(providerId)}`, { cache: 'no-store', credentials: 'same-origin', signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.error?.message || 'Unable to load official memberships.');
    setMemberships(Array.isArray(body?.memberships) ? body.memberships : []);
  }, [adminAuthorized, providerId]);

  useEffect(() => {
    if (!adminAuthorized || !providerId) { setMemberships([]); return undefined; }
    const controller = new AbortController();
    loadMemberships(controller.signal).catch((error) => { if (!controller.signal.aborted) setMessage(error?.message || 'Unable to load official memberships.'); });
    return () => controller.abort();
  }, [adminAuthorized, providerId, loadMemberships]);

  useEffect(() => {
    if (!adminAuthorized || !providerId || !selectedResourceIds.length || !organization.trim() || !federationName.trim()) {
      setStatus(EMPTY_STATUS);
      return undefined;
    }
    const controller = new AbortController();
    const reconcile = async () => {
      setCheckingCatalog(true);
      try {
        const query = new URLSearchParams({ providerId, organization: organization.trim(), federationName: federationName.trim(), federationAction, accessTokenTtlMinutes: String(accessTokenTtlMinutes), purposeBinding: String(purposeBinding) });
        selectedResourceIds.forEach((id) => query.append('resourceId', id));
        const response = await fetch(`/api/data-space/resource-publication?${query}`, { method: 'GET', cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error?.message || 'Unable to check the federated catalog.');
        if (!controller.signal.aborted) {
          setStatus(body.status || EMPTY_STATUS);
          const resolvedSemanticMetadata = body.plan?.semanticMetadata || EMPTY_SEMANTIC_METADATA;
          setSemanticMetadata(resolvedSemanticMetadata);
          setSemanticMetadataState(resolvedSemanticMetadata.publicationEligible ? 'verified' : 'no-approved-classification');
          setSecretConfigured(body.authentication?.organizationSecretConfigured === true);
          setOrganizationAuthorized(body.authentication?.selectedOrganizationAuthorized === true);
          if (body.status?.updateBlocked) setMessage('This selection omits an existing resource. Replacement/removal is blocked; include all published resources to continue.');
          else if (body.status?.resourcesMatch) setMessage('The existing provider registration already contains exactly the selected resources.');
          else if (body.status?.additiveUpdateAllowed) setMessage('Additive update available. The complete resources[] set preserves existing resources and adds only the reviewed resources.');
          else setMessage('No existing provider registration was found for this organization and equipment slug.');
        }
      } catch (error) {
        if (!controller.signal.aborted) { setStatus(EMPTY_STATUS); setMessage(error?.message || 'Unable to check the federated catalog.'); }
      } finally { if (!controller.signal.aborted) setCheckingCatalog(false); }
    };
    reconcile();
    return () => controller.abort();
  }, [adminAuthorized, providerId, selectedResourceIds, organization, federationName, federationAction, accessTokenTtlMinutes, purposeBinding]);

  const invalidateReview = () => { setReview(null); setConfirmed(false); };
  const selectProvider = (event) => {
    if (pinnedProviderId) return;
    setProviderId(event.target.value);
    setSelectedResourceIds([]);
    setStatus(EMPTY_STATUS);
    setMessage('');
    setMemberships([]); setSelectedFederationId(''); setAdditionalResourceIds([]); setAdditionalReview(null); setAdditionalConfirmed(false);
    setSemanticMetadata(EMPTY_SEMANTIC_METADATA);
    setSemanticMetadataState(adminAuthorized ? 'loading' : 'awaiting-authentication');
    invalidateReview();
  };
  const selectAdditionalFederation = (event) => { setSelectedFederationId(event.target.value); setAdditionalResourceIds([]); setAdditionalReview(null); setAdditionalConfirmed(false); setMessage(''); };
  const toggleAdditionalResource = (resourceId) => { setAdditionalResourceIds((current) => current.includes(resourceId) ? current.filter((id) => id !== resourceId) : [...current, resourceId]); setAdditionalReview(null); setAdditionalConfirmed(false); };
  const reviewAdditional = () => {
    if (!selectedMembership || selectedMembership.isOrigin !== false || selectedMembership.status !== 'active' || !Number.isInteger(selectedMembership.version) || !additionalResourceIds.length) return;
    setAdditionalReview({ organization: 'IFSC-GASPAR', equipmentSlug: providerId, addResources: additionalResourceIds, expectedVersion: selectedMembership.version });
    setAdditionalConfirmed(false); setMessage('Review only. No PATCH has been sent.');
  };
  const addResources = async () => {
    if (!additionalConfirmed || !additionalReview || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/data-space/resource-publication', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId, federationId: selectedFederationId, organization: 'IFSC-GASPAR', addResources: additionalResourceIds, confirmed: true }) });
      const body = await response.json().catch(() => null); if (!response.ok) throw new Error(body?.error?.message || 'Add Resources failed.');
      setAdditionalReview(null); setAdditionalConfirmed(false); setAdditionalResourceIds([]); await loadMemberships();
      setMessage(`Membership reconciled at version ${body?.membership?.version ?? 'Not confirmed'}. Existing resources were preserved.`);
    } catch (error) { setMessage(error?.message || 'Add Resources failed. Refresh memberships before trying again.'); }
    finally { setBusy(false); }
  };
  const toggleResource = (resourceId) => {
    setSelectedResourceIds((current) => current.includes(resourceId) ? current.filter((id) => id !== resourceId) : [...current, resourceId]);
    invalidateReview();
  };
  const login = async (event) => {
    event.preventDefault(); if (!credential || busy) return;
    setBusy(true); setAuthError('');
    try {
      const response = await fetch('/api/data-space/registration/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.authenticated !== true) throw new Error(body?.error?.message || 'Authentication was rejected.');
      setAdminAuthorized(true);
    } catch (error) { setAdminAuthorized(false); setAuthError(error?.message || 'Administrator sign-in failed.'); }
    finally { setCredential(''); setBusy(false); }
  };
  const selection = () => ({ providerId, resourceIds: selectedResourceIds, organization: organization.trim(), federationName: federationName.trim(), sidecarEndpoint: sidecarEndpoint.trim(), federationAction, governance: { accessTokenTtlMinutes: Number(accessTokenTtlMinutes), purposeBinding } });
  const prepare = () => {
    setMessage(''); setConfirmed(false);
    try {
      const validatedEndpoint = validateSidecarEndpoint(sidecarEndpoint, allowedSidecarHosts);
      const local = prepareResourcePublication({ ...selection(), semanticMetadata, sidecarEndpoint: validatedEndpoint });
      setReview(local);
      setMessage(status.resourcesMatch
        ? 'Review only: the same resource set is already registered and will not be duplicated.'
        : status.additiveUpdateAllowed
          ? 'Review the additive update. Existing resources remain in the complete resources[] payload; governance values shown in JSON will be explicitly reapplied.'
          : 'Review the provider-level registration before explicit confirmation.');
    } catch (error) { setReview(null); setMessage(error?.message || 'Unable to prepare publication.'); }
  };
  const publish = async () => {
    if (!adminAuthorized || !confirmed || !review || busy || secretConfigured !== true || organizationAuthorized !== true || status.updateBlocked) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/data-space/resource-publication', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...selection(), confirmed: true }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message || 'Provider publication failed.');
      setReview(body.plan); setStatus(body.status || EMPTY_STATUS); setConfirmed(false);
      setMessage(body.duplicatePrevented ? 'Existing equivalent registration preserved; no M2M POST was executed.' : body.fullyVerified ? 'Provider, resources and Sidecar association were reconciled successfully.' : body.diagnostics || 'Catalog registration was reconciled, but Sidecar association was not confirmed.');
    } catch (error) { setMessage(error?.message || 'Provider publication failed.'); }
    finally { setBusy(false); }
  };

  const semanticFallback = semanticMetadataState === 'awaiting-authentication'
    ? 'Awaiting administrator authentication'
    : semanticMetadataState === 'loading'
      ? 'Loading semantic metadata'
      : semanticMetadataState === 'retrieval-failed'
        ? 'Metadata retrieval failed'
        : 'Not declared';
  const sidecarPlaceholder = sidecarConfigurationState === 'awaiting-authentication'
    ? 'Awaiting administrator authentication'
    : sidecarConfigurationState === 'loading'
      ? 'Loading Sidecar configuration'
      : sidecarConfigurationState === 'error'
        ? 'Sidecar configuration retrieval failed'
        : 'https://your-sidecar.example';

  return <section className="data-resource-publication" aria-labelledby="data-publication-title">
    <div><span className="play-cps-eyebrow">Owner-managed federated publication</span><h4 id="data-publication-title">Data Publication</h4></div>
    <div className="data-publication-steps">Select Provider → Select Federation → Select Resources → Configure Usage Conditions → Review Publication → Confirm Publication</div>
    {!adminAuthorized ? <form className="dataspace-admin-login" onSubmit={login}>
      <label>ACSM Administrative Credential<input type="password" value={credential} onChange={(event) => setCredential(event.target.value)} autoComplete="current-password" maxLength={4096} /></label>
      <button type="submit" className="desc-btn" disabled={!credential || busy}>{busy ? 'Signing In…' : 'Sign In as Administrator'}</button>
      {authError ? <p className="dataspace-publication-error" role="alert">{authError}</p> : null}
    </form> : <p className="cps-service-detail-message">Administrator Authenticated</p>}
    <div className="data-publication-fields">
      <label>Data Provider<select value={providerId} onChange={selectProvider} disabled={Boolean(pinnedProviderId)} aria-label={pinnedProviderId ? `Data Provider fixed to ${pinnedProviderId}` : 'Data Provider'}><option value="">Select one provider</option>{DATA_PUBLICATION_PROVIDERS.filter((item) => !pinnedProviderId || item.id === pinnedProviderId).map((item) => <option key={item.id} value={item.id}>{item.name} — {item.id}</option>)}</select></label>
      <label>Federation<input value={federationName} onChange={(event) => { setFederationName(event.target.value); setStatus(EMPTY_STATUS); setMessage(''); invalidateReview(); }} placeholder="Federation name" /></label>
      <label>Federation Registration<select value={federationAction} onChange={(event) => { setFederationAction(event.target.value); invalidateReview(); }}><option value="create">Create new federation{federationName.trim() ? `: ${federationName.trim()}` : ''}</option><option value="joinByName">Join existing federation by name{federationName.trim() ? `: ${federationName.trim()}` : ''}</option></select></label>
      <label>Owner / Organization<input value={organization} onChange={(event) => { setOrganization(event.target.value); setStatus(EMPTY_STATUS); setSecretConfigured(null); setOrganizationAuthorized(null); setMessage(''); invalidateReview(); }} placeholder="Organization name" /></label>
      <label className="is-wide">Sidecar HTTPS Endpoint<input type="url" value={sidecarEndpoint} onChange={(event) => { setSidecarEndpoint(event.target.value); setStatus(EMPTY_STATUS); setMessage(''); invalidateReview(); }} placeholder={sidecarPlaceholder} autoComplete="url" /></label>
      <label>Original Equipment Slug<input readOnly value={provider?.id || ''} /></label>
      <label>Base URL<input readOnly value={provider?.baseUrl || ''} /></label>
      <label>Asset Type<input readOnly value={provider?.assetType || ''} /></label>
      <label>ECLASS IRDI<input readOnly value={semanticMetadata.eclassIrdi || ''} placeholder={semanticMetadataState === 'no-approved-classification' ? 'No verified IRDI — sent empty' : semanticFallback} /></label>
      <label>Classification<input readOnly value={semanticMetadata.classificationName || semanticFallback} /></label>
      <label>Classification Code<input readOnly value={semanticMetadata.classificationCode || semanticFallback} /></label>
      <label>ECLASS Release<input readOnly value={semanticMetadata.eclassRelease || semanticFallback} /></label>
      <label>Semantic Metadata Source<input readOnly value={semanticMetadata.semanticMetadataSource || semanticFallback} /></label>
      <label>AAS Version/Revision<input readOnly value={semanticMetadata.aasVersion && semanticMetadata.aasRevision ? `${semanticMetadata.aasVersion}.${semanticMetadata.aasRevision}` : semanticFallback} /></label>
      <label>Classification Status<input readOnly value={semanticMetadata.validationStatus || (semanticMetadataState === 'no-approved-classification' ? 'Not approved' : semanticFallback)} /></label>
      <label>Classification Scope<input readOnly value={semanticMetadata.classificationScopeLabel || semanticFallback} /></label>
      {semanticMetadataState === 'no-approved-classification' ? <p className="data-publication-semantic-note">{semanticMetadata.absenceReason?.message || 'No approved ECLASS classification is available from an active official AAS. Publication remains available with an empty IRDI.'}</p> : null}
      {semanticMetadataState === 'retrieval-failed' ? <p className="dataspace-publication-error" role="alert">{semanticMetadata.absenceReason?.message || 'Metadata retrieval failed.'}</p> : null}
      <label className="is-wide">Capabilities<input readOnly value={selectedResourceIds.join(', ')} placeholder="Derived from selected resource IDs" /></label>
      <label>Access Token TTL (minutes)<input type="number" min="1" max="1440" value={accessTokenTtlMinutes} onChange={(event) => { setAccessTokenTtlMinutes(event.target.value); invalidateReview(); }} /></label>
      <label>Purpose Binding<select value={purposeBinding ? 'true' : 'false'} onChange={(event) => { setPurposeBinding(event.target.value === 'true'); invalidateReview(); }}><option value="false">Disabled</option><option value="true">Required</option></select></label>
    </div>
    <fieldset className="federated-resource-options"><legend>Resources available locally — select only those to publish</legend>{resources.map((resource) => <label key={resource.id} className="federated-resource-option"><input type="checkbox" checked={selectedResourceIds.includes(resource.id)} onChange={() => toggleResource(resource.id)} /><span><strong>{resource.name}</strong><small>{resource.id} → {resource.path}</small>{resource.description ? <small>{resource.description}</small> : null}</span></label>)}</fieldset>
    <div className="data-publication-fields">
      <label>Organization Secret<input readOnly value={secretConfigured === null ? 'Not checked' : secretConfigured ? 'Configured server-side' : 'Missing — publication blocked'} /></label>
      <label>Organization Authorization<input readOnly value={organizationAuthorized === null ? 'Not checked' : organizationAuthorized ? 'Authorized by configured secret' : 'Not authorized — publication blocked'} /></label>
      <label>Organization Identity<input readOnly value={checkingCatalog ? 'Loading…' : status.participantId || 'Not confirmed'} /></label>
      <label>Registered in Catalog<input readOnly value={checkingCatalog ? 'Loading…' : status.registeredInCatalog ? 'Yes' : 'No'} /></label>
      <label>Resources Effectively Published<input readOnly value={checkingCatalog ? 'Loading…' : status.publishedResourceIds?.join(', ') || 'None confirmed'} /></label>
      <label>Sidecar Registered<input readOnly value={checkingCatalog ? 'Loading…' : sidecarRegistrationLabel(status.sidecarRegistration?.status)} /></label>
      <label>Resource Synchronization<input readOnly value={checkingCatalog ? 'Loading…' : `${status.sidecarRegistration?.synchronizedResourceCount ?? 0}/${status.sidecarRegistration?.totalPublishedResources ?? status.publishedResourceIds?.length ?? 0}`} /></label>
      <label>Federated Asset ID<input readOnly value={checkingCatalog ? 'Loading…' : status.assetId || 'Not assigned'} /></label>
      <label>Federation ID<input readOnly value={checkingCatalog ? 'Loading…' : status.federationId || 'Not confirmed'} /></label>
      <label>Contract Offer ID<input readOnly value={checkingCatalog ? 'Loading…' : status.contractOfferId || 'Not returned'} /></label>
    </div>
    {status.registeredInCatalog ? <div className={status.updateBlocked ? 'dataspace-publication-error' : 'dataspace-publication-status'} role={status.updateBlocked ? 'alert' : 'status'}>
      <strong>Existing registration update review</strong>
      <span>Existing resources: {status.publishedResourceIds.join(', ') || 'none'}.</span>
      <span>Resources to add: {status.resourcesToAdd.join(', ') || 'none'}.</span>
      <span>Resources that would be replaced/removed: {status.resourcesToRemove.join(', ') || 'none'}.</span>
      <span>{status.updateBlocked ? 'Update blocked: include every existing resource. No replacement or removal will be sent.' : 'The complete reviewed resources[] set preserves every existing resource. No resource removal is requested.'}</span>
    </div> : null}
    <p className="dataspace-publication-note">Selection never publishes automatically. The organization secret remains on the ACSM backend and is omitted from this review.</p>
    <div className="dataspace-publication-actions"><button type="button" className="desc-btn" onClick={prepare} disabled={!adminAuthorized || !providerId || !selectedResourceIds.length || !organization.trim() || !federationName.trim() || !sidecarEndpoint.trim() || busy || checkingCatalog || semanticMetadataLoading}>{semanticMetadataLoading ? 'Loading Official AAS…' : checkingCatalog ? 'Checking Catalog…' : 'Review Publication JSON'}</button></div>
    {review ? <><pre aria-label="Provider Publication JSON">{JSON.stringify(review.registrationPayload, null, 2)}</pre><div className="dataspace-publication-confirm">
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={Boolean(confirmationBlockReason)} /> I confirm publication of {review.resources.length} selected resource(s) under the original equipment {review.equipmentSlug}, including the governance conditions shown in this review.</label>
      {confirmationBlockReason ? <p className="dataspace-publication-error" role="alert">{confirmationBlockReason}</p> : null}
      <button type="button" className="desc-btn" onClick={publish} disabled={!confirmed || Boolean(confirmationBlockReason) || busy}>{busy ? 'Publishing…' : 'Confirm Publication'}</button>
    </div></> : null}
    {message ? <p className="cps-service-detail-message" role="status">{message}</p> : null}
    <section className="api-catalog-section" aria-labelledby="additional-federation-publication-title">
      <h5 id="additional-federation-publication-title">Additional Federation — Add Resources</h5>
      <p>The original federation remains managed only by its existing registration flow. Missing memberships must be created in Federation Management before publication.</p>
      {memberships.map((membership) => <div className="federation-participant" key={membership.membershipId || membership.federationId}><strong>{membership.federationName || membership.federationId || 'Not confirmed'}</strong> — {membership.isOrigin === true ? 'Origin federation' : membership.isOrigin === false ? 'Additional federation' : 'Federation role not confirmed'}; status: {membership.status || 'Not confirmed'}; resources: {membership.resources?.join(', ') || 'None confirmed'}; version: {Number.isInteger(membership.version) ? membership.version : 'Not confirmed'}</div>)}
      <div className="data-publication-fields">
        <label>Selected CPS<input readOnly value={providerId} /></label>
        <label>Additional federation<select value={selectedFederationId} onChange={selectAdditionalFederation}><option value="">Select an official membership</option>{memberships.filter((membership) => membership.isOrigin === false).map((membership) => <option key={membership.membershipId || membership.federationId} value={membership.federationId}>{membership.federationName || membership.federationId}</option>)}</select></label>
        <label>Membership status<input readOnly value={selectedMembership?.status || 'Not selected'} /></label>
        <label>Membership version<input readOnly value={Number.isInteger(selectedMembership?.version) ? selectedMembership.version : 'Not confirmed'} /></label>
        <label>Published resources<input readOnly value={publishedInSelected.length ? publishedInSelected.join(', ') : 'None confirmed'} /></label>
      </div>
      {selectedMembership?.status === 'pending-approval' ? <p className="dataspace-publication-error" role="alert">Membership is pending approval. Publication is blocked.</p> : null}
      {selectedMembership && !Number.isInteger(selectedMembership.version) ? <p className="dataspace-publication-error" role="alert">Membership version is unavailable. Refresh before updating.</p> : null}
      <fieldset className="federated-resource-options"><legend>Resources available for inclusion</legend>{resourcesAvailableToAdd.map((resource) => <label key={resource.id} className="federated-resource-option"><input type="checkbox" checked={additionalResourceIds.includes(resource.id)} onChange={() => toggleAdditionalResource(resource.id)} disabled={selectedMembership?.status !== 'active' || selectedMembership?.isOrigin !== false || !Number.isInteger(selectedMembership?.version)} /><span><strong>{resource.name}</strong><small>{resource.id}</small></span></label>)}</fieldset>
      {!memberships.some((membership) => membership.isOrigin === false) ? <p>No additional official membership is available. Use Join Federation in Federation Management first.</p> : null}
      <button type="button" className="modal-cancel-btn" onClick={reviewAdditional} disabled={!additionalResourceIds.length || selectedMembership?.status !== 'active' || selectedMembership?.isOrigin !== false || !Number.isInteger(selectedMembership?.version)}>Review Add Resources JSON</button>
      {additionalReview ? <><pre aria-label="Add Resources JSON">{JSON.stringify(additionalReview, null, 2)}</pre><div className="dataspace-publication-confirm"><label><input type="checkbox" checked={additionalConfirmed} onChange={(event) => setAdditionalConfirmed(event.target.checked)} /> I explicitly confirm adding these resources without removing any existing resource.</label><button type="button" className="desc-btn" onClick={addResources} disabled={!additionalConfirmed || busy}>{busy ? 'Adding…' : 'Confirm Add Resources'}</button></div></> : null}
    </section>
  </section>;
}
