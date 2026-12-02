import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createConsumerRegistrationService, prepareConsumerRegistration } from '../lib/acsm/consumerRegistration.mjs';

const secret = 'consumer-sidecar-secret-at-least-32-chars';
const env = { M2M_API_KEY: 'server-m2m-key', SIDECAR_ADMIN_SECRET: secret, SIDECAR_ORGANIZATION: 'IFSC-GASPAR', SIDECAR_PUBLIC_ENDPOINT: 'https://current.trycloudflare.com', DATASPACE_ALLOWED_SIDECAR_HOSTS: '*.trycloudflare.com' };
const record = { name: 'ACSM-PPU-LAI', equipmentSlug: 'acsm-ppu-lai', organization: 'IFSC-GASPAR', assetId: 'asset-acsm', participantId: 'participant-acsm', federation: { id: 'fed-ifsc', name: 'IFSC' }, sidecarRegistered: true, resources: [] };
const json = (body, status = 200) => Response.json(body, { status });

test('consumer payload preserves acsm-ppu-lai, joins IFSC and omits resources', () => {
  const payload = prepareConsumerRegistration({ sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT, allowedHosts: ['*.trycloudflare.com'] });
  assert.equal(payload.name, 'ACSM-PPU-LAI'); assert.equal(payload.equipmentSlug, 'acsm-ppu-lai'); assert.equal(payload.organization, 'IFSC-GASPAR');
  assert.deepEqual(payload.federation, { joinByName: 'IFSC' }); assert.equal(Object.hasOwn(payload, 'resources'), false);
  assert.equal(payload.baseUrl, 'http://127.0.0.1:3110');
});

test('existing consumer identity is discovered and prevents duplicate POST', async () => {
  const calls = [];
  const service = createConsumerRegistrationService({ env, fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); return json({ results: [record] }); } });
  const result = await service.register();
  assert.equal(result.duplicatePrevented, true); assert.equal(result.status.participantId, record.participantId); assert.equal(result.status.assetId, record.assetId);
  assert.equal(calls.some(({ options }) => options.method === 'POST'), false);
});

test('new consumer POST uses only server credentials and is reconciled by discovery', async () => {
  const calls = []; let discoveries = 0;
  const service = createConsumerRegistrationService({ env, fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); if (String(url).includes('/discover')) return json({ results: ++discoveries === 1 ? [] : [record] }); return json({ participantId: record.participantId, assetId: record.assetId, federationId: 'fed-ifsc', sidecarRegistered: true }); } });
  const result = await service.register(); const post = calls.find(({ options }) => options.method === 'POST'); const body = JSON.parse(post.options.body);
  assert.equal(result.status.participantId, record.participantId); assert.equal(body.equipmentSlug, 'acsm-ppu-lai'); assert.equal(Object.hasOwn(body, 'resources'), false);
  assert.deepEqual(Object.keys(post.options.headers).sort(), ['Content-Type', 'X-M2M-Key', 'X-Sidecar-Secret'].sort());
  assert.equal(post.options.headers['X-M2M-Key'], env.M2M_API_KEY); assert.equal(post.options.headers['X-Sidecar-Secret'], secret);
});

test('registration fails closed if reconciliation publishes system resources', async () => {
  let discoveries = 0;
  const service = createConsumerRegistrationService({ env, fetchImpl: async (url) => String(url).includes('/discover') ? json({ results: ++discoveries === 1 ? [] : [{ ...record, resources: [{ id: 'governance' }] }] }) : json({}) });
  await assert.rejects(() => service.register(), { code: 'CONSUMER_REGISTRATION_NOT_RECONCILED' });
});

test('frontend exposes a separate reviewed consumer operation without secrets', () => {
  const modal = fs.readFileSync(path.resolve('components/ApiCatalogModal.js'), 'utf8'); const panel = fs.readFileSync(path.resolve('components/ConsumerRegistrationPanel.js'), 'utf8');
  assert.match(modal, /Register ACSM as Consumer/); assert.match(panel, /Review Consumer Registration/); assert.match(panel, /Confirm Consumer Registration/); assert.match(panel, /without publishing resources/);
  assert.doesNotMatch(panel, /M2M_API_KEY|SIDECAR_ADMIN_SECRET|X-M2M-Key|X-Sidecar-Secret/);
});
