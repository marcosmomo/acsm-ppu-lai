import { randomUUID } from 'node:crypto';
import { assertN1CaptureTargetAvailable, saveCognitiveCapture } from './capture-store.mjs';

export const POLICY = Object.freeze({
  consumerSlug: 'cpslai3',
  providerSlug: 'cpslai2',
  organization: 'IFSC-GASPAR',
  federation: 'IFSC',
  resourceId: 'cognitive',
  purpose: 'federated-cognitive-coordination',
});

const DATA_SPACE = 'https://dataspace-v2.vercel.app';
const EXPECTED_CONSUMER = 'urn:dataspace:participant:ifsc-gaspar:cpslai3';

export class AgentError extends Error {
  constructor(code, message, category = 'communication-failure') {
    super(message); this.name = 'AgentError'; this.code = code; this.category = category;
  }
}

const value = (input) => typeof input === 'string' ? input.trim() : '';
const list = (input) => Array.isArray(input) ? input : [];
const federationName = (record) => value(record?.federation?.name || record?.federationName || record?.federation);
const participantId = (record) => value(record?.participantId || record?.owner || record?.dataOwnerId);
const organization = (record) => value(record?.organization || record?.organizationName) ||
  (participantId(record).startsWith('urn:dataspace:participant:ifsc-gaspar:') ? POLICY.organization : '');
const resources = (record) => list(record?.resources).map((item) => typeof item === 'string' ? { id: item } : item);
const findRecord = (body, slug) => {
  if (body?.data && !Array.isArray(body.data) && typeof body.data === 'object') return findRecord(body.data, slug);
  const records = Array.isArray(body) ? body : list(body?.items || body?.assets || body?.results || body?.data || (body?.equipmentSlug ? [body] : []));
  return records.find((item) => value(item?.equipmentSlug || item?.slug) === slug) || null;
};

async function requestJson(fetchImpl, url, options, expected = 200) {
  let response;
  try { response = await fetchImpl(url, options); }
  catch { throw new AgentError('NETWORK_FAILURE', 'The federated endpoint could not be reached.'); }
  let body = null;
  try { body = await response.json(); } catch { /* handled below */ }
  if (response.status !== expected) throw new AgentError('REMOTE_HTTP_ERROR', `Federated endpoint returned HTTP ${response.status}.`);
  if (body === null) throw new AgentError('INVALID_JSON', 'Federated endpoint returned invalid JSON.');
  return { body, status: response.status };
}

function validateIdentity(record, slug, role) {
  if (!record) throw new AgentError(`${role.toUpperCase()}_NOT_FOUND`, `${role} was not found by Discovery.`, 'blocked-policy');
  if (value(record.equipmentSlug || record.slug) !== slug) throw new AgentError('IDENTITY_SLUG_MISMATCH', `${role} equipment identity is inconsistent.`, 'blocked-policy');
  if (organization(record) !== POLICY.organization) throw new AgentError('ORGANIZATION_MISMATCH', `${role} organization is not authorized.`, 'blocked-policy');
  if (federationName(record) !== POLICY.federation) throw new AgentError('FEDERATION_MISMATCH', `${role} federation is not authorized.`, 'blocked-policy');
  if (!participantId(record)) throw new AgentError('PARTICIPANT_ID_MISSING', `${role} federated identity is missing.`, 'blocked-policy');
}

function cognitiveUrl(record) {
  const resource = resources(record).find((item) => value(item?.id || item?.resourceId) === POLICY.resourceId);
  return value(resource?.url || resource?.resourceUrl || record?.resourceUrls?.[POLICY.resourceId]);
}

function countRecords(body) {
  if (Array.isArray(body)) return body.length;
  for (const key of ['records', 'items', 'results', 'data', 'knowledge']) if (Array.isArray(body?.[key])) return body[key].length;
  return 0;
}

