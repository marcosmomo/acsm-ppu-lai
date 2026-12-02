import http from 'node:http';

export const createAnalyticsReadHandler = ({ service, apiToken }) => (request, response) => {
  if (request.method !== 'GET' || request.url?.split('?')[0] !== '/api/v1/system-analytics') {
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: false, error: 'not_found' })); return;
  }
  if (apiToken && request.headers?.authorization !== `Bearer ${apiToken}`) {
    response.writeHead(401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: false, error: 'unauthorized' })); return;
  }
  const result = service.snapshot();
  response.writeHead(result ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(result ? { ok: true, ...result } : { ok: false, error: 'analytics_not_available' }));
};

export const startAnalyticsReadServer = ({ service, host = '127.0.0.1', port = 3091, apiToken }) => {
  const server = http.createServer(createAnalyticsReadHandler({ service, apiToken }));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
};
