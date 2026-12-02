import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIVE_OFFICIAL_AAS_REFERENCES, createOfficialAasDocumentSource } from '../evolution/officialAasCatalog.mjs';

const DATA_SPACE_ROOT = 'https://dataspace-v2.vercel.app';
const SESSION_COOKIE = 'acsm_admin_session';
const CPS_IDS = new Set(['cpslai1', 'cpslai2', 'cpslai3']);
const ACSM_SYSTEM_ID = 'acsm-ppu-lai';
const ACSM_SYSTEM_CAPABILITIES = Object.freeze([
  'SystemOperationalState',
  'OperationalGovernance',
  'HumanCentricManufacturing',
  'SystemAnalytics',
]);
const normalizeCpsId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([123])$/, 'cpslai$1');
const normalizePublicationId = (value) => String(value || '').trim().toLowerCase() === ACSM_SYSTEM_ID
  ? ACSM_SYSTEM_ID
  : normalizeCpsId(value);
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const cleanText = (value) => typeof value === 'string' ? value.trim() : '';
const cpsLabel = (cpsId) => `CPS-LAI-${cpsId.at(-1).padStart(2, '0')}`;

function textAt(elements, idShort) {
  const item = elements.find((entry) => entry?.idShort === idShort);
  const value = item?.value;
  if (typeof value === 'string') return value.trim();
  const localized = Array.isArray(value)
    ? value.find((entry) => String(entry?.language || '').toLowerCase() === 'en') || value[0]
    : value;
  return cleanText(localized?.text);
}

export async function loadOfficialPublicationAsset(cpsIdInput, {
  rootDir = path.resolve(process.cwd(), 'cps-defs'),
  fileSystem = fs,
} = {}) {
  const cpsId = normalizePublicationId(cpsIdInput);
  if (cpsId === ACSM_SYSTEM_ID) {
    return Object.freeze({
      cpsId: ACSM_SYSTEM_ID,
      cpsLabel: 'ACSM-PPU-LAI',
      name: 'ACSM-PPU-LAI',
      equipmentType: 'ManufacturingLifecycleManagementSystem',
      baseUrl: 'http://127.0.0.1:3110',
      capabilities: ACSM_SYSTEM_CAPABILITIES,
      systemIdentity: true,
    });
  }
  if (!CPS_IDS.has(cpsId)) throw fail(400, 'UNSUPPORTED_CPS', 'Only the three CPS-LAI assets and ACSM-PPU-LAI are supported.');
  const reference = ACTIVE_OFFICIAL_AAS_REFERENCES[cpsId];
  if (!reference || reference.authorizationStatus !== 'ACTIVE') throw fail(503, 'OFFICIAL_AAS_UNAVAILABLE', 'No active official AAS is catalogued for this CPS.');

  try {
    const source = createOfficialAasDocumentSource({ rootDir, fileSystem });
    const verified = await source.resolve(reference);
    const aasPath = path.resolve(rootDir, reference.locator);
    const bytes = fileSystem.readFileSync(aasPath);
    const contentHash = createHash('sha256').update(bytes).digest('hex');
    if (verified.contentHash !== reference.contentHash || contentHash !== reference.contentHash) {
      throw fail(503, 'OFFICIAL_AAS_HASH_MISMATCH', 'Official AAS content does not match its catalog hash.');
    }
    const document = JSON.parse(bytes.toString('utf8'));
    const shells = document.assetAdministrationShells;
    if (!Array.isArray(shells) || shells.length !== 1) throw fail(503, 'OFFICIAL_AAS_IDENTITY_INVALID', 'Official AAS identity is ambiguous.');
    const shell = shells[0];
    const nameplate = (document.submodels || []).filter((entry) => entry?.idShort === 'DigitalNameplate');
    const capabilitiesSubmodels = (document.submodels || []).filter((entry) => entry?.idShort === 'Capabilities');
    if (nameplate.length !== 1 || capabilitiesSubmodels.length > 1) throw fail(503, 'OFFICIAL_AAS_SUBMODEL_INVALID', 'Official AAS nameplate or Capabilities submodel is ambiguous.');
    const nameplateElements = nameplate[0].submodelElements || [];
    const declaredCpsId = normalizeCpsId(textAt(nameplateElements, 'CPSId'));
    const aasId = cleanText(shell.id);
    const assetId = cleanText(shell.assetInformation?.globalAssetId);
    const equipmentType = textAt(nameplateElements, 'ManufacturerProductDesignation');
    if (declaredCpsId !== cpsId || aasId !== reference.aasId || assetId !== reference.assetId || !equipmentType) {
      throw fail(503, 'OFFICIAL_AAS_IDENTITY_MISMATCH', 'Official AAS identity does not match the active catalog entry.');
    }

    const capabilityNames = [...new Set((verified.capabilities || [])
      .filter((entry) => entry?.kind === 'CAPABILITY' && entry?.evidenceLevel === 'DECLARED_ONLY')
      .map((entry) => cleanText(entry.name))
      .filter(Boolean))];
    const cpslai1CapabilityOrder = ['MaterialTransport', 'ConveyorForward', 'ConveyorReverse', 'PieceSeparation', 'SlideActuation'];
    if (cpsId === 'cpslai1') {
      const rank = new Map(cpslai1CapabilityOrder.map((name, index) => [name, index]));
      capabilityNames.sort((left, right) => (rank.get(left) ?? Number.MAX_SAFE_INTEGER) - (rank.get(right) ?? Number.MAX_SAFE_INTEGER));
      if (cpslai1CapabilityOrder.some((name) => !capabilityNames.includes(name))) {
        throw fail(503, 'OFFICIAL_AAS_CAPABILITIES_INCOMPLETE', 'Official AAS does not declare the expected CPS-LAI-01 capabilities.');
      }
    }

    return Object.freeze({
      cpsId,
      cpsLabel: cpsLabel(cpsId),
      name: `${cpsLabel(cpsId)} — ${equipmentType}`,
      equipmentType,
      aasId,
      assetId,
      baseUrl: `http://127.0.0.1:${3100 + Number(cpsId.at(-1))}`,
      contentHash,
      capabilities: Object.freeze(capabilityNames),
    });
  } catch (error) {
    if (error?.status) throw error;
    throw fail(503, 'OFFICIAL_AAS_UNAVAILABLE', 'Unable to verify the official AAS for this CPS.');
  }
}

