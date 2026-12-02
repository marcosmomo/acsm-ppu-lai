import { createHash, timingSafeEqual } from 'node:crypto';

export const ACSM_DATA_SPACE_API_VERSION = '1.0';
export const ACSM_DATA_SPACE_COLLECTIONS = Object.freeze([
  'hcm_episodes', 'hcm_events', 'hcm_knowledge', 'hcm_decisions',
  'hcm_effectiveness', 'hcm_level2_projections', 'cps_operational_state',
  'system_analytics_history', 'system_analytics_state',
  'governance_profiles', 'governance_history', 'governance_pending_actions',
]);

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;
const CPS_IDS = new Set(['cpslai1', 'cpslai2', 'cpslai3']);
const INTERNAL_KEY = /^(?:_id|_acsmRevision|_acsmOrder|processedKeys)$/i;
const SENSITIVE_KEY = /(?:password|secret|token|authorization|cookie|credential|apiKey|privateKey|connectionString|mongoUri|replicaSet|hostname)$/i;
const HUMAN_KEY = /^(?:humanContribution|humanCuration|curationHistory|operatorName|userName|email|notes|freeText|rationale|originalKnowledge|content|payload|raw)$/i;

export const ACSM_DATA_SPACE_RESOURCES = Object.freeze({
  'hcm/episodes': { type: 'hcm-episode', collection: 'hcm_episodes', id: 'episodeId', time: 'openedAt' },
  'hcm/events': { type: 'hcm-event', collection: 'hcm_events', id: 'eventId', time: 'timestamp' },
  'hcm/knowledge': { type: 'hcm-knowledge', collection: 'hcm_knowledge', id: 'knowledgeId', time: 'createdAt' },
  'hcm/decisions': { type: 'hcm-decision', collection: 'hcm_decisions', id: 'decisionId', time: 'timestamp' },
  'hcm/effectiveness': { type: 'hcm-effectiveness', collection: 'hcm_effectiveness', id: 'effectivenessId', time: 'timestamp' },
  'hcm/level2': { type: 'hcm-level2-projection', collection: 'hcm_level2_projections', id: 'recordId', time: 'lastSeenAt' },
  'operational-states': { type: 'cps-operational-state', collection: 'cps_operational_state', id: 'cpsId', time: 'updatedAt' },
  'system-analytics/history': { type: 'system-analytics-history', collection: 'system_analytics_history', id: 'recordId', time: 'timestamp', embedded: true },
  'system-analytics/latest': { type: 'system-analytics-latest', collection: 'system_analytics_state', id: 'stateId', time: 'updatedAt', singleton: true },
  'governance/profiles': { type: 'governance-profile', collection: 'governance_profiles', id: 'profileId', time: 'updatedAt' },
  'governance/history': { type: 'governance-history', collection: 'governance_history', id: 'id', time: 'timestamp' },
  'governance/pending-actions': { type: 'governance-pending-action', collection: 'governance_pending_actions', id: 'actionId', time: 'createdAt' },
});

const cloneSafe = (value) => {
  if (Array.isArray(value)) return value.map(cloneSafe);
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value._bsontype && typeof value.toString === 'function') return value.toString();
  const result = {};
  const publicKeys = new Set();
  for (const [key, item] of Object.entries(value)) {
    if (INTERNAL_KEY.test(key) || SENSITIVE_KEY.test(key) || HUMAN_KEY.test(key)) continue;
    const publicKey = key.toLowerCase();
    if (publicKeys.has(publicKey)) continue;
    publicKeys.add(publicKey);
    result[key] = cloneSafe(item);
  }
  return result;
};

const first = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const cpsOf = (document) => first(document.cpsId, document.targetCps, document.identity?.cpsId, document.projection?.identity?.cpsId);
const embeddedProvenanceOf = (document) => document.originalKnowledge?.provenance && typeof document.originalKnowledge.provenance === 'object'
  ? document.originalKnowledge.provenance : null;
