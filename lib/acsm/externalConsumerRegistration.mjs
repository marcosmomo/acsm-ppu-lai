import { validateSidecarEndpoint } from './dataResourcePublication.mjs';

const DATA_SPACE_ROOT = 'https://dataspace-v2.vercel.app';
const ACSM_SLUG = 'acsm-ppu-lai';
const DEFAULT_ORGANIZATION = 'IFSC-GASPAR';
const DEFAULT_FEDERATION = 'IFSC';
const MES_RESOURCE = Object.freeze({ id: 'production-orders', name: 'Production Orders', path: '/api/v1/production-orders' });
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const TYPES = new Set(['MES', 'ERP', 'External System']);
const clean = (value) => typeof value === 'string' ? value.trim() : '';
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

export const INDEPENDENT_ORGANIZATION_BLOCKER = Object.freeze({
  code: 'INDEPENDENT_ORGANIZATION_NOT_SUPPORTED',
  message: 'Independent organizations are not supported. This flow may use only the server-side credentials of the configured ACSM organization.',
});

function records(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['items', 'results', 'equipments', 'assets', 'records']) if (Array.isArray(body?.[key])) return body[key];
  if (Array.isArray(body?.data)) return body.data;
  if (body?.data && typeof body.data === 'object') return records(body.data);
  return null;
}

function federationOf(record) {
  return { id: clean(record?.federation?.id || record?.federationId) || null, name: clean(record?.federation?.name || record?.federationName || record?.federation) || null };
}

function resourceIdsOf(record) {
  return Array.isArray(record?.resources)
    ? [...new Set(record.resources.map((resource) => clean(resource?.id || resource)).filter(Boolean))]
    : [];
}

function participantIdentityOf(record) {
  return clean(record?.participantId || record?.owner || record?.dataOwnerId);
}

function expectedParticipantId(organization, slug) {
  return `urn:dataspace:participant:${organization}:${slug}`;
}

export function prepareExternalConsumerRegistration(input = {}, { allowedHosts = [], authorizedOrganization = DEFAULT_ORGANIZATION, authorizedFederation = DEFAULT_FEDERATION } = {}) {
  const name = clean(input.name);
  const equipmentSlug = clean(input.equipmentSlug).toLowerCase();
  const consumerType = clean(input.consumerType);
  const organization = clean(input.organization);
  const federationName = clean(input.federationName);
  const baseUrl = clean(input.baseUrl);
  const sidecarEndpoint = clean(input.sidecarEndpoint);
  if (input.mode && input.mode !== 'same-organization') throw fail(403, INDEPENDENT_ORGANIZATION_BLOCKER.code, INDEPENDENT_ORGANIZATION_BLOCKER.message);
  if (!name) throw fail(400, 'EXTERNAL_CONSUMER_NAME_REQUIRED', 'Consumer Name is required.');
  if (!SLUG.test(equipmentSlug)) throw fail(400, 'EXTERNAL_CONSUMER_ID_INVALID', 'Consumer ID must be a lowercase slug with letters, numbers or hyphens.');
  if (equipmentSlug === ACSM_SLUG) throw fail(409, 'CONSUMER_IDENTITY_RESERVED', 'The ACSM consumer identity cannot be reused by an experimental consumer.');
  if (!TYPES.has(consumerType)) throw fail(400, 'EXTERNAL_CONSUMER_TYPE_INVALID', 'Consumer Type must be MES, ERP or External System.');
  if (organization.toLowerCase() !== clean(authorizedOrganization).toLowerCase()) throw fail(403, 'ORGANIZATION_NOT_AUTHORIZED', 'Owner / Organization must match the organization authorized by the backend.');
  if (federationName.toLowerCase() !== clean(authorizedFederation).toLowerCase()) throw fail(403, 'FEDERATION_NOT_AUTHORIZED', 'Federation must match the federation authorized by the backend.');
  let parsedBaseUrl;
  try { parsedBaseUrl = new URL(baseUrl); } catch { throw fail(400, 'EXTERNAL_CONSUMER_BASE_URL_INVALID', 'A valid consumer baseUrl is required by the current register contract.'); }
  if (!['http:', 'https:'].includes(parsedBaseUrl.protocol) || parsedBaseUrl.username || parsedBaseUrl.password) {
    throw fail(400, 'EXTERNAL_CONSUMER_BASE_URL_INVALID', 'Consumer baseUrl must be an HTTP(S) URL without embedded credentials.');
  }
  return Object.freeze({
    name,
    equipmentSlug,
    assetType: consumerType,
    capabilities: consumerType === 'MES' ? ['ProductionOrderProvider', 'FederatedDataConsumer'] : ['FederatedDataConsumer'],
    resources: consumerType === 'MES' ? [MES_RESOURCE] : [],
    baseUrl: parsedBaseUrl.toString().replace(/\/$/, ''),
    sidecarEndpoint: validateSidecarEndpoint(sidecarEndpoint, allowedHosts),
    organization: clean(authorizedOrganization),
    federation: { joinByName: clean(authorizedFederation) },
    governance: { accessTokenTtlMinutes: 30, requiresManualApproval: false, purposeBinding: false },
  });
}

