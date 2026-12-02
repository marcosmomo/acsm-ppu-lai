const DATA_SPACE_ROOT = 'https://dataspace-v2.vercel.app';
const ORGANIZATION = 'IFSC-GASPAR';
const IFSC = Object.freeze({ id: 'ifsc', name: 'IFSC', type: 'Open' });
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const clean = (value) => typeof value === 'string' ? value.trim() : '';

function localOrPrivateHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((value) => value > 255)) return true;
  return octets[0] === 0 || octets[0] === 10 || octets[0] === 127 || octets[0] >= 224
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168);
}

export function validateSidecarEndpoint(value, allowedHosts = []) {
  const endpoint = clean(value);
  let parsed;
  try { parsed = new URL(endpoint); } catch { throw fail(400, 'SIDECAR_ENDPOINT_INVALID', 'Sidecar HTTPS Endpoint must be a valid URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || localOrPrivateHostname(parsed.hostname)) {
    throw fail(400, 'SIDECAR_ENDPOINT_INVALID', 'Sidecar HTTPS Endpoint must use HTTPS, contain no credentials and resolve to a public host.');
  }
  const host = parsed.hostname.toLowerCase();
  const explicitHosts = allowedHosts.map((item) => clean(item).toLowerCase()).filter(Boolean);
  if (!explicitHosts.includes(host) && !host.endsWith('.trycloudflare.com')) {
    throw fail(400, 'SIDECAR_ENDPOINT_HOST_NOT_ALLOWED', 'Sidecar HTTPS Endpoint host is not allowed by the backend policy.');
  }
  return parsed.href.replace(/\/$/, '');
}

const CPS_RESOURCES = Object.freeze([
  { id: 'operational', name: 'Operational Data', path: '/api/v1/operational', description: 'Operational data exposed by the CPS.' },
  { id: 'cognitive', name: 'Cognitive Knowledge', path: '/api/v1/cognitive', description: 'Cognitive knowledge exposed by the CPS.' },
  { id: 'ppu-events', name: 'PPU Lifecycle Events', path: '/api/v1/ppu/events', description: 'Read-only lifecycle events produced by the PPU.' },
  { id: 'hcm-episodes', name: 'HCM Episodes', path: '/api/v1/hcm/episodes', description: 'Read-only HCM episodes.' },
  { id: 'hcm-knowledge', name: 'HCM Knowledge', path: '/api/v1/hcm/knowledge', description: 'Read-only HCM knowledge.' },
]);

// Only read-only routes verified in docs/ACSM-DATA-SPACE-API-CATALOG.md.
const ACSM_RESOURCES = Object.freeze([
  { id: 'operational-states', name: 'System Operational State', path: '/api/data-space/acsm/operational-states', description: 'Read-only system operational states.' },
  { id: 'hcm-episodes', name: 'HCM Episodes', path: '/api/data-space/acsm/hcm/episodes', description: 'Read-only HCM episodes.' },
  { id: 'hcm-events', name: 'HCM Events', path: '/api/data-space/acsm/hcm/events', description: 'Read-only HCM events.' },
  { id: 'hcm-knowledge', name: 'HCM Knowledge', path: '/api/data-space/acsm/hcm/knowledge', description: 'Read-only HCM knowledge.' },
  { id: 'hcm-decisions', name: 'HCM Decisions', path: '/api/data-space/acsm/hcm/decisions', description: 'Read-only HCM decisions.' },
  { id: 'hcm-effectiveness', name: 'HCM Effectiveness', path: '/api/data-space/acsm/hcm/effectiveness', description: 'Read-only HCM effectiveness information.' },
  { id: 'hcm-level2', name: 'HCM Level 2', path: '/api/data-space/acsm/hcm/level2', description: 'Read-only HCM level 2 information.' },
  { id: 'system-analytics-history', name: 'System Analytics History', path: '/api/data-space/acsm/system-analytics/history', description: 'Read-only system analytics history.' },
  { id: 'system-analytics-latest', name: 'Latest System Analytics', path: '/api/data-space/acsm/system-analytics/latest', description: 'Latest read-only system analytics projection.' },
]);

export const DATA_PUBLICATION_FEDERATIONS = Object.freeze([IFSC]);
export const DATA_PUBLICATION_PROVIDERS = Object.freeze([
  { id: 'cpslai1', name: 'CPS-LAI-01', owner: ORGANIZATION, baseUrl: 'http://127.0.0.1:3101', assetType: 'Distribution/Conveyor Station' },
  { id: 'cpslai2', name: 'CPS-LAI-02', owner: ORGANIZATION, baseUrl: 'http://127.0.0.1:3102', assetType: 'Joining Station' },
  { id: 'cpslai3', name: 'CPS-LAI-03', owner: ORGANIZATION, baseUrl: 'http://127.0.0.1:3103', assetType: 'Sorting Station' },
  { id: 'acsm-ppu-lai', name: 'ACSM-PPU-LAI', owner: ORGANIZATION, baseUrl: 'http://127.0.0.1:3110', assetType: 'ManufacturingLifecycleManagementSystem' },
]);

export function publicationResources(providerId) {
  if (providerId === 'acsm-ppu-lai') return ACSM_RESOURCES;
  return ['cpslai1', 'cpslai2', 'cpslai3'].includes(providerId) ? CPS_RESOURCES : [];
}

function membershipRecords(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['memberships', 'items', 'results', 'records']) if (Array.isArray(body?.[key])) return body[key];
  return body?.data && body.data !== body ? membershipRecords(body.data) : [];
}

