import test from 'node:test';
import assert from 'node:assert/strict';
import BackendMqttClient from '../lib/acsm/backendMqttClient.mjs';

test('backend MQTT client forwards only locally subscribed SSE topics and never exposes MQTT credentials', async () => {
  const events = new Map();
  class FakeEventSource {
    constructor(url, options) { this.url = url; this.options = options; this.handlers = new Map(); FakeEventSource.instance = this; }
    addEventListener(name, callback) { this.handlers.set(name, callback); }
    close() { this.closed = true; }
    emit(name, data) { this.handlers.get(name)?.({ data: JSON.stringify(data) }); }
  }
  const previousEventSource = globalThis.EventSource;
  const previousFetch = globalThis.fetch;
  globalThis.EventSource = FakeEventSource;
  globalThis.fetch = async (url, options) => { events.set('fetch', { url, options }); return Response.json({ error: 'mqtt_publish_disabled' }, { status: 403 }); };
  try {
    const client = new BackendMqttClient();
    client.on('connect', () => events.set('connect', true));
    client.on('message', (topic, payload) => events.set('message', { topic, payload }));
    client.connect();
    assert.equal(FakeEventSource.instance.url, '/api/acsm/mqtt/stream');
    assert.equal(FakeEventSource.instance.options.withCredentials, true);
    client.subscribe(['cpslai1/#']);
    FakeEventSource.instance.emit('mqtt', { type: 'connect' });
    FakeEventSource.instance.emit('mqtt', { type: 'message', topic: 'cpslai1/data', payload: '{"ok":true}' });
    FakeEventSource.instance.emit('mqtt', { type: 'message', topic: 'cpslai2/data', payload: '{"not":"subscribed"}' });
    assert.equal(events.get('connect'), true);
    assert.deepEqual(events.get('message'), { topic: 'cpslai1/data', payload: '{"ok":true}' });
    await new Promise((resolve) => client.publish('cpslai1/cmd', '{}', { qos: 1 }, (error) => { assert.match(error.message, /mqtt_publish_disabled/); resolve(); }));
    assert.equal(events.get('fetch').options.credentials, 'same-origin');
    assert.equal(JSON.stringify(events.get('fetch')).includes('password'), false);
    client.end(true);
    assert.equal(FakeEventSource.instance.closed, true);
  } finally {
    globalThis.EventSource = previousEventSource;
    globalThis.fetch = previousFetch;
  }
});
