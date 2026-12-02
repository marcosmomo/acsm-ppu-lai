import { MAX_LIMIT, QUERY_API_VERSION, RESOURCES } from './query-api.js';

const parameter = (name, description, schema = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema });
const commonParameters = [
  parameter('id', 'Exact resource identifier.'),
  parameter('from', 'Inclusive lower temporal bound in ISO-8601.', { type: 'string', format: 'date-time' }),
  parameter('to', 'Inclusive upper temporal bound in ISO-8601.', { type: 'string', format: 'date-time' }),
  parameter('limit', `Page size, at most ${MAX_LIMIT}.`, { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: 50 }),
  parameter('cursor', 'Opaque cursor returned by the previous page.'),
  parameter('order', 'Temporal order.', { type: 'string', enum: ['asc', 'desc'], default: 'desc' }),
];

export function createOpenApi(cpsId) {
  const paths = {};
  for (const [path, resource] of Object.entries(RESOURCES)) {
    paths[path] = { get: {
      operationId: `list-${resource.type}`,
      summary: `Read ${resource.type} resources for ${cpsId}`,
      security: [{ bearerAuth: [] }],
      parameters: [...commonParameters, ...resource.filters.map((field) => parameter(field, `Exact ${field} filter.`))],
      responses: {
        200: { description: 'Paginated read-only response.', content: { 'application/json': { schema: { $ref: '#/components/schemas/QueryResponse' } } } },
        400: { $ref: '#/components/responses/BadRequest' },
        401: { $ref: '#/components/responses/Unauthorized' },
        404: { $ref: '#/components/responses/NotFound' },
        500: { $ref: '#/components/responses/InternalError' },
      },
    } };
  }
  return {
    openapi: '3.1.0',
    info: { title: `${cpsId} MongoDB Query API`, version: QUERY_API_VERSION, description: 'Local, read-only query contract. It does not expose MongoDB query operators or write operations.' },
    servers: [{ url: '/', description: 'Locally configured service binding' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      schemas: {
        QueryResponse: { type: 'object', required: ['apiVersion', 'cps', 'resource', 'data', 'page', 'generatedAt', 'provenance'], properties: {
          apiVersion: { type: 'string', const: QUERY_API_VERSION }, cps: { type: 'object', properties: { id: { type: 'string', const: cpsId } } },
          resource: { type: 'object' }, data: { type: 'array', items: { type: 'object' } }, page: { type: 'object' },
          generatedAt: { type: 'string', format: 'date-time' }, provenance: { type: 'object' },
        } },
        Error: { type: 'object', properties: { apiVersion: { type: 'string' }, error: { type: 'object', required: ['code', 'message', 'requestId'], properties: { code: { type: 'string' }, message: { type: 'string' }, requestId: { type: 'string', format: 'uuid' } } } } },
      },
      responses: Object.fromEntries([['BadRequest', 400], ['Unauthorized', 401], ['NotFound', 404], ['InternalError', 500]].map(([name, status]) => [name, { description: `HTTP ${status}`, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }])),
    },
  };
}