const sourceOf = (document) => first(document.source, document.origin?.knowledgeSource, document.provenance?.source, document.evidenceProvenance?.source, embeddedProvenanceOf(document)?.source);
const provenanceOf = (document) => first(document.provenance?.classification, document.provenance?.type, document.evidenceProvenance?.classification, document.evidenceProvenance?.type, embeddedProvenanceOf(document)?.classification, embeddedProvenanceOf(document)?.source, document.source);
const typeOf = (document) => first(document.type, document.eventType, document.knowledgeType, document.decisionType, document.historyType);
const normalizeTime = (value) => {
  if (value instanceof Date) return value.toISOString();
  if (Number.isFinite(value)) return new Date(value).toISOString();
  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

function projectDocument(resource, document) {
  const safe = cloneSafe(document);
  const id = String(first(document[resource.id], document._id, '') || '');
  delete safe._id;
  const projected = { ...safe, [resource.id]: id };
  const cpsId = cpsOf(document);
  if (cpsId) projected.cpsId = String(cpsId).toLowerCase();
  const source = sourceOf(document);
  if (source) projected.source = source;
  const provenance = provenanceOf(document);
  if (document.provenance && typeof document.provenance === 'object') projected.provenance = cloneSafe(document.provenance);
  else if (document.evidenceProvenance && typeof document.evidenceProvenance === 'object') projected.provenance = cloneSafe(document.evidenceProvenance);
  else if (embeddedProvenanceOf(document)) projected.provenance = cloneSafe(embeddedProvenanceOf(document));
  else if (provenance) projected.provenance = provenance;
  const evidenceSource = first(document.provenance?.source, document.evidenceProvenance?.source, embeddedProvenanceOf(document)?.source, source, provenance);
  projected.synthetic = ['DEMONSTRATION_SYNTHETIC', 'SYNTHETIC'].some((marker) => String(evidenceSource || provenance || '').toUpperCase().includes(marker));
  projected.physicalValidation = document.physicalValidation === true || document.provenance?.physicalValidation === true || document.evidenceProvenance?.physicalValidation === true || embeddedProvenanceOf(document)?.physicalValidation === true;
  return projected;
}

const parseText = (params, name) => {
  const value = params.get(name);
  if (value === null || value === '') return undefined;
  if (value.length > 160 || value.includes('\0') || value.startsWith('$') || /[{}\[\]]/.test(value)) throw apiError(400, 'INVALID_FILTER', `Invalid ${name}.`);
  return value;
};
const parseIso = (params, name) => {
  const value = parseText(params, name);
  if (!value) return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw apiError(400, 'INVALID_TIME_RANGE', `${name} must be an ISO-8601 timestamp.`);
  return new Date(parsed).toISOString();
};
const apiError = (status, code, message) => Object.assign(new Error(message), { status, code });
const encodeCursor = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decodeCursor = (value, resource) => {
  if (!value) return null;
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (decoded.resource !== resource.type || typeof decoded.id !== 'string') throw new Error();
    return decoded;
  } catch { throw apiError(400, 'INVALID_CURSOR', 'Cursor is invalid for this resource.'); }
};

export function authorizeAcsmDataSpace(headers, token) {
  if (!token) throw apiError(503, 'QUERY_TOKEN_NOT_CONFIGURED', 'ACSM Data Space query token is not configured.');
  const header = headers?.get?.('authorization') || headers?.authorization || '';
  const supplied = /^Bearer\s+(.+)$/i.exec(String(header))?.[1] || '';
  const expectedDigest = createHash('sha256').update(String(token)).digest();
  const suppliedDigest = createHash('sha256').update(supplied).digest();
  if (!supplied || !timingSafeEqual(expectedDigest, suppliedDigest)) throw apiError(401, 'UNAUTHORIZED', 'A valid bearer query token is required.');
}

function parseQuery(url, resource) {
  const params = new URL(url).searchParams;
  const allowed = new Set(['id', 'cpsId', 'from', 'to', 'source', 'type', 'provenance', 'limit', 'order', 'cursor']);
  for (const key of params.keys()) if (!allowed.has(key)) throw apiError(400, 'UNKNOWN_PARAMETER', `Unknown query parameter: ${key}.`);
  const cpsId = parseText(params, 'cpsId')?.toLowerCase();
  if (cpsId && !CPS_IDS.has(cpsId)) throw apiError(400, 'INVALID_CPS_ID', 'cpsId must identify cpslai1, cpslai2 or cpslai3.');
  const limitText = params.get('limit');
  const limit = limitText === null ? DEFAULT_LIMIT : Number(limitText);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw apiError(400, 'INVALID_LIMIT', `limit must be an integer from 1 to ${MAX_LIMIT}.`);
  const order = params.get('order') || 'desc';
  if (!['asc', 'desc'].includes(order)) throw apiError(400, 'INVALID_ORDER', 'order must be asc or desc.');
  const from = parseIso(params, 'from');
  const to = parseIso(params, 'to');
  if (from && to && from > to) throw apiError(400, 'INVALID_TIME_RANGE', 'from must not be after to.');
  return { id: parseText(params, 'id'), cpsId, from, to, source: parseText(params, 'source'), type: parseText(params, 'type'), provenance: parseText(params, 'provenance'), limit, order, cursor: decodeCursor(params.get('cursor'), resource) };
}