function membershipResourceIds(record) {
  return Array.isArray(record?.resources)
    ? [...new Set(record.resources.map((item) => clean(typeof item === 'string' ? item : item?.id)).filter(Boolean))]
    : [];
}

export function publicationMembership(record) {
  return Object.freeze({
    participantId: clean(record?.participantId) || null,
    assetId: clean(record?.assetId) || null,
    equipmentSlug: clean(record?.equipmentSlug).toLowerCase() || null,
    federationId: clean(record?.federationId || record?.federation?.id) || null,
    federationName: clean(record?.federationName || record?.federation?.name) || null,
    membershipId: clean(record?.membershipId || record?.id) || null,
    status: clean(record?.status) || null,
    resources: membershipResourceIds(record),
    version: Number.isInteger(record?.version) ? record.version : null,
    isOrigin: typeof record?.isOrigin === 'boolean' ? record.isOrigin : null,
  });
}

export function buildAddResourcesRequest(input, memberships) {
  const providerId = clean(input?.providerId).toLowerCase();
  const federationId = clean(input?.federationId);
  if (!DATA_PUBLICATION_PROVIDERS.some((provider) => provider.id === providerId)) throw fail(400, 'RESOURCE_PUBLICATION_PROVIDER_INVALID', 'The selected CPS is not supported.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(federationId)) throw fail(400, 'FEDERATION_ID_INVALID', 'federationId is invalid.');
  if (input?.organization !== undefined && clean(input.organization) !== ORGANIZATION) throw fail(400, 'ORGANIZATION_INVALID', 'Organization is fixed to IFSC-GASPAR.');
  if (input?.removeResources !== undefined) throw fail(400, 'RESOURCE_REMOVAL_NOT_ALLOWED', 'Removing resources is not enabled in this stage.');
  const matching = (Array.isArray(memberships) ? memberships : []).map(publicationMembership)
    .find((item) => item.equipmentSlug === providerId && item.federationId === federationId);
  if (!matching) throw fail(404, 'MEMBERSHIP_REQUIRED', 'No official membership exists for this CPS and federation. Use Join Federation first.');
  if (matching.isOrigin !== false) throw fail(409, 'ORIGIN_FEDERATION_UPDATE_BLOCKED', 'The origin federation must remain on the POST /api/m2m/register flow.');
  if (matching.status === 'pending-approval') throw fail(409, 'MEMBERSHIP_PENDING_APPROVAL', 'Resource publication is blocked while membership approval is pending.');
  if (matching.status !== 'active') throw fail(409, 'MEMBERSHIP_NOT_ACTIVE', 'Only an active additional membership can receive resources.');
  if (!Number.isInteger(matching.version) || matching.version < 0) throw fail(409, 'MEMBERSHIP_VERSION_UNAVAILABLE', 'A reliable membership version is required before adding resources.');
  const requested = [...new Set((Array.isArray(input?.addResources) ? input.addResources : []).map(clean).filter(Boolean))];
  const allowed = new Set(publicationResources(providerId).map((resource) => resource.id));
  if (!requested.length || requested.some((id) => !allowed.has(id))) throw fail(400, 'ADD_RESOURCES_INVALID', 'Select one or more resources from the official CPS catalog.');
  const additions = requested.filter((id) => !matching.resources.includes(id));
  if (!additions.length) throw fail(409, 'RESOURCES_ALREADY_PUBLISHED', 'All selected resources are already published in this membership.');
  return Object.freeze({ membership: matching, payload: Object.freeze({ organization: ORGANIZATION, equipmentSlug: providerId, addResources: Object.freeze(additions), expectedVersion: matching.version }) });
}

export function createMultifederationPublicationService({ env = process.env, fetchImpl = fetch } = {}) {
  const key = clean(env.M2M_API_KEY); const organizationSecret = clean(env.SIDECAR_ADMIN_SECRET);
  function headers() {
    if (!key) throw fail(503, 'M2M_KEY_NOT_CONFIGURED', 'M2M_API_KEY is not configured on the ACSM backend.');
    if (!organizationSecret) throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'SIDECAR_ADMIN_SECRET is not configured on the ACSM backend.');
    return { 'X-M2M-Key': key, 'X-Sidecar-Secret': organizationSecret };
  }
  async function listMemberships(providerId) {
    const normalized = clean(providerId).toLowerCase();
    if (!DATA_PUBLICATION_PROVIDERS.some((provider) => provider.id === normalized)) throw fail(400, 'RESOURCE_PUBLICATION_PROVIDER_INVALID', 'The selected CPS is not supported.');
    const query = new URLSearchParams({ organization: ORGANIZATION });
    const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/memberships?${query}`, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json', ...headers() } });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, remoteFailureCode(response.status, 'MEMBERSHIP_QUERY_FAILED'), clean(body?.error?.message || body?.message) || 'Unable to query official memberships.');
    return membershipRecords(body).map(publicationMembership).filter((item) => item.equipmentSlug === normalized);
  }
  async function addResources(input) {
    const before = await listMemberships(input?.providerId);
    const plan = buildAddResourcesRequest(input, before);
    const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/federations/${encodeURIComponent(plan.membership.federationId)}/members`, { method: 'PATCH', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...headers() }, body: JSON.stringify(plan.payload) });
    const receipt = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, response.status === 409 ? 'MEMBERSHIP_VERSION_CONFLICT' : remoteFailureCode(response.status, 'ADD_RESOURCES_FAILED'), clean(receipt?.error?.message || receipt?.message) || (response.status === 409 ? 'Membership version conflict. Refresh before trying again.' : 'The Data Space rejected the resource update.'));
    const after = await listMemberships(input?.providerId);
    const reconciled = after.find((item) => item.federationId === plan.membership.federationId);
    if (!reconciled || plan.payload.addResources.some((id) => !reconciled.resources.includes(id))) throw fail(502, 'ADD_RESOURCES_NOT_RECONCILED', 'The PATCH succeeded but the added resources were not confirmed by memberships.');
    return { httpStatus: 200, body: { ok: true, plan: plan.payload, previousMembership: plan.membership, membership: reconciled, receipt } };
  }
  return Object.freeze({ listMemberships, addResources });
}

