import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

export const QUERY_API_VERSION = '1.0';
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

export const RESOURCES = Object.freeze({
  '/api/v1/operational': Object.freeze({
    type: 'operational', collection: 'operational_records', catalog: 'operational',
    idField: 'recordId', timeField: 'sourceTimestamp', filters: ['recordType', 'topic'],
  }),
  '/api/v1/cognitive': Object.freeze({
    type: 'cognitive', collection: 'cognitive_knowledge', catalog: 'cognitive',
    idField: 'knowledgeId', timeField: 'generatedAt', filters: ['modelVersion', 'episodeId', 'correlationId'],
  }),
  '/api/v1/ppu/events': Object.freeze({
    type: 'ppu-event', collection: 'ppu_events', catalog: 'ppu-lifecycle',
    idField: 'eventId', timeField: 'occurredAt', filters: ['operation', 'result', 'correlationId', 'commandId'],
  }),
  '/api/v1/hcm/episodes': Object.freeze({
    type: 'hcm-episode', collection: 'hcm_episodes', catalog: 'hcm-local',
    idField: 'episodeId', timeField: 'updatedAt', filters: ['status', 'trigger'],
  }),
  '/api/v1/hcm/knowledge': Object.freeze({
    type: 'hcm-knowledge', collection: 'hcm_knowledge', catalog: 'hcm-local',
    idField: 'knowledgeId', timeField: 'createdAt', filters: ['source', 'episodeId'],
  }),
});

const SENSITIVE_KEYS = /(?:password|secret|token|authorization|cookie|credential|api[_-]?key|private[_-]?key|^(?:owner|requester|decisionBy)(?:Email|Name|Id)$)/i;
const OMIT_BY_RESOURCE = Object.freeze({
  cognitive: new Set(['originalPayload', 'payload']),
  'ppu-event': new Set(['payload', 'actor', 'humanDecision']),
  'hcm-episode': new Set(['originalSnapshot', 'payload', 'events', 'decisions', 'contextSnapshot', 'recommendation']),
  'hcm-knowledge': new Set(['originalKnowledge', 'payload', 'humanCuration', 'curationHistory']),
});
const MONGO_PROJECTION_BY_RESOURCE = Object.freeze({
  cognitive: { originalPayload: 0, payload: 0 },
  'ppu-event': { payload: 0, actor: 0, humanDecision: 0 },
  'hcm-episode': { originalSnapshot: 0, payload: 0, events: 0, decisions: 0, contextSnapshot: 0, recommendation: 0 },
  'hcm-knowledge': { originalKnowledge: 0, payload: 0, humanCuration: 0, curationHistory: 0 },
});

export class QueryApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const single = (params, name) => {
  const values = params.getAll(name);
  if (values.length > 1) throw new QueryApiError(400, 'INVALID_PARAMETER', `${name} must be provided once.`);
  return values[0]?.trim() || null;
};

const dateParam = (params, name) => {
  const value = single(params, name);
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new QueryApiError(400, 'INVALID_PARAMETER', `${name} must be an ISO-8601 timestamp.`);
  return date;
};

const integerParam = (params, name, fallback, max) => {
  const value = single(params, name);
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) throw new QueryApiError(400, 'INVALID_PARAMETER', `${name} must be an integer.`);
  const parsed = Number(value);
  if (parsed < 1 || parsed > max) throw new QueryApiError(400, 'INVALID_PARAMETER', `${name} must be between 1 and ${max}.`);
  return parsed;
};

const encodeCursor = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decodeCursor = (value, resource) => {
  if (!value) return null;
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    const time = new Date(decoded.time);
    if (!Number.isFinite(time.getTime()) || typeof decoded.id !== 'string' || decoded.id.length > 512) throw new Error();
    if (decoded.resource !== resource.type) throw new Error();
    return { time, id: decoded.id, resource: decoded.resource };
  } catch {
    throw new QueryApiError(400, 'INVALID_CURSOR', 'cursor is invalid.');
  }
};

