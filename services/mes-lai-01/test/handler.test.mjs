import test from 'node:test';
import assert from 'node:assert/strict';
import { createMesHandler, PRODUCTION_ORDERS } from '../src/handler.js';

const token = 'mes-test-only-bearer-token-at-least-32-characters';

function invoke(method, url, { authorization, configuredToken = token } = {}) {
  return new Promise((resolve) => {
    const response = { status: 0, headers: {}, writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { resolve({ status: this.status, headers: this.headers, body: JSON.parse(body) }); } };
    createMesHandler({ token: configuredToken })({ method, url, headers: { authorization } }, response);
  });
}

test('status identifies the deterministic read-only provider-consumer on port 3104', async () => {
  const response = await invoke('GET', '/api/status');
  assert.equal(response.status, 200);
  assert.equal(response.body.service.id, 'mes-lai-01');
  assert.equal(response.body.port, 3104);
  assert.deepEqual(response.body.resources, [{ id: 'production-orders', path: '/api/v1/production-orders' }]);
});

test('production orders are stable synthetic data', async () => {
  const first = await invoke('GET', '/api/v1/production-orders', { authorization: `Bearer ${token}` });
  const second = await invoke('GET', '/api/v1/production-orders?ignored=true', { authorization: `Bearer ${token}` });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, second.body);
  assert.deepEqual(first.body.items, PRODUCTION_ORDERS);
});

test('all writes are rejected', async () => {
  const response = await invoke('POST', '/api/v1/production-orders');
  assert.equal(response.status, 405);
  assert.equal(response.headers.Allow, 'GET');
});

test('production-orders fails closed without its dedicated Bearer credential', async () => {
  assert.equal((await invoke('GET', '/api/v1/production-orders')).status, 401);
  assert.equal((await invoke('GET', '/api/v1/production-orders', { authorization: 'Bearer wrong-token' })).status, 401);
  assert.equal((await invoke('GET', '/api/v1/production-orders', { authorization: `Bearer ${token}`, configuredToken: '' })).status, 503);
  assert.equal((await invoke('GET', '/api/v1/production-orders', { authorization: `Bearer ${token}` })).status, 200);
});