export function federatedResourceSlug(providerId) {
  return DATA_PUBLICATION_PROVIDERS.some((provider) => provider.id === providerId) ? providerId : '';
}

function normalizeResourceIds(resourceIds) {
  const values = Array.isArray(resourceIds) ? resourceIds : clean(resourceIds).split(',');
  return [...new Set(values.map(clean).filter(Boolean))];
}

function validateResources(resources) {
  if (!resources.length || resources.length > 32) throw fail(400, 'RESOURCE_PUBLICATION_RESOURCES_INVALID', 'Select between 1 and 32 resources.');
  const ids = new Set();
  for (const resource of resources) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(resource.id) || ['data', 'aas'].includes(resource.id) || ids.has(resource.id)) {
      throw fail(400, 'RESOURCE_PUBLICATION_RESOURCES_INVALID', 'Resource IDs must be unique lowercase slugs and cannot be data or aas.');
    }
    if (!resource.path.startsWith('/') || resource.path.includes('..') || resource.path.includes('://')) {
      throw fail(400, 'RESOURCE_PUBLICATION_RESOURCES_INVALID', 'Resource paths must be absolute local paths without traversal or external URLs.');
    }
    ids.add(resource.id);
  }
}

function normalizeGovernance(governance = {}) {
  const ttl = Number(governance.accessTokenTtlMinutes ?? 30);
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 1440) {
    throw fail(400, 'RESOURCE_PUBLICATION_GOVERNANCE_INVALID', 'Access token TTL must be an integer from 1 to 1440 minutes.');
  }
  return Object.freeze({
    accessTokenTtlMinutes: ttl,
    requiresManualApproval: false,
    purposeBinding: governance.purposeBinding === true,
  });
}