function redact(value, omitted = new Set(), depth = 0) {
  if (depth > 12) return '[REDACTED_DEPTH]';
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.slice(0, 500).map((item) => redact(item, omitted, depth + 1));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== '_id' && !omitted.has(key) && !SENSITIVE_KEYS.test(key))
    .map(([key, item]) => [key, redact(item, omitted, depth + 1)]));
}

function normalizeDocument(document, resource, cpsId) {
  const safe = redact(document, OMIT_BY_RESOURCE[resource.type] || new Set());
  safe.cpsId = cpsId;
  safe.dataSpace = {
    assetId: `urn:acsm:cps:${cpsId}`,
    resourceId: safe.dataSpace?.resourceId || `urn:acsm:cps:${cpsId}:${resource.catalog}:${safe[resource.idField]}`,
    catalog: resource.catalog,
    semanticId: safe.dataSpace?.semanticId || `urn:acsm:semantic:${resource.catalog}:v1`,
    schemaVersion: String(safe.dataSpace?.schemaVersion || safe.schemaVersion || '1.0'),
    contentType: 'application/json',
    createdAt: safe.dataSpace?.createdAt || safe[resource.timeField],
    contentHash: safe.dataSpace?.contentHash || safe.contentHash || safe.payloadHash || safe.eventHash || safe.contentSignature || null,
    classification: safe.dataSpace?.classification || 'internal',
    accessPolicyRef: safe.dataSpace?.accessPolicyRef || null,
    contractOfferRef: safe.dataSpace?.contractOfferRef || null,
  };
  return safe;
}

export function parseQuery(url, resource, cpsId) {
  const params = url.searchParams;
  const allowed = new Set(['id', 'from', 'to', 'limit', 'cursor', 'order', ...resource.filters]);
  for (const key of params.keys()) if (!allowed.has(key)) throw new QueryApiError(400, 'UNSUPPORTED_PARAMETER', `${key} is not supported for this resource.`);
  const from = dateParam(params, 'from');
  const to = dateParam(params, 'to');
  if (from && to && from > to) throw new QueryApiError(400, 'INVALID_PARAMETER', 'from must not be after to.');
  const order = single(params, 'order') || 'desc';
  if (!['asc', 'desc'].includes(order)) throw new QueryApiError(400, 'INVALID_PARAMETER', 'order must be asc or desc.');
  const limit = integerParam(params, 'limit', DEFAULT_LIMIT, MAX_LIMIT);
  const cursor = decodeCursor(single(params, 'cursor'), resource);
  const filter = { cpsId };
  const id = single(params, 'id');
  if (id) filter[resource.idField] = id;
  for (const field of resource.filters) {
    const value = single(params, field);
    if (value) filter[field] = value;
  }
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  if (Object.keys(range).length) filter[resource.timeField] = range;
  if (cursor) {
    const operator = order === 'desc' ? '$lt' : '$gt';
    const cursorFilter = { $or: [
      { [resource.timeField]: { [operator]: cursor.time } },
      { [resource.timeField]: cursor.time, [resource.idField]: { [operator]: cursor.id } },
    ] };
    return { filter: { $and: [filter, cursorFilter] }, order, limit };
  }
  return { filter, order, limit };
}

export async function queryResource({ db, cpsId, resource, url, now = () => new Date() }) {
  if (!db?.collection) throw new QueryApiError(503, 'DATABASE_UNAVAILABLE', 'The read database is unavailable.');
  const { filter, order, limit } = parseQuery(url, resource, cpsId);
  const direction = order === 'desc' ? -1 : 1;
  const documents = await db.collection(resource.collection)
    .find(filter, { projection: { _id: 0, ...(MONGO_PROJECTION_BY_RESOURCE[resource.type] || {}) } })
    .sort({ [resource.timeField]: direction, [resource.idField]: direction })
    .limit(limit + 1)
    .toArray();
  const hasMore = documents.length > limit;
  const page = documents.slice(0, limit);
  const last = page.at(-1);
  return {
    apiVersion: QUERY_API_VERSION,
    cps: { id: cpsId },
    resource: { type: resource.type, collection: resource.collection, catalog: resource.catalog },
    data: page.map((document) => normalizeDocument(document, resource, cpsId)),
    page: {
      limit,
      returned: page.length,
      order,
      nextCursor: hasMore && last ? encodeCursor({ resource: resource.type, time: last[resource.timeField], id: String(last[resource.idField]) }) : null,
    },
    generatedAt: now().toISOString(),
    provenance: { source: 'mongodb', cpsId, readOnly: true },
  };
}

