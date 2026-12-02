import { createHash } from 'node:crypto';
import { verifyDataSpaceAdminSession } from './dataSpacePublication.mjs';
import { resolveExternalConsumerIdentity } from './externalConsumerRegistration.mjs';

const DATA_SPACE_ROOT = 'https://dataspace-v2.vercel.app';
const CPS_IDS = new Set(['cpslai1', 'cpslai2', 'cpslai3']);
const ACSM_SYSTEM_ID = 'acsm-ppu-lai';
const MES_SYSTEM_ID = 'mes-lai-01';
const CONSUMER_IDENTITIES = Object.freeze({
  [ACSM_SYSTEM_ID]: { slug: ACSM_SYSTEM_ID, name: 'ACSM-PPU-LAI' },
  [MES_SYSTEM_ID]: { slug: MES_SYSTEM_ID, name: 'MES-LAI-01' },
});
const ACSM_RESOURCES = Object.freeze({
  description: 'description',
  data: 'data',
  services: 'services',
  'governance-profiles': 'governance/profiles',
  'governance-history': 'governance/history',
  'governance-pending-actions': 'governance/pending-actions',
  'hcm-episodes': 'hcm/episodes',
  'hcm-events': 'hcm/events',
  'hcm-knowledge': 'hcm/knowledge',
  'hcm-decisions': 'hcm/decisions',
  'hcm-effectiveness': 'hcm/effectiveness',
  'hcm-level2': 'hcm/level2',
  'analytics-latest': 'analytics/latest',
  'analytics-history': 'analytics/history',
});
const STORE_KEY = Symbol.for('acsm.data-space.federated-contracts');
const contracts = globalThis[STORE_KEY] || new Map();
if (!globalThis[STORE_KEY]) globalThis[STORE_KEY] = contracts;
const SELECTION_STORE_KEY = Symbol.for('acsm.data-space.discovery-selections');
const selections = globalThis[SELECTION_STORE_KEY] || new Map();
if (!globalThis[SELECTION_STORE_KEY]) globalThis[SELECTION_STORE_KEY] = selections;
const SELECTION_TTL_MS = 10 * 60 * 1000;

const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const text = (value) => typeof value === 'string' ? value.trim() : '';
const normalizeCpsId = (value) => text(value).toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([123])$/, 'cpslai$1');
const normalizeAssetId = (value) => [ACSM_SYSTEM_ID, MES_SYSTEM_ID].includes(text(value).toLowerCase())
  ? text(value).toLowerCase()
  : normalizeCpsId(value);

function records(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['items', 'results', 'equipments', 'assets', 'records']) if (Array.isArray(body?.[key])) return body[key];
  if (Array.isArray(body?.data)) return body.data;
  if (body?.data && typeof body.data === 'object') return records(body.data);
  return null;
}

function requireAssetId(value) {
  const assetId = normalizeAssetId(value);
  if (!CPS_IDS.has(assetId) && ![ACSM_SYSTEM_ID, MES_SYSTEM_ID].includes(assetId)) {
    throw fail(400, 'UNSUPPORTED_ASSET', 'Only CPS-LAI-01, CPS-LAI-02, CPS-LAI-03, ACSM-PPU-LAI and MES-LAI-01 are supported.');
  }
  return assetId;
}

function m2mHeaders(env) {
  const key = text(env.M2M_API_KEY);
  if (!key) throw fail(503, 'M2M_NOT_CONFIGURED', 'M2M access is not configured.');
  return { 'X-M2M-Key': key, Accept: 'application/json' };
}

function parseAllowedHosts(env) {
  const hosts = text(env.DATASPACE_ALLOWED_SIDECAR_HOSTS).split(',').map((host) => host.trim().toLowerCase()).filter(Boolean);
  if (!hosts.length) throw fail(503, 'SIDECAR_ALLOWLIST_NOT_CONFIGURED', 'The Sidecar hostname allowlist is not configured.');
  return hosts;
}

