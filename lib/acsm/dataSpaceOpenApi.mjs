import { ACSM_DATA_SPACE_RESOURCES } from './dataSpaceQuery.mjs';

const parameter = (name, schema, description) => ({ name, in: 'query', required: false, schema, description });
const commonParameters = [
  parameter('id', { type: 'string', maxLength: 160 }, 'Stable resource identifier.'),
  parameter('cpsId', { type: 'string', enum: ['cpslai1', 'cpslai2', 'cpslai3'] }, 'CPS identity.'),
  parameter('from', { type: 'string', format: 'date-time' }, 'Inclusive lower time bound.'),
  parameter('to', { type: 'string', format: 'date-time' }, 'Inclusive upper time bound.'),
  parameter('source', { type: 'string', maxLength: 160 }, 'Evidence or knowledge source.'),
  parameter('type', { type: 'string', maxLength: 160 }, 'Resource-specific type.'),
  parameter('provenance', { type: 'string', maxLength: 160 }, 'Provenance classification.'),
  parameter('limit', { type: 'integer', minimum: 1, maximum: 100, default: 50 }, 'Maximum records returned.'),
  parameter('order', { type: 'string', enum: ['asc', 'desc'], default: 'desc' }, 'Deterministic time/identifier order.'),
  parameter('cursor', { type: 'string' }, 'Opaque continuation cursor.'),
];

export function createAcsmDataSpaceOpenApi({ serverUrl = '/api/data-space/acsm' } = {}) {
  const paths = {};
  for (const [path, resource] of Object.entries(ACSM_DATA_SPACE_RESOURCES)) {
    paths[`/${path}`] = {
      get: {
        operationId: `list_${resource.type.replaceAll('-', '_')}`,
        summary: `Query ${resource.type} records`,
        security: [{ bearerQueryToken: [] }],
        parameters: commonParameters,
        responses: {
          200: { description: 'Projected read-only result page.', content: { 'application/json': { schema: { $ref: '#/components/schemas/QueryResponse' } } } },
          400: { description: 'Invalid filter or cursor.' }, 401: { description: 'Missing or invalid query token.' },
          405: { description: 'Write methods are not allowed.' }, 503: { description: 'Query service unavailable.' },
        },
      },
    };
  }
  paths['/openapi.json'] = { get: { operationId: 'get_acsm_data_space_openapi', summary: 'Get this authenticated OpenAPI document', security: [{ bearerQueryToken: [] }], responses: { 200: { description: 'OpenAPI specification.' }, 401: { description: 'Missing or invalid query token.' } } } };
  return {
    openapi: '3.1.0',
    info: { title: 'ACSM Data Space Read-only Query API', version: '1.0.0', description: 'Projected, authenticated access to ACSM HCM and system analytics. MongoDB is never exposed directly.' },
    servers: [{ url: serverUrl }], paths,
    components: {
      securitySchemes: { bearerQueryToken: { type: 'http', scheme: 'bearer', bearerFormat: 'opaque', description: 'Dedicated ACSM_DATA_SPACE_QUERY_TOKEN; not an administrative or MongoDB credential.' } },
      schemas: { QueryResponse: { type: 'object', required: ['apiVersion', 'resource', 'data', 'page', 'provenance', 'generatedAt'], properties: { apiVersion: { const: '1.0' }, resource: { type: 'object' }, data: { type: 'array', items: { type: 'object', additionalProperties: true } }, page: { type: 'object', properties: { limit: { type: 'integer' }, returned: { type: 'integer' }, order: { enum: ['asc', 'desc'] }, nextCursor: { type: ['string', 'null'] } } }, provenance: { type: 'object' }, generatedAt: { type: 'string', format: 'date-time' } } } },
    },
  };
}
