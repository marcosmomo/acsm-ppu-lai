import test from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/acsm/mqtt/stream/route.js';
import { POST } from '../app/api/acsm/mqtt/publish/route.js';

test('MQTT gateway requires a same-origin browser request and stays disabled without server configuration', async () => {
  const previous = process.env.ACSM_LAI_MQTT_BRIDGE_ENABLED;
  process.env.ACSM_LAI_MQTT_BRIDGE_ENABLED = 'false';
  try {
    const crossOrigin = await GET(new Request('http://127.0.0.1:3000/api/acsm/mqtt/stream', {
      headers: { host: '127.0.0.1:3000', origin: 'http://attacker.invalid', 'sec-fetch-site': 'cross-site' },
    }));
    assert.equal(crossOrigin.status, 403);
    assert.equal((await crossOrigin.json()).error, 'same_origin_required');

    const lanOrigin = await GET(new Request('http://192.168.1.20:3000/api/acsm/mqtt/stream', {
      headers: { host: '192.168.1.20:3000', origin: 'http://192.168.1.20:3000', 'sec-fetch-site': 'same-origin' },
    }));
    assert.equal(lanOrigin.status, 403);
    assert.equal((await lanOrigin.json()).error, 'same_origin_required');

    const disabled = await GET(new Request('http://127.0.0.1:3000/api/acsm/mqtt/stream', {
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' },
    }));
    assert.equal(disabled.status, 503);
    assert.equal((await disabled.json()).error, 'mqtt_bridge_disabled');
  } finally {
    if (previous === undefined) delete process.env.ACSM_LAI_MQTT_BRIDGE_ENABLED;
    else process.env.ACSM_LAI_MQTT_BRIDGE_ENABLED = previous;
  }
});

test('MQTT publish route rejects cross-origin calls and never enables physical writes', async () => {
  const crossOrigin = await POST(new Request('http://127.0.0.1:3000/api/acsm/mqtt/publish', {
    method: 'POST', headers: { host: '127.0.0.1:3000', origin: 'http://attacker.invalid', 'sec-fetch-site': 'cross-site' },
  }));
  assert.equal(crossOrigin.status, 403);
  assert.equal((await crossOrigin.json()).error, 'same_origin_required');

  const lanOrigin = await POST(new Request('http://192.168.1.20:3000/api/acsm/mqtt/publish', {
    method: 'POST', headers: { host: '192.168.1.20:3000', origin: 'http://192.168.1.20:3000', 'sec-fetch-site': 'same-origin' },
  }));
  assert.equal(lanOrigin.status, 403);
  assert.equal((await lanOrigin.json()).error, 'same_origin_required');

  const sameOrigin = await POST(new Request('http://127.0.0.1:3000/api/acsm/mqtt/publish', {
    method: 'POST', headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' },
  }));
  assert.equal(sameOrigin.status, 403);
  assert.equal((await sameOrigin.json()).error, 'mqtt_publish_disabled');
});
