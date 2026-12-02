import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executionContext, metric, sanitize } from '../lib/evidence.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(here, '..', 'fixtures', 'production-order.json');
const mesToken = 'mock-mes-read-token-with-minimum-32-chars';
const sidecarToken = 'mock-sidecar-token-never-persist-this-value';

test('MOCK: MES discovers, contracts and consumes three selectively published CPS resources', async ({ request }, testInfo) => {
  test.skip(process.env.D443A_MODE === 'CONTROLLED_LIVE', 'The live flow requires authorized environment parameters.');
  const context = executionContext(); const metrics = []; const evidence = { context, order: JSON.parse(await readFile(fixturePath, 'utf8')), identities: new Set(), contracts: [], ppu: [] };
  const call = async (operation, component, url, options = {}, fields = {}) => {
    const startedAtMs = Date.now(); const response = await request.fetch(url, options);
    metrics.push(metric({ operation, component, startedAtMs, response, context, fields }));
    return response;
  };

  const writeAttempt = await call('mes-order-write-denied', 'MES-LAI-01', '/api/v1/production-orders', { method: 'POST', data: evidence.order });
  expect(writeAttempt.status()).toBe(405);
  const mes = await call('mes-orders-read', 'MES-LAI-01', '/api/v1/production-orders', { headers: { Authorization: `Bearer ${mesToken}` } });
  expect(mes.status()).toBe(200); evidence.identities.add((await mes.json()).identity);

  for (const need of evidence.order.capabilityNeeds) {
    const discovered = await call('discovery', 'Data Space Control Plane', `/api/m2m/discover?functionality=${need.functionality}&federationId=fed-d443a`);
    const asset = (await discovered.json()).assets[0]; expect(asset.cpsId).toBe(need.cpsId);
    const offer = await call('offer', 'Data Space Control Plane', `/api/m2m/offer?assetId=${asset.assetId}`, {}, { federationId: asset.federationId, assetId: asset.assetId });
    expect((await offer.json()).offer.resources).toContain(need.resourceId);
    const negotiation = await call('negotiate', 'Data Space Control Plane', '/api/m2m/negotiate', { method: 'POST', data: { assetId: asset.assetId, consumerIdentity: 'mes-lai-01', resources: [need.resourceId], purpose: evidence.order.id } }, { federationId: asset.federationId, assetId: asset.assetId });
    const contract = await negotiation.json(); expect(contract.deliveredToSidecar).toBe(true);
    evidence.contracts.push({ cpsId: need.cpsId, contractRef: contract.contractRef, federationId: contract.federationId, consumerIdentity: 'mes-lai-01', resources: contract.resources, deliveredToSidecar: contract.deliveredToSidecar });
    const agreement = await call('agreement', 'Data Space Control Plane', `/api/m2m/agreement?assetId=${asset.assetId}&consumerIdentity=mes-lai-01`, {}, { contractRef: contract.contractRef, assetId: asset.assetId });
    expect((await agreement.json()).agreement.consumer).toBe('mes-lai-01');
    const consumed = await call('consume-direct', 'Sidecar Data Plane', `/api/proxy/${need.cpsId}/${need.resourceId}`, { headers: { Authorization: `Bearer ${sidecarToken}` } }, { federationId: asset.federationId, assetId: asset.assetId, resourceId: need.resourceId, contractRef: contract.contractRef });
    expect((await consumed.json()).plane).toBe('data');
    const viaAcsm = await call('consume-via-acsm', 'ACSM API', `/api/data-space/federated/consume/${need.resourceId}?cpsId=${need.cpsId}`, { headers: { Authorization: `Bearer ${sidecarToken}` } }, { federationId: asset.federationId, assetId: asset.assetId, resourceId: need.resourceId, contractRef: contract.contractRef });
    expect((await viaAcsm.json()).data.via).toBe('acsm-backend');
  }

  for (const cpsId of ['cpslai1', 'cpslai2', 'cpslai3']) {
    const blocked = await call('play-before-approval', 'ACSM PPU', `/mock/ppu/${cpsId}/play`, { method: 'POST' }); expect(blocked.status()).toBe(409);
    for (const action of ['plug', 'approve', 'play', 'stop', 'maintenance', 'return', 'unplug']) {
      const response = await call(action, action === 'approve' ? 'ACSM Human Governance' : 'ACSM PPU', `/mock/ppu/${cpsId}/${action}`, { method: 'POST' });
      expect(response.ok()).toBe(true); evidence.ppu.push(await response.json());
    }
  }
  expect(new Set(evidence.contracts.map((item) => item.consumerIdentity))).toEqual(new Set(['mes-lai-01']));
  await testInfo.attach('evidence.sanitized.json', { body: Buffer.from(JSON.stringify(sanitize({ ...evidence, identities: [...evidence.identities] }), null, 2)), contentType: 'application/json' });
  await testInfo.attach('metrics.sanitized.json', { body: Buffer.from(JSON.stringify(metrics, null, 2)), contentType: 'application/json' });
});

test('MOCK: sovereignty boundaries fail closed', async ({ request }) => {
  test.skip(process.env.D443A_MODE === 'CONTROLLED_LIVE', 'Mock-only negative controls.');
  expect((await request.get('/api/proxy/cpslai1/operational')).status()).toBe(401);
  expect((await request.get('/api/proxy/cpslai1/operational', { headers: { Authorization: 'Bearer invalid' } })).status()).toBe(401);
  expect((await request.get('/api/proxy/cpslai1/operational', { headers: { Authorization: 'Bearer mock-expired-token-never-persist-this-value' } })).status()).toBe(401);
  expect((await request.get('/api/proxy/cpslai1/cognitive', { headers: { Authorization: `Bearer ${sidecarToken}` } })).status()).toBe(403);
  expect((await request.get('/api/proxy/cpslai1/operational?federationId=fed-other', { headers: { Authorization: `Bearer ${sidecarToken}` } })).status()).toBe(403);
  const publicDiscovery = await request.get('/api/m2m/discover?functionality=assembly&federationId=fed-d443a');
  expect(publicDiscovery.status()).toBe(200);
  expect((await request.get('/api/proxy/cpslai1/operational')).status()).toBe(401);
});