export async function getPublicationPreview(cpsId, options = {}) {
  const asset = await loadOfficialPublicationAsset(cpsId, options);
  const preview = {
    cpsId: asset.cpsId,
    name: asset.name,
    equipmentType: asset.equipmentType,
    baseUrl: asset.baseUrl,
    capabilities: [...asset.capabilities],
    organization: asset.systemIdentity ? 'IFSC-GASPAR' : '',
    sidecarEndpoint: '',
    federation: { create: { name: asset.systemIdentity ? 'IFSC' : '', type: asset.systemIdentity ? 'Open' : '' } },
    governance: { accessTokenTtlMinutes: 15, requiresManualApproval: false },
  };
  if (!asset.systemIdentity) {
    preview.aasId = asset.aasId;
    preview.assetId = asset.assetId;
    preview.aasSha256 = asset.contentHash;
  }
  return preview;
}

function validHttpsSidecarEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !hostname || url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '') || hostname === 'localhost' || hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') || /^\d+(?:\.\d+){3}$/.test(hostname) || hostname.includes(':') || !hostname.includes('.')) return null;
  return `https://${hostname}${url.port ? `:${url.port}` : ''}`;
}

export async function buildPublicationPayload(input, options = {}) {
  const asset = await loadOfficialPublicationAsset(input?.cpsId, options);
  const organization = cleanText(input?.organization);
  const federationName = cleanText(input?.federationName);
  const federationType = cleanText(input?.federationType);
  const sidecarEndpoint = validHttpsSidecarEndpoint(cleanText(input?.sidecarEndpoint));
  if (organization.length < 2 || organization.length > 160) throw fail(400, 'INVALID_ORGANIZATION', 'Organization must contain 2 to 160 characters.');
  if (federationName.length < 2 || federationName.length > 160) throw fail(400, 'INVALID_FEDERATION_NAME', 'Federation name must contain 2 to 160 characters.');
  if (federationType.length < 2 || federationType.length > 80) throw fail(400, 'INVALID_FEDERATION_TYPE', 'Federation type must contain 2 to 80 characters.');
  if (!sidecarEndpoint) throw fail(400, 'INVALID_SIDECAR_ENDPOINT', 'Sidecar endpoint must be an approved HTTPS origin without credentials, path, query or fragment.');

  return {
    name: asset.name,
    baseUrl: asset.baseUrl,
    sidecarEndpoint,
    organization,
    equipmentSlug: asset.cpsId,
    capabilities: [...asset.capabilities],
    federation: { create: { name: federationName, type: federationType } },
    governance: { accessTokenTtlMinutes: 15, requiresManualApproval: false },
  };
}