export function resolveExternalConsumerIdentity(records, expected = {}) {
  const slug = clean(expected.equipmentSlug).toLowerCase();
  const organization = clean(expected.organization).toLowerCase();
  const federationName = clean(expected.federationName).toLowerCase();
  const federationId = clean(expected.federationId);
  const requiredResourceId = clean(expected.resourceId || (expected.consumerType === 'MES' ? MES_RESOURCE.id : ''));
  if (!Array.isArray(records) || !slug || !organization || !federationName) return null;
  const match = records.find((record) => {
    const recordSlug = clean(record?.equipmentSlug || record?.slug).toLowerCase();
    const recordOrganization = clean(record?.organization || record?.organizationName).toLowerCase();
    const participantId = participantIdentityOf(record).toLowerCase();
    const recordFederation = federationOf(record);
    const organizationMatches = recordOrganization
      ? recordOrganization === organization
      : participantId === expectedParticipantId(organization, slug);
    return recordSlug === slug
      && organizationMatches
      && participantId === expectedParticipantId(organization, slug)
      && clean(recordFederation.name).toLowerCase() === federationName
      && (!federationId || recordFederation.id === federationId)
      && (!requiredResourceId || resourceIdsOf(record).includes(requiredResourceId));
  });
  const participantId = participantIdentityOf(match);
  return participantId ? Object.freeze({
    participantId,
    assetId: clean(match?.assetId) || null,
    federationId: federationOf(match).id,
    federationName: federationOf(match).name,
    resources: Object.freeze(resourceIdsOf(match)),
    sidecarRegistered: match?.sidecarRegistered === true ? true : match?.sidecarRegistered === false ? false : null,
    accessAuthorized: false,
  }) : null;
}

