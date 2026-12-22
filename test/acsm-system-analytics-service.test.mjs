import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { AcsmOperationalReadModel } from '../lib/acsm/operationalReadModel.mjs';
import { loadConfig, validateConfig } from '../services/acsm-system-analytics/config.js';
import { ALL_SYSTEM_ANALYTICS_TOPICS, SYSTEM_ANALYTICS_TOPICS } from '../services/acsm-system-analytics/contracts.js';
import { startSystemAnalyticsConsumer } from '../services/acsm-system-analytics/consumer.js';
import { createAnalyticsReadHandler } from '../services/acsm-system-analytics/http.js';
import { SystemAnalyticsService } from '../services/acsm-system-analytics/service.js';

const activeAcsm = { id: 'acsm1', managedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'], allowedCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'] };
class MemoryStore {
  constructor(value = null) { this.value = structuredClone(value); }
  async load() { return structuredClone(this.value); }
  async save(value) { this.value = structuredClone(value); }
  current() { return structuredClone(this.value); }
}
const setup = async ({ state = null, result = null } = {}) => {
  const persistence = new MemoryStore(state);
  const readModel = new AcsmOperationalReadModel({ activeAcsm, persistence, now: () => 1_000 });
  const resultStore = new MemoryStore(result);
  const service = new SystemAnalyticsService({ readModel, resultStore, now: () => new Date('2026-10-26T12:00:00Z') });
  await service.recover();
  return { service, readModel, persistence, resultStore };
};

test('is disabled by default and uses only specific managed PPU confirmation topics', () => {
  assert.equal(loadConfig({}).enabled, false);
  assert.throws(() => validateConfig(loadConfig({})), /disabled/);
  assert.deepEqual(SYSTEM_ANALYTICS_TOPICS.ppuConfirmation, [
    'cpslai1/ppu/events', 'cpslai2/ppu/events', 'cpslai3/ppu/events',
  ]);
  assert.deepEqual(SYSTEM_ANALYTICS_TOPICS.lifecycle, ['acsm/cpslai1/lifecycle']);
  assert.equal(ALL_SYSTEM_ANALYTICS_TOPICS.some((topic) => topic.includes('#') || topic.includes('+')), false);
});