export function createAdminSessionCookie({ subject, roles = ['ACSM_ADMIN'], expiresAt }, secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Admin session signing secret is not configured.');
  const payload = Buffer.from(JSON.stringify({ sub: subject, roles, exp: expiresAt })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function validateDataSpaceAdminCredential(candidate, env = process.env) {
  const configuredCredential = env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const sessionSecret = env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  if (typeof configuredCredential !== 'string' || configuredCredential.length < 32 ||
      typeof sessionSecret !== 'string' || sessionSecret.length < 32 ||
      configuredCredential === sessionSecret ||
      configuredCredential === env.M2M_API_KEY || configuredCredential === env.SIDECAR_ADMIN_SECRET) {
    return { configured: false, valid: false };
  }
  if (typeof candidate !== 'string' || candidate.length > 4096) return { configured: true, valid: false };
  const expected = createHash('sha256').update(configuredCredential, 'utf8').digest();
  const supplied = createHash('sha256').update(candidate, 'utf8').digest();
  return { configured: true, valid: timingSafeEqual(expected, supplied) };
}

export const DATA_SPACE_ADMIN_SESSION_TTL_SECONDS = 15 * 60;

export function createDataSpaceAdminSession(env = process.env, now = Date.now()) {
  const secret = env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  const credential = env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  if (typeof credential !== 'string' || credential.length < 32 || typeof secret !== 'string' || secret.length < 32 ||
      credential === secret || credential === env.M2M_API_KEY || credential === env.SIDECAR_ADMIN_SECRET) {
    throw fail(503, 'ADMIN_SESSION_NOT_CONFIGURED', 'Administrative publication authentication is not configured.');
  }
  const expiresAt = Math.floor(now / 1000) + DATA_SPACE_ADMIN_SESSION_TTL_SECONDS;
  return {
    value: createAdminSessionCookie({ subject: 'local-data-space-admin', expiresAt }, secret),
    expiresAt,
  };
}

export function verifyDataSpaceAdminSession(cookieHeader, secret, now = Date.now()) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof cookieHeader !== 'string') return false;
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) return false;
  const token = cookie.slice(SESSION_COOKIE.length + 1);
  if (token.length > 4096) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return false;
  try {
    const expected = createHmac('sha256', secret).update(payload).digest();
    const supplied = Buffer.from(signature, 'base64url');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const expiry = Number(claims.exp);
    return typeof claims.sub === 'string' && claims.sub.trim().length > 0 &&
      Array.isArray(claims.roles) && claims.roles.includes('ACSM_ADMIN') &&
      Number.isFinite(expiry) && expiry > Math.floor(now / 1000);
  } catch { return false; }
}

export function requireSameOrigin(request) {
  const origin = request.headers.get('origin');
  let requestOrigin;
  try { requestOrigin = new URL(request.url).origin; } catch { throw fail(400, 'INVALID_REQUEST_ORIGIN', 'Request origin is invalid.'); }
  const authorizedLocalOrigins = new Set(['http://localhost:3000', 'http://127.0.0.1:3000']);
  const sameAuthorizedLocalEndpoint = authorizedLocalOrigins.has(origin) && authorizedLocalOrigins.has(requestOrigin);
  if (!origin || (origin !== requestOrigin && !sameAuthorizedLocalEndpoint)) {
    throw fail(403, 'CROSS_ORIGIN_REQUEST_REJECTED', 'Cross-origin publication requests are not allowed.');
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && !['same-origin', 'same-site'].includes(fetchSite)) throw fail(403, 'CROSS_ORIGIN_REQUEST_REJECTED', 'Cross-origin publication requests are not allowed.');
}

function discoveryRecords(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['items', 'results', 'equipments', 'assets', 'records']) {
    if (Array.isArray(body?.[key])) return body[key];
  }
  if (Array.isArray(body?.data)) return body.data;
  if (body?.data && typeof body.data === 'object') return discoveryRecords(body.data);
  if (body?.equipment && typeof body.equipment === 'object') return [body.equipment];
  if (body?.asset && typeof body.asset === 'object') return [body.asset];
  if (body && typeof body === 'object' && (body.equipmentSlug || body.slug)) return [body];
  return null;
}