export function prepareResourcePublication({
  providerId,
  resourceIds = [],
  organization = ORGANIZATION,
  federationName = IFSC.name,
  federationAction = 'joinByName',
  governance = {},
  sidecarEndpoint = '',
  semanticMetadata = null,
}) {
  const provider = DATA_PUBLICATION_PROVIDERS.find((item) => item.id === providerId);
  const normalizedOrganization = clean(organization);
  const normalizedFederationName = clean(federationName);
  const selectedIds = normalizeResourceIds(resourceIds);
  const available = publicationResources(providerId);
  const selected = selectedIds.map((id) => available.find((resource) => resource.id === id));
  if (!provider || !normalizedOrganization || !normalizedFederationName || !selectedIds.length || selected.some((resource) => !resource)) {
    throw fail(400, 'RESOURCE_PUBLICATION_SELECTION_INVALID', 'A supported provider, non-empty organization and federation names, and at least one explicit resource are required.');
  }
  if (!['create', 'joinByName'].includes(federationAction)) {
    throw fail(400, 'RESOURCE_PUBLICATION_FEDERATION_INVALID', 'Federation action must be create or joinByName.');
  }
  const federationPayload = federationAction === 'create'
    ? { create: { name: normalizedFederationName, type: 'Open' } }
    : { joinByName: normalizedFederationName };
  const resources = selected.map(({ id, name, path, description, semanticId }) => {
    const resource = { id, name, path };
    if (description) resource.description = description;
    if (semanticId) resource.semanticId = semanticId;
    return Object.freeze(resource);
  });
  validateResources(resources);
  const capabilities = Object.freeze(resources.map((resource) => resource.id));
  const normalizedGovernance = normalizeGovernance(governance);
  const eclassIrdi = semanticMetadata?.publicationEligible === true ? clean(semanticMetadata.eclassIrdi) : '';
  return Object.freeze({
    publicationId: `data-publication:${provider.id}:${normalizedFederationName}`,
    providerId: provider.id,
    owner: normalizedOrganization,
    federation: Object.freeze({ name: normalizedFederationName, type: 'Open' }),
    federationAction,
    equipmentSlug: provider.id,
    selectedResourceIds: Object.freeze(selectedIds),
    resources: Object.freeze(resources),
    assetType: provider.assetType,
    eclassIrdi,
    semanticMetadata: semanticMetadata || null,
    capabilities,
    publicationStatus: 'PREPARED_LOCALLY',
    registrationPayload: Object.freeze({
      name: provider.name,
      baseUrl: provider.baseUrl,
      sidecarEndpoint: clean(sidecarEndpoint),
      organization: normalizedOrganization,
      equipmentSlug: provider.id,
      assetType: provider.assetType,
      eclassIrdi,
      capabilities,
      federation: federationPayload,
      governance: normalizedGovernance,
      resources,
    }),
  });
}

function records(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['results', 'items', 'assets', 'records']) if (Array.isArray(body?.[key])) return body[key];
  return body?.data ? records(body.data) : null;
}

function recordResourceIds(record) {
  return Array.isArray(record?.resources) ? record.resources.map((resource) => clean(resource?.id)).filter(Boolean) : [];
}

