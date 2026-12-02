export const MES_IDENTITY = Object.freeze({
  id: 'mes-lai-01',
  name: 'MES-LAI-01',
  role: 'federated-provider-consumer',
});

export const PRODUCTION_ORDERS = Object.freeze([
  Object.freeze({ id: 'PO-2026-001', product: 'LAI-DEMO-A', quantity: 120, completedQuantity: 72, status: 'in-progress', dueDate: '2026-11-10T18:00:00.000Z', workCenter: 'LAI-CELL-01' }),
  Object.freeze({ id: 'PO-2026-002', product: 'LAI-DEMO-B', quantity: 80, completedQuantity: 80, status: 'completed', dueDate: '2026-11-07T18:00:00.000Z', workCenter: 'LAI-CELL-02' }),
  Object.freeze({ id: 'PO-2026-003', product: 'LAI-DEMO-C', quantity: 50, completedQuantity: 0, status: 'planned', dueDate: '2026-11-14T18:00:00.000Z', workCenter: 'LAI-CELL-03' }),
]);

const json = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
};

function authorized(header, token) {
  if (!token || token.length < 32 || typeof header !== 'string' || !/^Bearer\s+\S+$/i.test(header)) return false;
  const supplied = Buffer.from(header.replace(/^Bearer\s+/i, '').trim());
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function createMesHandler({ token = process.env.MES_LAI_01_API_TOKEN || '' } = {}) {
  return (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method !== 'GET') return json(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'MES-LAI-01 exposes read-only APIs.' } }, { Allow: 'GET' });
    if (url.pathname === '/api/status') return json(response, 200, {
      service: MES_IDENTITY,
      status: 'available',
      port: 3104,
      deterministic: true,
      readOnly: true,
      resources: [{ id: 'production-orders', path: '/api/v1/production-orders' }],
    });
    if (url.pathname === '/api/v1/production-orders') {
      if (token.length < 32) return json(response, 503, { error: { code: 'UPSTREAM_AUTH_NOT_CONFIGURED', message: 'MES upstream authentication is not configured.' } });
      if (!authorized(request.headers?.authorization, token)) return json(response, 401, { error: { code: 'UNAUTHORIZED', message: 'A valid Bearer credential is required.' } }, { 'WWW-Authenticate': 'Bearer realm="mes-lai-01"' });
      return json(response, 200, {
      provider: MES_IDENTITY,
      resource: 'production-orders',
      generatedAt: '2026-11-07T12:00:00.000Z',
      count: PRODUCTION_ORDERS.length,
      items: PRODUCTION_ORDERS,
      provenance: { source: 'deterministic-synthetic-dataset', readOnly: true },
      });
    }
    return json(response, 404, { error: { code: 'NOT_FOUND', message: 'Resource not found.' } });
  };
}
import { timingSafeEqual } from 'node:crypto';