const slugOf = (record) => normalizePublicationId(record?.equipmentSlug || record?.slug || record?.equipment?.slug);
function stateFor(record) {
  return record?.sidecarRegistered === true || record?.m2mAccessConfigured === true || record?.accessConfigured === true
    ? 'M2M_ACCESS_CONFIGURED' : 'REGISTERED_IN_CATALOG';
}
function publicRegistration(record, cpsId) {
  return {
    state: stateFor(record),
    participantId: cleanText(record?.participantId) || null,
    assetId: cleanText(record?.assetId) || null,
    equipmentSlug: cpsId,
    sidecarRegistered: record?.sidecarRegistered === true,
  };
}

export function createDataSpacePublicationService({ env = process.env, fetchImpl = fetch, rootDir, fileSystem, now = Date.now } = {}) {
  async function discover(cpsId) {
    const key = cleanText(env.M2M_API_KEY);
    if (!key) throw fail(503, 'M2M_NOT_CONFIGURED', 'M2M publication is not configured.');
    const url = new URL('/api/m2m/discover', DATA_SPACE_ROOT);
    url.searchParams.set('slug', cpsId);
    url.searchParams.set('equipmentType', cpsId);
    url.searchParams.set('limit', '10');
    let response;
    try { response = await fetchImpl(url, { method: 'GET', cache: 'no-store', headers: { 'X-M2M-Key': key, Accept: 'application/json' } }); }
    catch { throw fail(502, 'M2M_DISCOVERY_UNAVAILABLE', 'Unable to query Data Space registration status.'); }
    if (!response.ok) throw fail(502, 'M2M_DISCOVERY_FAILED', 'Data Space registration status could not be verified.');
    const body = await response.json().catch(() => null);
    const records = discoveryRecords(body);
    if (!records) throw fail(502, 'M2M_DISCOVERY_RESPONSE_INVALID', 'Data Space returned an unsupported discovery response.');
    return records.find((record) => slugOf(record) === cpsId) || null;
  }

  async function status(cpsIdInput) {
    const asset = await loadOfficialPublicationAsset(cpsIdInput, { rootDir, fileSystem });
    const record = await discover(asset.cpsId);
    return record ? publicRegistration(record, asset.cpsId) : {
      state: 'NOT_PUBLISHED', participantId: null, assetId: asset.assetId,
      equipmentSlug: asset.cpsId, sidecarRegistered: false,
    };
  }

  async function publish(input) {
    let payload;
    try { payload = await buildPublicationPayload(input, { rootDir, fileSystem }); }
    catch (error) { throw error; }
    const existing = await discover(payload.equipmentSlug);
    if (existing) return { status: 409, body: { ok: false, alreadyRegistered: true, ...publicRegistration(existing, payload.equipmentSlug) } };
    const key = cleanText(env.M2M_API_KEY);
    let response;
    try {
      response = await fetchImpl(`${DATA_SPACE_ROOT}/api/m2m/register`, {
        method: 'POST', cache: 'no-store',
        headers: { 'X-M2M-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch { throw fail(502, 'M2M_PUBLICATION_UNAVAILABLE', 'Data Space publication request failed.'); }
    const body = await response.json().catch(() => null);
    if (!response.ok) throw fail(response.status >= 400 && response.status < 500 ? response.status : 502,
      'M2M_PUBLICATION_REJECTED', 'Data Space rejected the publication request.');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(502, 'M2M_RESPONSE_INVALID', 'Data Space returned an invalid publication response.');
    const result = body.data && typeof body.data === 'object' ? body.data : body;
    const sidecarRegistered = result.sidecarRegistered === true;
    const publishedAssetId = cleanText(result.assetId) || payload.assetId;
    const publicResult = {
      ok: sidecarRegistered,
      state: sidecarRegistered ? 'M2M_ACCESS_CONFIGURED' : 'REGISTERED_IN_CATALOG',
      participantId: cleanText(result.participantId) || null,
      assetId: publishedAssetId,
      equipmentSlug: payload.equipmentSlug,
      sidecarRegistered,
      partial: !sidecarRegistered,
    };
    return { status: sidecarRegistered ? 200 : 202, body: publicResult };
  }

  return Object.freeze({ status, publish });
}

export function publicationAdminAllowed(request, env = process.env, now = Date.now) {
  return verifyDataSpaceAdminSession(request.headers.get('cookie'), env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET, now());
}

export function publicationError(error) {
  const status = Number(error?.status) || 500;
  return { status, body: { ok: false, error: { code: error?.code || 'PUBLICATION_ERROR', message: status >= 500 ? 'Publication service is unavailable.' : error.message } } };
}