function sameSet(left, right) {
  const a = [...left].sort();
  const b = [...right].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function belongsToOrganization(record, expectedOrganization) {
  const organization = clean(record?.organization || record?.owner?.organization || record?.participant?.organization);
  if (organization) return organization.toLowerCase() === expectedOrganization.toLowerCase();
  const participant = clean(record?.participantId || (typeof record?.owner === 'string' ? record.owner : record?.owner?.id));
  const organizationPart = expectedOrganization.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return !participant || participant.toLowerCase().includes(`:${organizationPart}:`);
}

function publicState(plan, record = null, receipt = null) {
  const publishedResourceIds = recordResourceIds(record);
  const desiredResourceIds = [...plan.selectedResourceIds];
  const resourcesMatch = Boolean(record) && sameSet(desiredResourceIds, publishedResourceIds);
  const resourcesToAdd = desiredResourceIds.filter((id) => !publishedResourceIds.includes(id));
  const resourcesToRemove = publishedResourceIds.filter((id) => !desiredResourceIds.includes(id));
  const assetId = clean(record?.assetId || receipt?.assetId) || null;
  const participantId = clean(record?.participantId || receipt?.participantId || (typeof record?.owner === 'string' ? record.owner : record?.owner?.id)) || null;
  const federationId = clean(record?.federationId || record?.federation?.id || receipt?.federationId || receipt?.federation?.id) || null;
  const expectedParticipantId = `urn:dataspace:participant:${plan.owner.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}:${plan.equipmentSlug}`;
  return Object.freeze({
    registeredInCatalog: Boolean(record && assetId),
    resourcesMatch,
    updateBlocked: Boolean(record) && resourcesToRemove.length > 0,
    additiveUpdateAllowed: Boolean(record) && resourcesToAdd.length > 0 && resourcesToRemove.length === 0,
    desiredResourceIds,
    publishedResourceIds,
    resourcesToAdd,
    resourcesToRemove,
    assetId,
    participantId,
    participantIdentityMatches: participantId === expectedParticipantId,
    federationId,
    equipmentSlug: plan.equipmentSlug,
    sidecarRegistered: typeof receipt?.sidecarRegistered === 'boolean' ? receipt.sidecarRegistered : (typeof record?.sidecarRegistered === 'boolean' ? record.sidecarRegistered : null),
    sidecarRegistration: Object.freeze({ status: 'not-confirmed', synchronizedResourceCount: 0, totalPublishedResources: publishedResourceIds.length, missingResourceIds: [...publishedResourceIds], additionalResourceIds: [] }),
    contractOfferId: clean(receipt?.contractOfferId || record?.contractOfferId) || null,
  });
}

function remoteFailure(status, fallback) {
  const messages = {
    400: 'The Data Space rejected the validated payload.',
    401: 'The configured M2M_API_KEY is missing or invalid.',
    403: 'The organization Sidecar secret was rejected.',
    404: 'The requested federation was not found for Join by name.',
  };
  return messages[status] || fallback;
}

function remoteFailureCode(status, fallback) {
  return ({ 400: 'M2M_PAYLOAD_REJECTED', 401: 'M2M_KEY_REJECTED', 403: 'ORGANIZATION_SECRET_REJECTED', 404: 'FEDERATION_NOT_FOUND' })[status] || fallback;
}

export function createResourcePublicationService({
  env = process.env,
  fetchImpl = fetch,
  semanticResolver = async (providerId) => ({
    equipmentSlug: providerId,
    available: false,
    publicationEligible: false,
    eclassIrdi: '',
    semanticMetadataSource: null,
    absenceReason: { code: 'OFFICIAL_AAS_RESOLVER_NOT_CONFIGURED', message: 'Official AAS semantic resolution is not configured.' },
  }),
} = {}) {
  const key = clean(env.M2M_API_KEY);
  const organizationSecret = clean(env.SIDECAR_ADMIN_SECRET);
  const secretOrganization = clean(env.SIDECAR_ORGANIZATION) || ORGANIZATION;
  const allowedHosts = clean(env.DATASPACE_ALLOWED_SIDECAR_HOSTS).split(',').map((item) => item.trim()).filter(Boolean);
  const configuredSidecarEndpoint = clean(env.SIDECAR_PUBLIC_ENDPOINT) || (allowedHosts[0] ? `https://${allowedHosts[0]}` : '');
  if (!key) throw fail(503, 'M2M_KEY_NOT_CONFIGURED', 'M2M_API_KEY is not configured on the ACSM backend.');
  if (!configuredSidecarEndpoint) throw fail(503, 'SIDECAR_PUBLIC_ENDPOINT_NOT_CONFIGURED', 'The approved public Sidecar endpoint is not configured.');
  validateSidecarEndpoint(configuredSidecarEndpoint, allowedHosts);
  const readHeaders = { 'X-M2M-Key': key, Accept: 'application/json' };

  async function discover(plan) {
    const query = new URLSearchParams({ slug: plan.equipmentSlug, limit: '20' });
    const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/discover?${query}`, { method: 'GET', cache: 'no-store', headers: readHeaders });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, remoteFailureCode(response.status, 'RESOURCE_DISCOVERY_FAILED'), remoteFailure(response.status, 'Unable to reconcile the provider with the federated catalog.'));
    const found = records(body);
    if (!found) throw fail(502, 'RESOURCE_DISCOVERY_RESPONSE_INVALID', 'The Data Space returned an unsupported discovery response.');
    return found.find((item) => clean(item?.equipmentSlug || item?.slug) === plan.equipmentSlug && belongsToOrganization(item, plan.owner)) || null;
  }

  async function verifySidecarRegistration(plan, record, state) {
    const endpoint = validateSidecarEndpoint(plan.registrationPayload?.sidecarEndpoint || configuredSidecarEndpoint, allowedHosts);
    const fallback = Object.freeze({ status: 'not-confirmed', synchronizedResourceCount: 0, totalPublishedResources: state.publishedResourceIds.length, missingResourceIds: [...state.publishedResourceIds], additionalResourceIds: [] });
    if (!record || organizationSecret.length < 32) return { ...state, sidecarRegistered: null, sidecarRegistration: fallback };
    let response;
    try {
      response = await fetchImpl(`${endpoint}/api/equipment`, {
        method: 'GET', cache: 'no-store',
        headers: { Authorization: `Bearer ${organizationSecret}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      return { ...state, sidecarRegistered: null, sidecarRegistration: fallback };
    }
    if (!response.ok) return { ...state, sidecarRegistered: null, sidecarRegistration: fallback };
    const body = await response.json().catch(() => null);
    if (!Array.isArray(body?.equipment)) return { ...state, sidecarRegistered: null, sidecarRegistration: fallback };
    const equipment = body.equipment.find((item) => clean(item?.id) === plan.equipmentSlug);
    if (!equipment) {
      const registration = Object.freeze({ status: 'not-registered', synchronizedResourceCount: 0, totalPublishedResources: state.publishedResourceIds.length, missingResourceIds: [...state.publishedResourceIds], additionalResourceIds: [] });
      return { ...state, sidecarRegistered: false, sidecarRegistration: registration };
    }
    const registeredResourceIds = Array.isArray(equipment.resources) ? equipment.resources.map((item) => clean(item?.id)).filter(Boolean) : [];
    const synchronizedResourceIds = state.publishedResourceIds.filter((id) => registeredResourceIds.includes(id));
    const missingResourceIds = state.publishedResourceIds.filter((id) => !registeredResourceIds.includes(id));
    const additionalResourceIds = registeredResourceIds.filter((id) => !state.publishedResourceIds.includes(id));
    const catalogParticipantId = clean(record?.participantId || (typeof record?.owner === 'string' ? record.owner : record?.owner?.id));
    const sidecarParticipantIds = [equipment?.participantId, equipment?.dataOwnerId].map(clean).filter(Boolean);
    const sidecarAssetId = clean(equipment?.assetId);
    const assetIdentityMatches = !state.assetId || !sidecarAssetId || sidecarAssetId === state.assetId;
    const participantIdentityMatches = !catalogParticipantId || sidecarParticipantIds.includes(catalogParticipantId);
    const organizationMatches = !clean(equipment?.dataOwnerName) || clean(equipment.dataOwnerName).toLowerCase() === plan.owner.toLowerCase();
    const identityMatches = clean(equipment?.id) === plan.equipmentSlug && assetIdentityMatches && participantIdentityMatches && organizationMatches;
    const synchronized = identityMatches && missingResourceIds.length === 0 && additionalResourceIds.length === 0;
    const registration = Object.freeze({
      status: synchronized ? 'confirmed' : 'partially-synchronized',
      synchronizedResourceCount: synchronizedResourceIds.length,
      totalPublishedResources: state.publishedResourceIds.length,
      synchronizedResourceIds,
      missingResourceIds,
      additionalResourceIds,
      identityMatches,
    });
    return { ...state, sidecarRegistered: synchronized, sidecarRegistration: registration };
  }

  async function verifiedState(plan, record = null, receipt = null) {
    return verifySidecarRegistration(plan, record, publicState(plan, record, receipt));
  }

  const semanticMetadataFor = async (providerId) => semanticResolver(providerId);
  const planFor = async (selection) => prepareResourcePublication({
    ...selection,
    semanticMetadata: await semanticMetadataFor(selection?.providerId),
    sidecarEndpoint: validateSidecarEndpoint(selection?.sidecarEndpoint || configuredSidecarEndpoint, allowedHosts),
  });
  return Object.freeze({
    configuration() {
      return { ok: true, sidecarEndpoint: configuredSidecarEndpoint, allowedSidecarHosts: [...allowedHosts, '*.trycloudflare.com'] };
    },
    async semanticMetadata(providerId) {
      if (!DATA_PUBLICATION_PROVIDERS.some((provider) => provider.id === providerId)) throw fail(400, 'RESOURCE_PUBLICATION_PROVIDER_INVALID', 'The selected CPS is not supported.');
      return semanticMetadataFor(providerId);
    },
    async status(selection) {
      const plan = await planFor(selection);
      const record = await discover(plan);
      return { ok: true, plan, authentication: { organizationSecretConfigured: organizationSecret.length >= 32, selectedOrganizationAuthorized: plan.owner.toLowerCase() === secretOrganization.toLowerCase() }, status: await verifiedState(plan, record) };
    },
    async publish(selection) {
      if (organizationSecret.length < 32) {
        throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'Publication is blocked until SIDECAR_ADMIN_SECRET is configured on the ACSM backend.');
      }
      const plan = await planFor(selection);
      if (plan.owner.toLowerCase() !== secretOrganization.toLowerCase()) {
        throw fail(403, 'ORGANIZATION_SECRET_MISMATCH', 'The configured Sidecar secret is not bound to the selected organization. Publication is blocked.');
      }
      const existing = await discover(plan);
      if (existing) {
        const status = await verifiedState(plan, existing);
        if (status.updateBlocked) {
          return { httpStatus: 409, body: { ok: false, error: { code: 'EXISTING_REGISTRATION_UPDATE_BLOCKED', message: 'The selected resources omit resources already published. Replacement/removal is blocked; include every existing resource before updating.' }, plan, status } };
        }
        if (status.resourcesMatch) return { httpStatus: 200, body: { ok: true, duplicatePrevented: true, plan, status } };
      }
      const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/register`, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-M2M-Key': key, 'X-Sidecar-Secret': organizationSecret },
        body: JSON.stringify(plan.registrationPayload),
      });
      const receipt = await response.json().catch(() => null);
      if (!response.ok) throw fail(response.status, remoteFailureCode(response.status, 'RESOURCE_REGISTRATION_FAILED'), clean(receipt?.error?.message || receipt?.error) || remoteFailure(response.status, 'The Data Space rejected the provider registration.'));
      const reconciled = await discover(plan);
      const status = await verifiedState(plan, reconciled, receipt);
      if (!reconciled || !status.resourcesMatch || !status.registeredInCatalog || !status.participantIdentityMatches || !status.federationId) {
        throw fail(502, 'RESOURCE_REGISTRATION_NOT_RECONCILED', 'The registration response was received, but the requested resources were not confirmed by discovery.');
      }
      if (existing) {
        const previous = publicState(plan, existing);
        if ((previous.assetId && status.assetId !== previous.assetId)
          || (previous.participantId && status.participantId !== previous.participantId)
          || (previous.federationId && status.federationId !== previous.federationId)) {
          throw fail(502, 'EXISTING_REGISTRATION_IDENTITY_CHANGED', 'The Data Space response did not preserve the original provider identity.');
        }
      }
      return { httpStatus: 200, body: { ok: true, fullyVerified: status.sidecarRegistered === true, duplicatePrevented: false, diagnostics: status.sidecarRegistered === false ? 'Catalog registration was reconciled, but the Sidecar rejected or could not complete equipment registration.' : null, plan, receipt: { participantId: clean(receipt?.participantId) || null, assetId: clean(receipt?.assetId) || null, federationId: clean(receipt?.federationId || receipt?.federation?.id) || null, equipmentSlug: clean(receipt?.equipmentSlug) || plan.equipmentSlug, sidecarRegistered: receipt?.sidecarRegistered === true, contractOfferId: clean(receipt?.contractOfferId) || null }, status } };
    },
  });
}