async function loadDocuments(db, resource) {
  if (resource.embedded) {
    const singleton = await db.collection(resource.collection).findOne({ _id: 'acsm-system-history' });
    if (!singleton) return [];
    return [
      ...(singleton.snapshots || []).map((entry) => ({ ...(entry.value || entry), recordId: entry.recordId || entry.value?.recordId, historyType: 'snapshot', order: entry.order })),
      ...(singleton.learningHistory || []).map((entry) => ({ ...(entry.value || entry), recordId: entry.recordId || entry.value?.recordId, historyType: 'learning', order: entry.order })),
    ];
  }
  if (resource.singleton) {
    const document = await db.collection(resource.collection).findOne({ _id: 'acsm-system-analytics-latest' });
    if (!document?.latest) return [];
    return [{ ...document.latest, stateId: document.stateId || 'acsm-system-analytics-latest', updatedAt: document.updatedAt, revision: document.revision }];
  }
  const documents = await db.collection(resource.collection).find({}).toArray();
  return resource.collection === 'cps_operational_state' ? documents.filter((item) => item._id !== 'acsm-read-model') : documents;
}

const comparableTime = (document, resource) => normalizeTime(first(document[resource.time], document.timestamp, document.ts, document.calculatedAt, document.lastSeenAt, document.createdAt, document.startedAt, document.updatedAt, document.registry?.updatedAt, document.registry?.lastUpdate)) || '';
const matches = (document, resource, query) => {
  if (query.id && String(first(document[resource.id], document._id, '')) !== query.id) return false;
  if (query.cpsId && String(cpsOf(document) || '').toLowerCase() !== query.cpsId) return false;
  if (query.source && String(sourceOf(document) || '') !== query.source) return false;
  if (query.type && String(typeOf(document) || '') !== query.type) return false;
  if (query.provenance) {
    const candidates = [provenanceOf(document), document.provenance?.source, document.evidenceProvenance?.source, embeddedProvenanceOf(document)?.source];
    if (!candidates.some((value) => String(value || '') === query.provenance)) return false;
  }
  const time = comparableTime(document, resource);
  return (!query.from || time >= query.from) && (!query.to || time <= query.to);
};

export async function queryAcsmDataSpace({ db, resourcePath, url, databaseName = 'acsm_ppu_lai_db' }) {
  if (!db) throw apiError(503, 'DATABASE_UNAVAILABLE', 'ACSM query database is unavailable.');
  const resource = ACSM_DATA_SPACE_RESOURCES[resourcePath];
  if (!resource) throw apiError(404, 'RESOURCE_NOT_FOUND', 'Unknown ACSM Data Space resource.');
  const query = parseQuery(url, resource);
  const direction = query.order === 'asc' ? 1 : -1;
  const documents = (await loadDocuments(db, resource)).filter((item) => matches(item, resource, query));
  documents.sort((a, b) => direction * (comparableTime(a, resource).localeCompare(comparableTime(b, resource)) || String(first(a[resource.id], a._id, '')).localeCompare(String(first(b[resource.id], b._id, '')))));
  const afterCursor = query.cursor ? documents.filter((item) => {
    const time = comparableTime(item, resource); const id = String(first(item[resource.id], item._id, ''));
    const comparison = time.localeCompare(query.cursor.time) || id.localeCompare(query.cursor.id);
    return direction * comparison > 0;
  }) : documents;
  const page = afterCursor.slice(0, query.limit + 1);
  const hasMore = page.length > query.limit;
  const selected = page.slice(0, query.limit);
  const last = selected.at(-1);
  return {
    apiVersion: ACSM_DATA_SPACE_API_VERSION,
    resource: { type: resource.type, collection: resource.collection },
    data: selected.map((item) => projectDocument(resource, item)),
    page: { limit: query.limit, returned: selected.length, order: query.order, nextCursor: hasMore && last ? encodeCursor({ resource: resource.type, time: comparableTime(last, resource), id: String(first(last[resource.id], last._id, '')) }) : null },
    provenance: { system: 'acsm-ppu-lai', database: databaseName, readOnly: true },
    generatedAt: new Date().toISOString(),
  };
}

export function errorResponse(error) {
  const status = Number(error?.status) || 500;
  return { status, body: { apiVersion: ACSM_DATA_SPACE_API_VERSION, error: { code: error?.code || 'QUERY_FAILED', message: status >= 500 ? 'ACSM query service is unavailable.' : error.message } } };
}