export function validateDiscoveredSidecarEndpoint(value, env = process.env) {
  let url;
  try { url = new URL(value); } catch { throw fail(502, 'INVALID_DISCOVERED_SIDECAR', 'The discovered Sidecar endpoint is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw fail(502, 'INVALID_DISCOVERED_SIDECAR', 'The discovered Sidecar endpoint is not an approved HTTPS origin.');
  }
  const hostname = url.hostname.toLowerCase();
  const allowed = parseAllowedHosts(env).some((entry) => entry.startsWith('*.')
    ? hostname.endsWith(entry.slice(1)) && hostname !== entry.slice(2)
    : hostname === entry);
  if (!allowed) throw fail(502, 'SIDECAR_HOST_NOT_ALLOWED', 'The discovered Sidecar hostname is not allowed.');
  return `https://${hostname}`;
}

function publicDiscovery(record, cpsId, env) {
  const slug = requireAssetId(record?.equipmentSlug || record?.slug);
  if (slug !== cpsId) throw fail(502, 'DISCOVERY_IDENTITY_MISMATCH', 'The discovered asset identity does not match the requested CPS.');
  const assetId = text(record?.assetId);
  const owner = text(record?.participantId || record?.owner || record?.dataOwnerId);
  if (!assetId || !owner) throw fail(502, 'DISCOVERY_RESPONSE_INVALID', 'The discovered asset is missing its asset or participant identity.');
  const sidecarEndpoint = validateDiscoveredSidecarEndpoint(record?.sidecarEndpoint, env);
  const resources = Array.isArray(record?.resources) ? record.resources.flatMap((resource) => {
    const id = text(resource?.id);
    if (!id) return [];
    return [Object.freeze({ id, name: text(resource?.name) || id, url: text(resource?.url || resource?.resourceUrl) || `${sidecarEndpoint}/api/proxy/${cpsId}/${id}` })];
  }) : [];
  return Object.freeze({
    equipmentSlug: cpsId,
    name: text(record?.name) || cpsId,
    description: text(record?.description) || null,
    equipmentType: text(record?.equipmentType || record?.assetType) || null,
    assetId,
    participantId: owner,
    federation: record?.federation && typeof record.federation === 'object' ? {
      id: text(record.federation.id) || null,
      name: text(record.federation.name) || null,
      type: text(record.federation.type || record.federation.admissionMode) || null,
    } : null,
    capabilities: Array.isArray(record?.capabilities) ? record.capabilities.map(text).filter(Boolean) : [],
    sidecarEndpoint,
    resources,
    availability: text(record?.status || record?.availability) || 'unknown',
  });
}

function publicSearchRecord(record) {
  const equipmentSlug = text(record?.equipmentSlug || record?.slug);
  const assetId = text(record?.assetId);
  if (!equipmentSlug || !assetId) return null;
  const normalized = normalizeAssetId(equipmentSlug);
  const federation = record?.federation && typeof record.federation === 'object' ? {
    id: text(record.federation.id) || null,
    name: text(record.federation.name) || null,
    type: text(record.federation.type || record.federation.admissionMode) || null,
  } : {
    id: text(record?.federationId) || null,
    name: text(record?.federationName || record?.federation) || null,
    type: null,
  };
  const resources = Array.isArray(record?.resources) ? record.resources.flatMap((resource) => {
    const id = text(resource?.id);
    if (!id) return [];
    return [Object.freeze({ id, name: text(resource?.name) || id, url: text(resource?.url || resource?.resourceUrl) || null })];
  }) : [];
  return Object.freeze({
    equipmentSlug,
    name: text(record?.name) || equipmentSlug,
    description: text(record?.description) || null,
    equipmentType: text(record?.equipmentType || record?.assetType) || null,
    organization: text(record?.organization || record?.organizationName) || null,
    participantId: text(record?.participantId || record?.owner || record?.dataOwnerId) || null,
    assetId,
    federation,
    capabilities: Array.isArray(record?.capabilities) ? record.capabilities.map(text).filter(Boolean) : [],
    availability: text(record?.status || record?.availability) || 'unknown',
    sidecarEndpoint: text(record?.sidecarEndpoint) || null,
    dataUrl: text(record?.dataUrl) || null,
    resources,
    federatedAccessSupported: CPS_IDS.has(normalized) || [ACSM_SYSTEM_ID, MES_SYSTEM_ID].includes(normalized),
  });
}

function sessionKey(request, env, now) {
  const cookie = request.headers.get('cookie') || '';
  if (!verifyDataSpaceAdminSession(cookie, env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET, now())) {
    throw fail(401, 'ADMIN_SESSION_REQUIRED', 'A valid ACSM administrator session is required.');
  }
  const session = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('acsm_admin_session='));
  return createHash('sha256').update(session).digest('base64url');
}