test('calculates after relevant OEE updates, persists provenance and deduplicates delivery', async () => {
  const { service, readModel, resultStore } = await setup();
  await readModel.registerCps({ cpsId: 'cpslai1', timestamp: 10 });
  await service.accept({ topic: 'acsm/cpslai1/lifecycle', payload: { cpsId: 'cpslai1', timestamp: 15, lifecyclePhase: 'play', source: 'ACSM' } });
  await service.accept({ topic: 'cpslai1/status', payload: { cpsId: 'cpslai1', timestamp: 20, lifecyclePhase: 'play', operationalState: 'running' } });
  const message = { topic: 'cpslai1/oee', payload: { cpsId: 'cpslai1', timestamp: 30, oee: 0.8, availability: 0.9, performance: 0.8, quality: 0.95 } };
  const accepted = await service.accept(message);
  const duplicate = await service.accept(message);
  assert.equal(accepted.result.analytics.globalOEE.oee, 0.8);
  assert.equal(accepted.result.provenance.triggerTopic, 'cpslai1/oee');
  assert.equal(accepted.result.eligibility.cpslai1.eligible, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(resultStore.value.latest.analytics.cpsCount, 1);
  assert.equal(readModel.inputs().systemHistory.snapshots.length >= 1, true);
});

test('rejects out-of-order data and protects a confirmed PPU transition', async () => {
  const { service, readModel } = await setup();
  await service.accept({ topic: 'cpslai2/status', payload: { cpsId: 'cpslai2', timestamp: 100, lifecyclePhase: 'play', operationalState: 'running' } });
  await service.accept({ topic: 'cpslai2/ppu/events', payload: {
    cpsId: 'cpslai2', eventId: 'ppu-1', occurredAt: 200, operation: 'MAINTENANCE', result: 'COMPLETED', newState: 'maintenance', transitionId: 't-1', lifecyclePhase: 'play',
  } });
  const delayed = await service.accept({ topic: 'cpslai2/status', payload: { cpsId: 'cpslai2', timestamp: 150, lifecyclePhase: 'play', operationalState: 'running' } });
  assert.equal(delayed.reason, 'stale_status');
  assert.equal(readModel.inputs().registry.cpslai2.operationalState, 'unknown');
  assert.equal(readModel.inputs().registry.cpslai2.ppuOperationalState, 'maintenance');
});

test('restores read model and last result before MQTT connection and subscribes QoS 1', async () => {
  const order = [];
  const fakeReadModel = {
    async recover() { order.push('recover-read-model'); },
    async recoverPpuTransitions(events) { order.push(`recover-ppu:${events.length}`); },
    async registerCps() {}, inputs() { return {}; },
  };
  const fakeService = {
    async recover() { await fakeReadModel.recover(); order.push('recover-result'); },
    accept: async () => ({ accepted: true }), snapshot: () => null,
  };
  class Client extends EventEmitter {
    subscribe(topics, options, callback) { this.subscription = { topics, options }; callback?.(); }
    end(_force, _options, callback) { callback(); }
  }
  const client = new Client();
  const runtime = await startSystemAnalyticsConsumer({
    ...loadConfig({ ACSM_SYSTEM_ANALYTICS_ENABLED: 'true', ACSM_SYSTEM_ANALYTICS_MQTT_URL: 'mqtt://test' }),
  }, { activeAcsm, readModel: fakeReadModel, service: fakeService, listPpuOutboxEvents: () => [{ payload: {} }], mqttConnect: () => { order.push('connect'); return client; } });
  assert.deepEqual(order, ['recover-read-model', 'recover-result', 'recover-ppu:1', 'connect']);
  client.emit('connect');
  assert.deepEqual(client.subscription.topics, ALL_SYSTEM_ANALYTICS_TOPICS);
  assert.equal(client.subscription.options.qos, 1);
  await runtime.close();
});

test('clean recovery does not expose a persisted old result and returns explicit ineligible reasons', async () => {
  const { service, readModel } = await setup({ result: {
    latest: { calculatedAt: '2020-01-01T00:00:00.000Z', analytics: { cpsCount: 3 } },
    processedKeys: ['older-event'],
  } });
  assert.equal(service.snapshot(), null);
  for (const cpsId of ['cpslai1', 'cpslai2', 'cpslai3']) await readModel.registerCps({ cpsId });
  const current = await service.refresh();
  assert.equal(current.freshness, 'current');
  assert.equal(current.analytics.cpsCount, 0);
  assert.equal(current.eligibility.cpslai1.reason, 'no_confirmed_lifecycle_evidence');
});

test('read-only endpoint returns the latest result and rejects writes', () => {
  const service = { snapshot: () => ({ calculatedAt: '2026-10-26T12:00:00Z', analytics: { cpsCount: 2 }, provenance: { triggerKind: 'oee' } }) };
  const handler = createAnalyticsReadHandler({ service });
  const invoke = (method, url) => {
    const response = { status: null, headers: null, body: '', writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; } };
    handler({ method, url }, response); return response;
  };
  const get = invoke('GET', '/api/v1/system-analytics');
  assert.equal(get.status, 200);
  assert.equal(JSON.parse(get.body).analytics.cpsCount, 2);
  assert.equal(get.headers['Cache-Control'], 'no-store');
  assert.equal(invoke('POST', '/api/v1/system-analytics').status, 404);
});

test('read-only endpoint enforces its configured bearer token', () => {
  const handler = createAnalyticsReadHandler({ service: { snapshot: () => ({ analytics: {} }) }, apiToken: 'secret' });
  const response = { status: null, writeHead(status) { this.status = status; }, end() {} };
  handler({ method: 'GET', url: '/api/v1/system-analytics', headers: {} }, response);
  assert.equal(response.status, 401);
});
