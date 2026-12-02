import { validateSidecarEndpoint } from './dataResourcePublication.mjs';

const DATA_SPACE_ROOT = 'https://dataspace-v2.vercel.app';
const EQUIPMENT_SLUG = 'acsm-ppu-lai';
const ORGANIZATION = 'IFSC-GASPAR';
const FEDERATION = 'IFSC';
const clean = (value) => typeof value === 'string' ? value.trim() : '';
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

function records(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['items', 'results', 'equipments', 'assets', 'records']) if (Array.isArray(body?.[key])) return body[key];
  if (Array.isArray(body?.data)) return body.data;
  if (body?.data && typeof body.data === 'object') return records(body.data);
  return null;
}

function federationOf(record) {
  return {
    id: clean(record?.federation?.id || record?.federationId) || null,
    name: clean(record?.federation?.name || record?.federationName || record?.federation) || null,
  };
}

function publicStatus(record, receipt = null) {
  if (!record) return { registered: false, participantId: null, assetId: null, federationId: null, sidecarRegistered: null };
  const federation = federationOf(record);
  return {
    registered: true,
    participantId: clean(record?.participantId || record?.owner || record?.dataOwnerId) || clean(receipt?.participantId) || null,
    assetId: clean(record?.assetId) || clean(receipt?.assetId) || null,
    federationId: federation.id || clean(receipt?.federationId || receipt?.federation?.id) || null,
    federationName: federation.name || FEDERATION,
    equipmentSlug: EQUIPMENT_SLUG,
    sidecarRegistered: record?.sidecarRegistered === true || receipt?.sidecarRegistered === true
      ? true : record?.sidecarRegistered === false || receipt?.sidecarRegistered === false ? false : null,
    resources: Array.isArray(record?.resources) ? record.resources.map((item) => clean(item?.id)).filter(Boolean) : [],
  };
}

export function prepareConsumerRegistration({ sidecarEndpoint, allowedHosts = [] } = {}) {
  return Object.freeze({
    name: 'ACSM-PPU-LAI',
    baseUrl: 'http://127.0.0.1:3110',
    sidecarEndpoint: validateSidecarEndpoint(sidecarEndpoint, allowedHosts),
    organization: ORGANIZATION,
    equipmentSlug: EQUIPMENT_SLUG,
    federation: { joinByName: FEDERATION },
    governance: { accessTokenTtlMinutes: 30, requiresManualApproval: false, purposeBinding: false },
  });
}

export function createConsumerRegistrationService({ env = process.env, fetchImpl = fetch } = {}) {
  const key = clean(env.M2M_API_KEY);
  const organizationSecret = clean(env.SIDECAR_ADMIN_SECRET);
  const secretOrganization = clean(env.SIDECAR_ORGANIZATION) || ORGANIZATION;
  const allowedHosts = clean(env.DATASPACE_ALLOWED_SIDECAR_HOSTS).split(',').map((item) => item.trim()).filter(Boolean);
  const sidecarEndpoint = clean(env.SIDECAR_PUBLIC_ENDPOINT);
  if (!key) throw fail(503, 'M2M_KEY_NOT_CONFIGURED', 'M2M_API_KEY is not configured on the ACSM backend.');
  if (!sidecarEndpoint) throw fail(503, 'SIDECAR_PUBLIC_ENDPOINT_NOT_CONFIGURED', 'SIDECAR_PUBLIC_ENDPOINT is not configured on the ACSM backend.');
  const plan = prepareConsumerRegistration({ sidecarEndpoint, allowedHosts });
  const readHeaders = { 'X-M2M-Key': key, Accept: 'application/json' };

  async function discover() {
    const query = new URLSearchParams({ slug: EQUIPMENT_SLUG, limit: '20' });
    const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/discover?${query}`, { method: 'GET', cache: 'no-store', headers: readHeaders });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, 'CONSUMER_DISCOVERY_FAILED', 'Unable to reconcile the ACSM consumer identity with the federated catalog.');
    const found = records(body);
    if (!found) throw fail(502, 'CONSUMER_DISCOVERY_RESPONSE_INVALID', 'The Data Space returned an unsupported discovery response.');
    return found.find((record) => clean(record?.equipmentSlug || record?.slug) === EQUIPMENT_SLUG
      && clean(record?.organization || record?.organizationName).toLowerCase() === ORGANIZATION.toLowerCase()
      && federationOf(record).name?.toLowerCase() === FEDERATION.toLowerCase()) || null;
  }

  return Object.freeze({
    configuration() {
      return { payload: plan, authentication: { organizationSecretConfigured: organizationSecret.length >= 32, organizationAuthorized: secretOrganization.toLowerCase() === ORGANIZATION.toLowerCase() } };
    },
    async status() { return { payload: plan, status: publicStatus(await discover()) }; },
    async register() {
      if (organizationSecret.length < 32) throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'SIDECAR_ADMIN_SECRET is not configured on the ACSM backend.');
      if (secretOrganization.toLowerCase() !== ORGANIZATION.toLowerCase()) throw fail(403, 'ORGANIZATION_SECRET_MISMATCH', 'The configured organization secret is not bound to IFSC-GASPAR.');
      const existing = await discover();
      if (existing) return { duplicatePrevented: true, payload: plan, status: publicStatus(existing) };
      const response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/register`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-M2M-Key': key, 'X-Sidecar-Secret': organizationSecret }, body: JSON.stringify(plan) });
      const receipt = await response.json().catch(() => null);
      if (!response.ok) throw fail(response.status, 'CONSUMER_REGISTRATION_FAILED', clean(receipt?.error?.message || receipt?.error) || 'The Data Space rejected the consumer registration.');
      const reconciled = await discover();
      const status = publicStatus(reconciled, receipt);
      if (!reconciled || !status.participantId || !status.assetId || !status.federationId || status.resources.length) throw fail(502, 'CONSUMER_REGISTRATION_NOT_RECONCILED', 'The ACSM consumer identity was not confirmed by discovery without published resources.');
      return { duplicatePrevented: false, payload: plan, status, diagnostics: status.sidecarRegistered === false ? 'Identity registered, but Sidecar association was not confirmed.' : null };
    },
  });
}

export function consumerRegistrationError(error) {
  return { status: Number(error?.status) || 500, body: { ok: false, error: { code: error?.code || 'CONSUMER_REGISTRATION_ERROR', message: error?.message || 'Consumer registration is unavailable.' } } };
}