export function createFederatedAgent({ fetchImpl = fetch, now = Date.now, uuid = randomUUID, logger = () => {},
  captureWriter = saveCognitiveCapture, capturePreflight = assertN1CaptureTargetAvailable } = {}) {
  let attempted = false;
  return async function runOnce({ m2mKey, sidecarSecret, liveEnabled, needCognitive, captureCognitive = false } = {}) {
    if (attempted) throw new AgentError('EXECUTION_ALREADY_ATTEMPTED', 'This agent instance already performed its single attempt.', 'blocked-policy');
    attempted = true;
    const evidence = { executionId: uuid(), startedAt: new Date(now()).toISOString(), finishedAt: null,
      consumer: POLICY.consumerSlug, provider: POLICY.providerSlug, federationId: null, assetId: null,
      resourceId: POLICY.resourceId, contractRef: null, negotiationStatus: 'not-started',
      deliveredToSidecar: false, readHttpStatus: null, recordCount: 0, captureStatus: captureCognitive ? 'pending' : 'disabled',
      outcome: null, errors: [] };
    const stage = (name) => logger({ executionId: evidence.executionId, stage: name });
    try {
      if (!liveEnabled) throw new AgentError('LIVE_EXECUTION_DISABLED', 'Real N1 execution requires explicit authorization.', 'configuration-blocked');
      if (!needCognitive) throw new AgentError('LOCAL_NEED_NOT_DETECTED', 'The explicit local cognitive-information rule is not active.', 'blocked-policy');
      if (!value(m2mKey) || !value(sidecarSecret)) throw new AgentError('M2M_CREDENTIALS_MISSING', 'Dedicated agent M2M credentials are not configured.', 'configuration-blocked');
      if (captureCognitive) {
        try { await capturePreflight(); }
        catch (error) {
          const code = error?.code === 'CAPTURE_FILE_EXISTS' ? 'CAPTURE_FILE_EXISTS' : 'CAPTURE_TARGET_UNAVAILABLE';
          throw new AgentError(code, code === 'CAPTURE_FILE_EXISTS'
            ? 'An N1 capture already exists; capture is blocked before negotiation.'
            : 'The N1 capture target is unavailable.', 'configuration-blocked');
        }
      }
      const readHeaders = { Accept: 'application/json', 'X-M2M-Key': m2mKey };

      stage('discovery');
      const provider = findRecord((await requestJson(fetchImpl, `${DATA_SPACE}/api/m2m/discover?slug=${POLICY.providerSlug}`, { headers: readHeaders })).body, POLICY.providerSlug);
      const consumer = findRecord((await requestJson(fetchImpl, `${DATA_SPACE}/api/m2m/discover?slug=${POLICY.consumerSlug}`, { headers: readHeaders })).body, POLICY.consumerSlug);
      validateIdentity(provider, POLICY.providerSlug, 'provider'); validateIdentity(consumer, POLICY.consumerSlug, 'consumer');
      if (participantId(consumer) !== EXPECTED_CONSUMER) throw new AgentError('CONSUMER_IDENTITY_MISMATCH', 'CPS-LAI-03 participant identity is not the reconciled identity.', 'blocked-policy');
      const resourceUrl = cognitiveUrl(provider);
      if (!resourceUrl) throw new AgentError('RESOURCE_NOT_FOUND', 'The cognitive resource was not published by CPS-LAI-02.', 'blocked-policy');
      evidence.assetId = value(provider.assetId || provider.id); evidence.federationId = value(provider?.federation?.id || provider?.federationId);
      if (!evidence.assetId) throw new AgentError('ASSET_ID_MISSING', 'Provider asset identity is missing.', 'blocked-policy');

      stage('offer');
      const offerBody = (await requestJson(fetchImpl, `${DATA_SPACE}/api/m2m/offer?assetId=${encodeURIComponent(evidence.assetId)}`, { headers: readHeaders })).body;
      const offer = offerBody?.data && typeof offerBody.data === 'object' ? offerBody.data : offerBody;
      if (value(offer?.assetId || offer?.asset?.id) && value(offer?.assetId || offer?.asset?.id) !== evidence.assetId) throw new AgentError('OFFER_ASSET_MISMATCH', 'Offer refers to another asset.', 'blocked-policy');
      if (value(offer?.negotiation) !== 'automatic' || offer?.directives?.requiresManualApproval === true) throw new AgentError('MANUAL_APPROVAL_REQUIRED', 'Offer does not authorize autonomous negotiation.', 'blocked-policy');
      const offered = list(offer?.resources).map((item) => value(typeof item === 'string' ? item : item?.id || item?.resourceId));
      if (!offered.includes(POLICY.resourceId)) throw new AgentError('RESOURCE_NOT_OFFERED', 'Offer does not include cognitive.', 'blocked-policy');
      if (offer?.directives?.purposeBinding === true && !POLICY.purpose) throw new AgentError('PURPOSE_INCOMPATIBLE', 'Offer purpose cannot be satisfied by local policy.', 'blocked-policy');
      const allowedPurposes = list(offer?.directives?.allowedPurposes).map(value).filter(Boolean);
      if (offer?.directives?.purposeBinding === true && allowedPurposes.length && !allowedPurposes.includes(POLICY.purpose))
        throw new AgentError('PURPOSE_INCOMPATIBLE', 'Offer purpose is incompatible with local policy.', 'blocked-policy');

      const headers = { 'Content-Type': 'application/json', 'X-M2M-Key': m2mKey, 'X-Sidecar-Secret': sidecarSecret };
      stage('negotiation');
      const negotiationBody = (await requestJson(fetchImpl, `${DATA_SPACE}/api/m2m/negotiate`, { method: 'POST', headers, body: JSON.stringify({
        consumerParticipantId: participantId(consumer), consumerName: 'CPS-LAI-03', targetAssetId: evidence.assetId,
        purpose: offer?.directives?.purposeBinding === true ? POLICY.purpose : undefined, resources: [POLICY.resourceId],
      }) })).body;
      const negotiation = negotiationBody?.data && typeof negotiationBody.data === 'object' ? negotiationBody.data : negotiationBody;
      evidence.negotiationStatus = value(negotiation?.status) || 'unknown'; evidence.contractRef = value(negotiation?.contractRef);
      const token = value(negotiation?.token); const expiresAt = Date.parse(value(negotiation?.expiresAt || negotiation?.tokenValidUntil));
      if (!token || !evidence.contractRef) throw new AgentError('NEGOTIATION_CREDENTIAL_MISSING', 'Negotiation did not return a usable in-memory credential.');
      if (!Number.isFinite(expiresAt) || expiresAt <= now()) throw new AgentError('TOKEN_EXPIRED', 'Negotiated credential is expired.');
      if (!value(negotiation?.sidecarTokenId)) throw new AgentError('TOKEN_NOT_DELIVERED', 'Credential was not delivered to the Sidecar.');

      stage('agreement');
      const agreementBody = (await requestJson(fetchImpl, `${DATA_SPACE}/api/m2m/agreement?contractRef=${encodeURIComponent(evidence.contractRef)}`, { headers })).body;
      const agreement = agreementBody?.data && typeof agreementBody.data === 'object' ? agreementBody.data : agreementBody;
      const agreementRecord = agreement?.agreement && typeof agreement.agreement === 'object' ? agreement.agreement : agreement;
      if (value(agreementRecord?.assetId) && value(agreementRecord.assetId) !== evidence.assetId)
        throw new AgentError('AGREEMENT_IDENTITY_MISMATCH', 'Agreement asset does not match the discovered provider.', 'blocked-policy');
      if (value(agreementRecord?.consumer) && value(agreementRecord.consumer) !== participantId(consumer))
        throw new AgentError('AGREEMENT_IDENTITY_MISMATCH', 'Agreement consumer does not match CPS-LAI-03.', 'blocked-policy');
      if (value(agreementRecord?.provider) && value(agreementRecord.provider) !== participantId(provider))
        throw new AgentError('AGREEMENT_IDENTITY_MISMATCH', 'Agreement provider does not match CPS-LAI-02.', 'blocked-policy');
      const agreementResources = list(agreementRecord?.resources).map((item) => value(item?.id || item));
      if (agreementResources.length && (agreementResources.length !== 1 || agreementResources[0] !== POLICY.resourceId))
        throw new AgentError('AGREEMENT_RESOURCE_MISMATCH', 'Agreement grants resources outside local policy.', 'blocked-policy');
      const tokenInfo = list(agreement?.tokens).find((item) => value(item?.sidecarTokenId) === value(negotiation.sidecarTokenId));
      evidence.deliveredToSidecar = tokenInfo?.deliveredToSidecar === true;
      const tokenExpiry = Date.parse(value(tokenInfo?.expiresAt || negotiation?.expiresAt || negotiation?.tokenValidUntil));
      if (value(agreement?.effectiveStatus) !== 'active' || value(agreement?.credential?.status) === 'revoked' ||
          value(tokenInfo?.status) === 'revoked' || (Number.isFinite(tokenExpiry) && tokenExpiry <= now()) || !evidence.deliveredToSidecar)
        throw new AgentError('AGREEMENT_NOT_ACTIVE', 'Agreement or Sidecar delivery is not active.');

      const consumeUrl = value(negotiation?.resourceUrls?.[POLICY.resourceId]);
      let parsed;
      try { parsed = new URL(consumeUrl); } catch { throw new AgentError('UNSAFE_RESOURCE_URL', 'Negotiation returned an invalid resource URL.', 'blocked-policy'); }
      if (consumeUrl !== resourceUrl || parsed.protocol !== 'https:' || parsed.pathname !== `/api/proxy/${POLICY.providerSlug}/${POLICY.resourceId}`)
        throw new AgentError('UNSAFE_RESOURCE_URL', 'Resource URL is not the discovered authorized Sidecar proxy.', 'blocked-policy');
      stage('consume');
      const response = await fetchImpl(consumeUrl, { headers: { Authorization: `Bearer ${token}` } });
      evidence.readHttpStatus = response.status;
      if (!response.ok) throw new AgentError('SIDECAR_READ_FAILED', `Sidecar read failed with HTTP ${response.status}.`);
      const body = await response.json(); evidence.recordCount = countRecords(body);
      if (evidence.recordCount < 1) throw new AgentError('COGNITIVE_CONTENT_EMPTY', 'HTTP 200 did not contain cognitive records.');
      evidence.outcome = 'success';
      if (captureCognitive) {
        try {
          await captureWriter(body, {
            provider: POLICY.providerSlug,
            consumer: POLICY.consumerSlug,
            resourceId: POLICY.resourceId,
            assetId: evidence.assetId,
            contractRef: evidence.contractRef,
          }, { sensitiveValues: [m2mKey, sidecarSecret, token], now });
          evidence.captureStatus = 'saved';
        } catch (error) {
          const allowedCodes = new Set(['CAPTURE_FILE_EXISTS', 'CAPTURE_CONTAINS_SENSITIVE_DATA', 'CAPTURE_SOURCE_INVALID', 'CAPTURE_PAYLOAD_INVALID']);
          const code = allowedCodes.has(error?.code) ? error.code : 'CAPTURE_WRITE_FAILED';
          evidence.captureStatus = 'failed';
          evidence.errors.push({ code, message: code === 'CAPTURE_FILE_EXISTS'
            ? 'An N1 capture already exists; it was not overwritten.'
            : code === 'CAPTURE_CONTAINS_SENSITIVE_DATA'
              ? 'The cognitive response contained credential-like material and was not saved.'
              : 'The authorized cognitive response could not be saved.' });
        }
      }
    } catch (error) {
      const safe = error instanceof AgentError ? error : new AgentError('UNEXPECTED_FAILURE', 'Unexpected agent failure.');
      evidence.outcome = safe.category; evidence.errors.push({ code: safe.code, message: safe.message });
    } finally { evidence.finishedAt = new Date(now()).toISOString(); }
    return evidence;
  };
}