const digest = (value) => createHash('sha256').update(value).digest();
export function authorize(headers, auth) {
  if (auth.mode === 'none') return true;
  const header = String(headers?.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || !auth.token) return false;
  return timingSafeEqual(digest(match[1]), digest(auth.token));
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
}

export function createQueryHandler({ db, cpsId, auth, openapi, additionalRoutes = {} }) {
  if (!/^cpslai[123]$/.test(cpsId)) throw new Error('A fixed cpsId is required.');
  return async (request, response) => {
    const requestId = randomUUID();
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/openapi.json') return sendJson(response, 200, openapi);
      const resource = RESOURCES[url.pathname];
      const additionalRoute = additionalRoutes[url.pathname];
      if (!resource && !additionalRoute) throw new QueryApiError(404, 'NOT_FOUND', 'Resource not found.');
      if (request.method !== 'GET') throw new QueryApiError(405, 'METHOD_NOT_ALLOWED', 'Only GET is supported.');
      if (!authorize(request.headers, auth)) throw new QueryApiError(401, 'UNAUTHORIZED', 'A valid bearer token is required.');
      if (additionalRoute) {
        const result = await additionalRoute({ db, cpsId, request, url });
        return sendJson(response, result?.status || 200, result?.body, result?.headers);
      }
      return sendJson(response, 200, await queryResource({ db, cpsId, resource, url }));
    } catch (error) {
      const status = error instanceof QueryApiError ? error.status : 500;
      sendJson(response, status, { apiVersion: QUERY_API_VERSION, error: { code: error.code || 'INTERNAL_ERROR', message: status === 500 ? 'Unable to query the resource.' : error.message, requestId, ...(error.details ? { details: error.details } : {}) } });
    }
  };
}

export function loadQueryApiConfig(env, prefix, defaultPort) {
  const enabled = String(env[`${prefix}_QUERY_API_ENABLED`] || 'false').toLowerCase() === 'true';
  const authMode = String(env[`${prefix}_QUERY_API_AUTH_MODE`] || 'bearer').toLowerCase();
  const profile = String(env[`${prefix}_QUERY_API_PROFILE`] || 'production').toLowerCase();
  const config = Object.freeze({
    enabled,
    profile,
    host: String(env[`${prefix}_QUERY_API_HOST`] || '127.0.0.1').trim(),
    port: Number.parseInt(env[`${prefix}_QUERY_API_PORT`] || String(defaultPort), 10),
    auth: Object.freeze({ mode: authMode, token: String(env[`${prefix}_QUERY_API_TOKEN`] || '') }),
  });
  if (!['bearer', 'none'].includes(config.auth.mode)) throw new Error('QUERY_API_AUTH_MODE must be bearer or none.');
  if (!['production', 'development-local'].includes(config.profile)) throw new Error('QUERY_API_PROFILE must be production or development-local.');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('QUERY_API_PORT is invalid.');
  if (enabled && config.auth.mode === 'bearer' && !config.auth.token) throw new Error('QUERY_API_TOKEN is required when bearer authentication is enabled.');
  const localDevelopment = config.profile === 'development-local' && ['127.0.0.1', '::1', 'localhost'].includes(config.host.toLowerCase());
  if (enabled && config.auth.mode === 'none' && !localDevelopment) throw new Error('Anonymous query access is allowed only for loopback development-local.');
  if (enabled && config.auth.token === 'demo' && !localDevelopment) throw new Error('The demo token is allowed only for loopback development-local.');
  return config;
}

export function createQueryServer(options) {
  return createServer(createQueryHandler(options));
}