function contractKey(ownerKey, cpsId, selectionId = '', consumerSlug = ACSM_SYSTEM_ID) { return `${ownerKey}:${consumerSlug}:${cpsId}:${text(selectionId)}`; }

function requireConsumerIdentity(value) {
  const slug = text(value || ACSM_SYSTEM_ID).toLowerCase();
  const identity = CONSUMER_IDENTITIES[slug];
  if (!identity) throw fail(400, 'CONSUMER_IDENTITY_INVALID', 'Consumer identity must be ACSM-PPU-LAI or MES-LAI-01.');
  return identity;
}
function prune(nowMs) {
  for (const [key, value] of contracts) if (value.expiresAtMs <= nowMs) contracts.delete(key);
  for (const [key, value] of selections) if (value.expiresAtMs <= nowMs) selections.delete(key);
}

function selectionIdFor(asset) {
  return createHash('sha256').update(`${asset.equipmentSlug}\0${asset.assetId}\0${asset.federation?.id || ''}`).digest('base64url');
}

function publicContract(entry, nowMs) {
  if (!entry) return { status: 'not-negotiated' };
  return {
    status: entry.expiresAtMs <= nowMs ? 'expired' : 'active',
    cpsId: entry.cpsId,
    assetId: entry.assetId,
    federationId: entry.federationId || null,
    consumerParticipantId: entry.consumerParticipantId,
    consumerIdentity: entry.consumerIdentity || ACSM_SYSTEM_ID,
    contractId: entry.contractId,
    sidecarTokenId: entry.sidecarTokenId,
    contractRef: entry.contractRef || entry.contractId,
    resources: entry.resources || [],
    resourceUrls: entry.resourceUrls || {},
    agreementValidUntil: entry.agreementValidUntil || null,
    tokenValidUntil: entry.tokenValidUntil || new Date(entry.expiresAtMs).toISOString(),
    steps: entry.steps || [],
    effectiveStatus: entry.effectiveStatus || null,
    expiresAt: new Date(entry.expiresAtMs).toISOString(),
  };
}

function negotiationResult(body, nowMs) {
  const source = body?.data && typeof body.data === 'object' ? body.data : body;
  const token = text(source?.token || source?.accessToken || source?.bearerToken);
  const status = text(source?.status || 'granted').toLowerCase();
  const expiresAt = text(source?.expiresAt || source?.tokenExpiresAt || source?.tokenValidUntil || source?.agreementValidUntil);
  const expiresAtMs = Date.parse(expiresAt);
  if (!['granted', 'active', 'completed'].includes(status) || !token || !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    throw fail(502, 'NEGOTIATION_RESPONSE_INVALID', 'The Data Space did not return a valid granted contract and expiring access token.');
  }
  return {
    token,
    expiresAtMs,
    contractId: text(source?.contractId || source?.contractAgreementId || source?.contractRef) || null,
    contractRef: text(source?.contractRef || source?.contractId || source?.contractAgreementId) || null,
    sidecarTokenId: text(source?.sidecarTokenId || source?.tokenId) || null,
    resourceUrls: source?.resourceUrls && typeof source.resourceUrls === 'object' ? source.resourceUrls : {},
    agreementValidUntil: text(source?.agreementValidUntil) || null,
    tokenValidUntil: text(source?.tokenExpiresAt || source?.tokenValidUntil || source?.expiresAt) || expiresAt,
    resources: Array.isArray(source?.resources) ? source.resources.map((item) => text(item?.id || item)).filter(Boolean) : [],
    steps: Array.isArray(source?.steps) ? source.steps : [],
  };
}

