import test from 'node:test';
import assert from 'node:assert/strict';
import BackendMqttClient from '../lib/acsm/backendMqttClient.mjs';

class FakeEventSource {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.listeners = new Map();
    this.closed = false;
    FakeEventSource.instances.push(this);
  }

  addEventListener(name, listener) {
    this.listeners.set(name, listener);
  }

  dispatch(type, packet) {
    this.listeners.get(type)?.({ data: JSON.stringify(packet) });
  }

  close() {
    this.closed = true;
  }
}

const tick = () => new Promise((resolve) => queueMicrotask(resolve));

test('delivers retained bootstrap messages that arrive before the bridge connect event', async () => {
  const originalEventSource = globalThis.EventSource;
  FakeEventSource.instances = [];
  globalThis.EventSource = FakeEventSource;
  try {
    const client = new BackendMqttClient();
    const received = [];
    client.on('message', (topic, payload, packet) => received.push({ topic, payload, packet }));
    client.on('connect', () => client.subscribe([
      'acsm/cpslai1/learning',
      'cpslai1/#',
    ]));
    client.connect();

    const source = FakeEventSource.instances[0];
    source.dispatch('mqtt', {
      type: 'message', topic: 'acsm/cpslai1/learning', payload: '{"modelVersion":"v1-real"}', qos: 1, retain: true,
    });
    source.dispatch('mqtt', { type: 'connect' });
    await tick();

    assert.equal(received.length, 1);
    assert.equal(received[0].topic, 'acsm/cpslai1/learning');
    assert.equal(received[0].packet.retain, true);

    source.dispatch('mqtt', {
      type: 'message', topic: 'cpslai1/oee', payload: '{"oee":{"current":0.2}}', qos: 1, retain: false,
    });
    source.dispatch('mqtt', {
      type: 'message', topic: 'acsm/cpslai1/learning', payload: '{"modelVersion":"v1-new"}', qos: 1, retain: true,
    });
    assert.equal(received.length, 3);

    client.end(true);
    assert.equal(source.closed, true);
  } finally {
    globalThis.EventSource = originalEventSource;
  }
});

test('keeps unmatched bootstrap messages bounded for later dynamic subscriptions', async () => {
  const originalEventSource = globalThis.EventSource;
  FakeEventSource.instances = [];
  globalThis.EventSource = FakeEventSource;
  try {
    const client = new BackendMqttClient();
    const received = [];
    client.on('message', (topic) => received.push(topic));
    client.connect();
    const source = FakeEventSource.instances[0];
    source.dispatch('mqtt', {
      type: 'message', topic: 'cpslai1/data', payload: '{}', qos: 1, retain: true,
    });
    source.dispatch('mqtt', { type: 'connect' });
    client.subscribe('acsm/cpslai1/learning');
    await tick();
    assert.deepEqual(received, []);

    client.subscribe('cpslai1/#');
    await tick();
    assert.deepEqual(received, ['cpslai1/data']);
    client.end(true);
  } finally {
    globalThis.EventSource = originalEventSource;
  }
});
