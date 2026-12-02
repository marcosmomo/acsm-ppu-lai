import { publicationResources } from './dataResourcePublication.mjs';

export const FEDERATION_ORGANIZATION = 'IFSC-GASPAR';
export const FEDERATION_API_ROOT = 'https://dataspace-v2.vercel.app';

const clean = (value) => typeof value === 'string' ? value.trim() : '';
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function records(body, keys) {
  if (Array.isArray(body)) return body;
  for (const key of keys) if (Array.isArray(body?.[key])) return body[key];
  return body?.data && body.data !== body ? records(body.data, keys) : [];
}

export function federationRecords(body) { return records(body, ['federations', 'items', 'results', 'records']); }
export function membershipRecords(body) { return records(body, ['memberships', 'items', 'results', 'records']); }

export function displayFederationValue(value) {
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'Not confirmed';
  if (value && typeof value === 'object') return JSON.stringify(value);
  return clean(value) || (Number.isFinite(value) ? String(value) : 'Not confirmed');
}

export function membershipFields(record) {
  return {
    participantId: record?.participantId ?? null, assetId: record?.assetId ?? null,
    equipmentSlug: record?.equipmentSlug ?? null,
    federationId: record?.federationId ?? record?.federation?.id ?? null,
    federationName: record?.federationName ?? record?.federation?.name ?? null,
    membershipId: record?.membershipId ?? record?.id ?? null, status: record?.status ?? null,
    resources: Array.isArray(record?.resources) ? record.resources.map((item) => typeof item === 'string' ? item : item?.id).filter(Boolean) : [],
    version: record?.version ?? null,
    approval: record?.approval ?? record?.approvalData ?? record?.approvedBy ?? null,
    raw: record,
  };
}

export function buildCreateFederationRequest(name, type = 'Open') {
  const normalized = clean(name);
  if (normalized.length < 2 || normalized.length > 160) throw fail(400, 'FEDERATION_NAME_INVALID', 'Federation name must contain 2 to 160 characters.');
  if (type !== 'Open') throw fail(400, 'FEDERATION_TYPE_INVALID', 'Administrative creation is currently restricted to Open federations.');
  return { organization: FEDERATION_ORGANIZATION, name: normalized, type };
}

export function buildJoinFederationRequest(input, memberships = []) {
  const federationId = clean(input?.federationId);
  const equipmentSlug = clean(input?.equipmentSlug).toLowerCase();
  const resources = [...new Set((Array.isArray(input?.resources) ? input.resources : []).map(clean).filter(Boolean))];
  if (!ID.test(federationId)) throw fail(400, 'FEDERATION_ID_INVALID', 'federationId is invalid.');
  if (!SLUG.test(equipmentSlug)) throw fail(400, 'EQUIPMENT_SLUG_INVALID', 'equipmentSlug is invalid.');
  const participantMemberships = memberships.map(membershipFields).filter((item) => item.equipmentSlug === equipmentSlug);
  if (!participantMemberships.length) throw fail(404, 'PARTICIPANT_NOT_FOUND', 'The selected existing participant was not found in official memberships.');
  if (participantMemberships.some((item) => item.federationId === federationId)) throw fail(409, 'MEMBERSHIP_ALREADY_EXISTS', 'The participant already has a membership in the destination federation.');
  const originId = clean(input?.originFederationId);
  if (originId && originId === federationId) throw fail(409, 'DESTINATION_EQUALS_ORIGIN', 'The destination federation must differ from the origin federation.');
  const allowed = new Set(publicationResources(equipmentSlug).map((item) => item.id));
  if (!resources.length || resources.some((id) => !allowed.has(id))) throw fail(400, 'MEMBERSHIP_RESOURCES_INVALID', 'Select one or more resources from the participant official catalog.');
  return { organization: FEDERATION_ORGANIZATION, equipmentSlug, resources };
}

export function federationManagementError(error) {
  const status = [400, 401, 403, 404, 409, 502, 503].includes(error?.status) ? error.status : 500;
  return { status, body: { ok: false, error: { code: clean(error?.code) || 'FEDERATION_MANAGEMENT_FAILED', message: status === 500 ? 'Federation Management failed.' : error.message } } };
}

export function createFederationManagementService({ env = process.env, fetchImpl = fetch, apiRoot = FEDERATION_API_ROOT } = {}) {
  const key = clean(env.M2M_API_KEY); const secret = clean(env.SIDECAR_ADMIN_SECRET);
  function credentials() {
    if (!key) throw fail(503, 'M2M_KEY_NOT_CONFIGURED', 'M2M_API_KEY is not configured on the ACSM backend.');
    if (!secret) throw fail(503, 'ORGANIZATION_SECRET_NOT_CONFIGURED', 'SIDECAR_ADMIN_SECRET is not configured on the ACSM backend.');
    return { 'X-M2M-Key': key, 'X-Sidecar-Secret': secret };
  }
  async function request(path, options = {}) {
    const response = await fetchImpl(`${apiRoot}${path}`, { cache: 'no-store', ...options, headers: { Accept: 'application/json', ...credentials(), ...options.headers } });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status, body?.error?.code || `M2M_HTTP_${response.status}`, body?.error?.message || body?.message || `M2M request failed (${response.status}).`);
    return body;
  }
  async function listFederations({ q = '' } = {}) {
    const query = new URLSearchParams({ organization: FEDERATION_ORGANIZATION }); if (clean(q)) query.set('q', clean(q));
    const body = await request(`/api/m2m/federations?${query}`); return { federations: federationRecords(body), raw: body };
  }
  async function listMemberships() {
    const query = new URLSearchParams({ organization: FEDERATION_ORGANIZATION });
    const body = await request(`/api/m2m/memberships?${query}`); return { memberships: membershipRecords(body), raw: body };
  }
  async function createFederation(input) {
    const payload = buildCreateFederationRequest(input?.name, input?.type);
    const body = await request('/api/m2m/federations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    return { payload, result: body };
  }
  async function joinFederation(input) {
    const current = await listMemberships(); const payload = buildJoinFederationRequest(input, current.memberships);
    const body = await request(`/api/m2m/federations/${encodeURIComponent(clean(input.federationId))}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    return { payload, result: body };
  }
  return { listFederations, listMemberships, createFederation, joinFederation };
}