export function createDataSpaceFederatedAccessService({ env = process.env, fetchImpl = fetch, now = Date.now } = {}) {
  function writeHeaders() {
    const secret = text(env.SIDECAR_ADMIN_SECRET);
    if (secret.length < 32) throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'The organization Sidecar secret is not configured.');
    const key = text(env.M2M_API_KEY);
    if (!key) throw fail(503, 'M2M_NOT_CONFIGURED', 'M2M access is not configured.');
    return { 'Content-Type': 'application/json', 'X-M2M-Key': key, 'X-Sidecar-Secret': secret };
  }

  async function contractOffer(assetIdInput) {
    const assetId = text(assetIdInput);
    if (!assetId) throw fail(400, 'ASSET_ID_REQUIRED', 'An assetId is required to retrieve the contract offer.');
    const url = new URL('/api/m2m/offer', DATA_SPACE_ROOT);
    url.searchParams.set('assetId', assetId);
    let response;
    try { response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) }); }
    catch { throw fail(502, 'OFFER_UNAVAILABLE', 'The contract offer service is unavailable.'); }
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw fail(response.status >= 400 && response.status < 500 ? response.status : 502, 'OFFER_FAILED', 'The contract offer could not be retrieved.');
    const source = body?.data && typeof body.data === 'object' ? body.data : body;
    return Object.freeze({
      assetId: text(source?.assetId || source?.asset?.assetId) || assetId,
      asset: source?.asset && typeof source.asset === 'object' ? source.asset : null,
      provider: source?.provider || source?.owner || source?.asset?.owner || null,
      federation: source?.federation && typeof source.federation === 'object' ? source.federation : null,
      resources: Array.isArray(source?.resources) ? source.resources.map((resource) => ({ id: text(resource?.id), name: text(resource?.name) || text(resource?.id), url: text(resource?.url || resource?.resourceUrl) || null })).filter((resource) => resource.id) : [],
      directives: source?.directives && typeof source.directives === 'object' ? source.directives : {},
      contractOfferId: text(source?.contractOfferId || source?.offerId || source?.offer?.id) || null,
      offer: source?.offer && typeof source.offer === 'object' ? source.offer : null,
      negotiation: text(source?.negotiation) || null,
    });
  }

  async function consumerIdentity(identityInput, federationId) {
    const identity = requireConsumerIdentity(identityInput);
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    url.searchParams.set('slug', identity.slug);
    if (federationId) url.searchParams.set('federationId', federationId);
    const response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: m2mHeaders(env), signal: AbortSignal.timeout(10000) });
    const found = records(await response.json().catch(() => null));
    const record = identity.slug === MES_SYSTEM_ID
      ? resolveExternalConsumerIdentity(response.ok ? found : null, {
        equipmentSlug: MES_SYSTEM_ID,
        organization: text(env.SIDECAR_ORGANIZATION) || 'IFSC-GASPAR',
        federationName: text(env.ACSM_DATASPACE_FEDERATION) || 'IFSC',
        federationId,
        consumerType: 'MES',
      })
      : response.ok && found?.find((item) => text(item?.equipmentSlug || item?.slug) === identity.slug
        && (!federationId || text(item?.federation?.id || item?.federationId) === federationId));
    const participantId = identity.slug === MES_SYSTEM_ID
      ? text(record?.participantId)
      : text(record?.participantId || record?.owner || record?.dataOwnerId);
    if (!participantId) throw fail(409, 'CONSUMER_IDENTITY_NOT_REGISTERED', `${identity.name} is not registered as a consumer in the selected federation.`);
    return { ...identity, participantId };
  }
  async function searchCps({ q = '', federationId = '', status = 'available' } = {}) {
    const query = text(q).slice(0, 200);
    const federationFilter = text(federationId).slice(0, 160);
    const statusFilter = text(status).toLowerCase().slice(0, 40) || 'available';
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    if (query) url.searchParams.set('q', query);
    if (federationFilter) url.searchParams.set('federationId', federationFilter);
    if (statusFilter !== 'all') url.searchParams.set('status', statusFilter);
    url.searchParams.set('limit', '100');
    let response;
    try { response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: m2mHeaders(env), signal: AbortSignal.timeout(10000) }); }
    catch { throw fail(502, 'DISCOVERY_UNAVAILABLE', 'The Data Space discovery service is unavailable.'); }
    if (!response.ok) throw fail(502, 'DISCOVERY_FAILED', 'The Data Space discovery request failed.');
    const discovered = records(await response.json().catch(() => null));
    if (!discovered) throw fail(502, 'DISCOVERY_RESPONSE_INVALID', 'The Data Space returned an invalid discovery response.');
    const needle = query.toLowerCase();
    prune(now());
    return discovered.flatMap((record) => {
      const discoveredFederationId = text(record?.federation?.id || record?.federationId);
      const statusValue = text(record?.status || record?.availability).toLowerCase();
      if (federationFilter && discoveredFederationId !== federationFilter) return [];
      if (statusFilter !== 'all' && statusValue !== statusFilter) return [];
      const searchable = [record?.name, record?.description, record?.equipmentSlug, record?.slug,
        record?.equipmentType, ...(Array.isArray(record?.capabilities) ? record.capabilities : [])]
        .map(text).join(' ').toLowerCase();
      if (needle && !searchable.includes(needle)) return [];
      const result = publicSearchRecord(record);
      if (!result) return [];
      const selectionId = selectionIdFor(result);
      const selected = Object.freeze({ ...result, selectionId });
      selections.set(selectionId, { record, asset: selected, expiresAtMs: now() + SELECTION_TTL_MS });
      return [selected];
    });
  }

  async function discover(cpsIdInput) {
    const cpsId = requireAssetId(cpsIdInput);
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    url.searchParams.set('slug', cpsId);
    let response;
    try { response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: m2mHeaders(env), signal: AbortSignal.timeout(10000) }); }
    catch { throw fail(502, 'DISCOVERY_UNAVAILABLE', 'The Data Space discovery service is unavailable.'); }
    if (!response.ok) throw fail(502, 'DISCOVERY_FAILED', 'The Data Space discovery request failed.');
    const body = await response.json().catch(() => null);
    const found = records(body)?.find((record) => normalizeAssetId(record?.equipmentSlug || record?.slug) === cpsId);
    return found ? publicDiscovery(found, cpsId, env) : null;
  }

  function contractStatus(request, cpsIdInput, selectionIdInput = '', consumerIdentityInput = ACSM_SYSTEM_ID) {
    const cpsId = requireAssetId(cpsIdInput);
    const nowMs = now();
    const selectionId = text(selectionIdInput);
    if (selectionId && !selections.has(selectionId)) throw fail(409, 'REGISTRATION_NO_LONGER_AVAILABLE', 'Registration no longer available.');
    const ownerKey = sessionKey(request, env, now);
    const identity = requireConsumerIdentity(consumerIdentityInput);
    const key = contractKey(ownerKey, cpsId, selectionId, identity.slug);
    const entry = contracts.get(key);
    const result = publicContract(entry, nowMs);
    if (result.status === 'expired') contracts.delete(key);
    return result;
  }

  async function reconfirmSelection(cpsId, selectionId) {
    const selected = selections.get(selectionId);
    if (!selected || selected.expiresAtMs <= now()) throw fail(409, 'REGISTRATION_NO_LONGER_AVAILABLE', 'Registration no longer available.');
    if (normalizeAssetId(selected.asset.equipmentSlug) !== cpsId) throw fail(409, 'REGISTRATION_NO_LONGER_AVAILABLE', 'Registration no longer available.');
    const federationId = text(selected.asset.federation?.id);
    if (!federationId) throw fail(409, 'REGISTRATION_NO_LONGER_AVAILABLE', 'Registration no longer available.');
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    url.searchParams.set('slug', selected.asset.equipmentSlug);
    url.searchParams.set('federationId', federationId);
    url.searchParams.set('limit', '10');
    let response;
    try { response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: m2mHeaders(env), signal: AbortSignal.timeout(10000) }); }
    catch { throw fail(502, 'DISCOVERY_UNAVAILABLE', 'The Data Space discovery service is unavailable.'); }
    if (!response.ok) throw fail(502, 'DISCOVERY_FAILED', 'The Data Space discovery request failed.');
    const found = records(await response.json().catch(() => null))?.find((record) =>
      text(record?.assetId) === selected.asset.assetId &&
      text(record?.federation?.id || record?.federationId) === federationId &&
      text(record?.equipmentSlug || record?.slug) === selected.asset.equipmentSlug);
    if (!found) throw fail(409, 'REGISTRATION_NO_LONGER_AVAILABLE', 'Registration no longer available.');
    return { asset: publicDiscovery(found, cpsId, env), federationId };
  }

  async function negotiate(request, cpsIdInput, selectionIdInput = '', negotiation = {}) {
    const cpsId = requireAssetId(cpsIdInput);
    const ownerKey = sessionKey(request, env, now);
    const selectionId = text(selectionIdInput);
    const requestedIdentity = requireConsumerIdentity(negotiation.consumerIdentity);
    const selected = selectionId ? await reconfirmSelection(cpsId, selectionId) : null;
    const asset = selected?.asset || await discover(cpsId);
    if (!asset) throw fail(404, 'ASSET_NOT_REGISTERED', 'The requested asset is not registered in the federated catalog.');
    const offer = await contractOffer(asset.assetId);
    const publishedIds = new Set((offer.resources.length ? offer.resources : asset.resources).map((resource) => resource.id));
    const resources = Array.isArray(negotiation.resources) ? [...new Set(negotiation.resources.map(text).filter(Boolean))] : [];
    if (!resources.length) throw fail(400, 'RESOURCES_REQUIRED', 'At least one published resource must be selected explicitly.');
    if (resources.some((resourceId) => !publishedIds.has(resourceId))) throw fail(400, 'RESOURCE_NOT_PUBLISHED', 'The selected resource is not published in the current offer.');
    if (!negotiation.accepted) throw fail(400, 'OFFER_ACCEPTANCE_REQUIRED', 'The current offer and resource selection must be accepted explicitly.');
    const purpose = text(negotiation.purpose);
    if (offer.directives?.purposeBinding === true && !purpose) throw fail(400, 'NEGOTIATION_PURPOSE_REQUIRED', 'The contract offer requires a declared purpose.');
    const consumer = await consumerIdentity(requestedIdentity.slug, selected?.federationId || asset.federation?.id || null);
    const consumerParticipantId = consumer.participantId;
    const payload = {
      consumerParticipantId,
      consumerName: consumer.name,
      targetAssetId: asset.assetId,
      purpose,
      resources,
    };
    let response;
    try {
      response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/negotiate`, {
        method: 'POST', cache: 'no-store',
        headers: writeHeaders(),
        body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
      });
    } catch { throw fail(502, 'NEGOTIATION_UNAVAILABLE', 'The Data Space negotiation service is unavailable.'); }
    if (!response.ok) throw fail(response.status >= 400 && response.status < 500 ? response.status : 502, 'NEGOTIATION_FAILED', 'The Data Space rejected the contract negotiation.');
    const responseBody = await response.json().catch(() => null);
    const responseSource = responseBody?.data && typeof responseBody.data === 'object' ? responseBody.data : responseBody;
    if (response.status === 202 || text(responseSource?.status).toLowerCase() === 'pending') {
      return { status: 'pending', requestId: text(responseSource?.requestId) || null, assetId: asset.assetId, resources };
    }
    const granted = negotiationResult(responseBody, now());
    if (selectionId && selections.has(selectionId)) selections.get(selectionId).expiresAtMs = granted.expiresAtMs;
    const entry = { ...granted, resources, cpsId, assetId: asset.assetId, federationId: selected?.federationId || asset.federation?.id || null,
      sidecarEndpoint: asset.sidecarEndpoint, consumerParticipantId, consumerIdentity: consumer.slug, selectionId };
    contracts.set(contractKey(ownerKey, cpsId, selectionId, consumer.slug), entry);
    return publicContract(entry, now());
  }

  async function consume(request, cpsIdInput, resource, selectionIdInput = '', consumerIdentityInput = ACSM_SYSTEM_ID) {
    const cpsId = requireAssetId(cpsIdInput);
    const upstreamResource = cpsId === ACSM_SYSTEM_ID ? ACSM_RESOURCES[resource] : text(resource);
    if (!upstreamResource) throw fail(400, 'INVALID_RESOURCE', cpsId === ACSM_SYSTEM_ID
      ? 'The requested ACSM resource is not available.'
      : 'A published resourceId is required.');
    const ownerKey = sessionKey(request, env, now);
    prune(now());
    const identity = requireConsumerIdentity(consumerIdentityInput);
    const entry = contracts.get(contractKey(ownerKey, cpsId, text(selectionIdInput), identity.slug));
    if (!entry) throw fail(401, 'CONTRACT_REQUIRED', 'An active contract negotiation is required.');
    if (cpsId !== ACSM_SYSTEM_ID && !entry.resources.includes(upstreamResource)) throw fail(403, 'RESOURCE_NOT_AUTHORIZED', 'The resource is not authorized by the negotiated contract.');
    const endpoint = validateDiscoveredSidecarEndpoint(entry.sidecarEndpoint, env);
    let response;
    try {
      response = await fetchImpl(`${endpoint}/api/proxy/${cpsId}/${upstreamResource}`, {
        method: 'GET', cache: 'no-store', headers: { Authorization: `Bearer ${entry.token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(10000),
      });
    } catch { throw fail(502, 'SIDECAR_UNAVAILABLE', 'The authorized Sidecar endpoint is unavailable.'); }
    const body = await response.json().catch(() => null);
    if (response.status === 401) throw fail(401, 'TOKEN_MISSING_OR_EXPIRED', 'The Sidecar token is missing or expired.');
    if (response.status === 403) throw fail(403, 'RESOURCE_NOT_AUTHORIZED', 'The Sidecar rejected access to this resource.');
    if (response.status === 404) throw fail(404, 'RESOURCE_NOT_FOUND', 'The resource or upstream API was not found.');
    if (!response.ok) throw fail(502, 'DATA_ACCESS_FAILED', 'The Sidecar data request failed.');
    if (body === null) return { empty: true, data: null };
    return body;
  }

  async function agreementStatus(request, cpsIdInput, selectionIdInput = '', consumerIdentityInput = ACSM_SYSTEM_ID) {
    const identity = requireConsumerIdentity(consumerIdentityInput);
    const local = contractStatus(request, cpsIdInput, selectionIdInput, identity.slug);
    if (local.status !== 'active' || !local.contractRef) return local;
    const url = new URL('/api/m2m/agreement', DATA_SPACE_ROOT);
    url.searchParams.set('contractRef', local.contractRef);
    const response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: writeHeaders(), signal: AbortSignal.timeout(10000) });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw fail(response.status >= 400 && response.status < 500 ? response.status : 502, 'AGREEMENT_FAILED', 'The agreement could not be validated.');
    const source = body?.data && typeof body.data === 'object' ? body.data : body;
    const agreement = source?.agreement && typeof source.agreement === 'object' ? source.agreement : source;
    const ownerKey = sessionKey(request, env, now);
    const entry = contracts.get(contractKey(ownerKey, requireAssetId(cpsIdInput), text(selectionIdInput), identity.slug));
    if (entry) entry.effectiveStatus = text(source?.effectiveStatus) || null;
    return { ...local, effectiveStatus: text(source?.effectiveStatus) || null, agreement: {
      contractRef: text(source?.contractRef || source?.agreementId) || local.contractRef,
      status: text(agreement?.status) || null,
      assetId: text(agreement?.assetId) || local.assetId,
      provider: text(agreement?.provider) || null,
      consumer: text(agreement?.consumer) || null,
      federationId: text(agreement?.federationId) || local.federationId,
      purpose: text(agreement?.purpose) || null,
      resources: Array.isArray(agreement?.resources) ? agreement.resources.map((item) => text(item?.id || item)).filter(Boolean) : local.resources,
      signedByConsumerAt: text(agreement?.signedByConsumerAt) || null,
      signedByProviderAt: text(agreement?.signedByProviderAt) || null,
      validFrom: text(agreement?.validFrom) || null,
      validUntil: text(agreement?.validUntil || source?.agreementValidUntil) || local.agreementValidUntil,
      credential: source?.credential ? { id: text(source.credential.id) || null, status: text(source.credential.status) || null, expiresAt: text(source.credential.expiresAt) || null } : null,
      tokens: Array.isArray(source?.tokens) ? source.tokens.map((item) => ({ id: text(item?.id) || null, status: text(item?.status) || null, expiresAt: text(item?.expiresAt) || null, permissions: Array.isArray(item?.permissions) ? item.permissions.map(text).filter(Boolean) : [], sidecarTokenId: text(item?.sidecarTokenId) || null, deliveredToSidecar: item?.deliveredToSidecar === true })) : [],
    } };
  }

  return Object.freeze({ searchCps, discover, contractOffer, contractStatus, agreementStatus, negotiate, consume });
}

export function federatedAccessError(error) {
  const status = Number(error?.status) || 500;
  return { status, body: { ok: false, error: { code: error?.code || 'FEDERATED_ACCESS_ERROR', message: status >= 500 && !error?.code ? 'Federated access is unavailable.' : error.message } } };
}

export function clearFederatedAccessStoreForTests() { contracts.clear(); selections.clear(); }