export function createExternalConsumerRegistrationService({ env = process.env, fetchImpl = fetch } = {}) {
  const key = clean(env.M2M_API_KEY);
  const organizationSecret = clean(env.SIDECAR_ADMIN_SECRET);
  const authorizedOrganization = clean(env.SIDECAR_ORGANIZATION) || DEFAULT_ORGANIZATION;
  const authorizedFederation = clean(env.ACSM_DATASPACE_FEDERATION) || DEFAULT_FEDERATION;
  const allowedHosts = clean(env.DATASPACE_ALLOWED_SIDECAR_HOSTS).split(',').map((item) => item.trim()).filter(Boolean);
  const secretBoundToOrganization = authorizedOrganization.toLowerCase() === DEFAULT_ORGANIZATION.toLowerCase();
  const registrationEnabled = Boolean(key) && organizationSecret.length >= 32 && secretBoundToOrganization;
  const readHeaders = { 'X-M2M-Key': key, Accept: 'application/json' };

  function plan(input) {
    return prepareExternalConsumerRegistration(input, { allowedHosts, authorizedOrganization, authorizedFederation });
  }

  async function discoverBySlug(equipmentSlug) {
    const slug = clean(equipmentSlug).toLowerCase();
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    url.searchParams.set('slug', slug);
    url.searchParams.set('limit', '20');
    const response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: readHeaders, signal: AbortSignal.timeout(10000) });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, 'EXTERNAL_CONSUMER_DISCOVERY_FAILED', 'Unable to reconcile the experimental consumer identity.');
    const found = records(body);
    if (!found) throw fail(502, 'EXTERNAL_CONSUMER_DISCOVERY_RESPONSE_INVALID', 'The Data Space returned an unsupported discovery response.');
    return found;
  }

  function exactIdentity(found, payload) {
    return resolveExternalConsumerIdentity(found, {
      equipmentSlug: payload.equipmentSlug,
      organization: authorizedOrganization,
      federationName: authorizedFederation,
      consumerType: payload.assetType || payload.consumerType,
    });
  }

  return Object.freeze({
    configuration() {
      return {
        supportedByDataSpaceContract: true,
        registrationEnabled,
        authorizedOrganization,
        authorizedFederation,
        suggested: { name: 'MES-LAI-01', equipmentSlug: 'mes-lai-01', consumerType: 'MES' },
        authentication: { m2mKeyConfigured: Boolean(key), organizationSecretConfigured: organizationSecret.length >= 32, organizationAuthorized: secretBoundToOrganization },
        modes: { sameOrganization: { enabled: true }, independentOrganization: { enabled: false, blocker: INDEPENDENT_ORGANIZATION_BLOCKER } },
        contract: { resourcesRequired: true, endpointsRequired: true, sidecarRegisteredGrantsAccess: false },
      };
    },
    review(input) { const payload = plan(input); return { payload, resources: payload.resources, registrationEnabled }; },
    async status(input = {}) {
      const equipmentSlug = clean(input.equipmentSlug || 'mes-lai-01').toLowerCase();
      if (!SLUG.test(equipmentSlug)) throw fail(400, 'EXTERNAL_CONSUMER_ID_INVALID', 'Consumer ID must be a lowercase slug with letters, numbers or hyphens.');
      const expected = { equipmentSlug, assetType: clean(input.consumerType) || 'MES' };
      return { status: exactIdentity(await discoverBySlug(equipmentSlug), expected) };
    },
    async register(input) {
      const payload = plan(input);
      if (!key) throw fail(503, 'M2M_KEY_NOT_CONFIGURED', 'M2M_API_KEY is not configured on the ACSM backend.');
      if (organizationSecret.length < 32) throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'The organization secret is not configured on the ACSM backend.');
      if (!secretBoundToOrganization) throw fail(403, 'ORGANIZATION_SECRET_MISMATCH', 'The configured secret is not bound to IFSC-GASPAR.');
      const before = await discoverBySlug(payload.equipmentSlug);
      const existing = exactIdentity(before, payload);
      if (existing) return { duplicatePrevented: true, payload, status: existing };
      if (before.some((record) => clean(record?.equipmentSlug || record?.slug).toLowerCase() === payload.equipmentSlug)) throw fail(409, 'CONSUMER_IDENTITY_CONFLICT', 'The requested Consumer ID already belongs to another organization or federation.');
      const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/register`, {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-M2M-Key': key, 'X-Sidecar-Secret': organizationSecret },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
      });
      const receipt = await response.json().catch(() => null);
      if (!response.ok) throw fail(response.status, 'EXTERNAL_CONSUMER_REGISTRATION_FAILED', clean(receipt?.error?.message || receipt?.error) || 'The Data Space rejected the experimental consumer registration.');
      const reconciled = exactIdentity(await discoverBySlug(payload.equipmentSlug), payload);
      if (!reconciled?.participantId || !reconciled.assetId || !reconciled.federationId) throw fail(502, 'EXTERNAL_CONSUMER_REGISTRATION_NOT_RECONCILED', 'The experimental consumer identity was not confirmed by discovery.');
      return { duplicatePrevented: false, payload, status: reconciled };
    },
    async negotiationIdentity(input) {
      const payload = plan(input);
      const identity = exactIdentity(await discoverBySlug(payload.equipmentSlug), payload);
      if (!identity?.participantId) throw fail(409, 'EXTERNAL_CONSUMER_IDENTITY_NOT_REGISTERED', 'The experimental consumer identity is not registered in the authorized organization and federation.');
      return identity;
    },
  });
}

export function externalConsumerRegistrationError(error) {
  return { status: Number(error?.status) || 500, body: { ok: false, error: { code: error?.code || 'EXTERNAL_CONSUMER_REGISTRATION_ERROR', message: error?.message || 'External consumer registration is unavailable.' } } };
}
