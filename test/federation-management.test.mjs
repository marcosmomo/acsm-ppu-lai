import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildCreateFederationRequest, buildJoinFederationRequest, createFederationManagementService, displayFederationValue, federationManagementError, membershipFields } from '../lib/acsm/federationManagement.mjs';
import { GET } from '../app/api/data-space/federation-management/route.js';

const env = { M2M_API_KEY: 'server-key', SIDECAR_ADMIN_SECRET: 'server-secret' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const originMembership = { participantId: 'participant-2', assetId: 'asset-2', equipmentSlug: 'cpslai2', federationId: 'fed-origin', federationName: 'IFSC', membershipId: 'member-origin', status: 'active', resources: ['operational'], version: 3 };

test('official list uses organization and q filters and server-only headers', async () => {
  const calls = []; const service = createFederationManagementService({ env, fetchImpl: async (url, options) => { calls.push({ url, options }); return json({ federations: [{ id: 'fed-2', name: 'Research', type: 'Open' }] }); } });
  const result = await service.listFederations({ q: 'Research' });
  assert.equal(result.federations[0].id, 'fed-2'); assert.match(calls[0].url, /organization=IFSC-GASPAR/); assert.match(calls[0].url, /q=Research/); assert.equal(calls[0].options.headers['X-M2M-Key'], 'server-key'); assert.equal(calls[0].options.headers['X-Sidecar-Secret'], 'server-secret');
});

test('valid creation sends the exact official contract', async () => {
  let call; const service = createFederationManagementService({ env, fetchImpl: async (url, options) => { call = { url, options }; return json({ id: 'fed-new' }, 201); } });
  const result = await service.createFederation({ name: 'Federation New', type: 'Open' });
  assert.deepEqual(result.payload, { organization: 'IFSC-GASPAR', name: 'Federation New', type: 'Open' }); assert.equal(call.options.method, 'POST'); assert.deepEqual(JSON.parse(call.options.body), result.payload);
});

test('duplicate federation 409 is returned without retry', async () => {
  let calls = 0; const service = createFederationManagementService({ env, fetchImpl: async () => { calls += 1; return json({ error: { code: 'FEDERATION_EXISTS', message: 'Already exists' } }, 409); } });
  await assert.rejects(service.createFederation({ name: 'Duplicate', type: 'Open' }), (error) => error.status === 409 && error.code === 'FEDERATION_EXISTS'); assert.equal(calls, 1);
});

test('join adds a second federation and preserves participant and asset identity in the origin record', async () => {
  const calls = []; const service = createFederationManagementService({ env, fetchImpl: async (url, options) => { calls.push({ url, options }); return url.includes('/memberships?') ? json({ memberships: [originMembership] }) : json({ membershipId: 'member-second' }, 201); } });
  const result = await service.joinFederation({ federationId: 'fed-second', originFederationId: 'fed-origin', equipmentSlug: 'cpslai2', resources: ['operational', 'hcm-episodes'] });
  assert.deepEqual(result.payload.resources, ['operational', 'hcm-episodes']); assert.equal(originMembership.participantId, 'participant-2'); assert.equal(originMembership.assetId, 'asset-2'); assert.equal(calls.filter((call) => call.options.method === 'POST').length, 1); assert.match(calls[1].url, /federations\/fed-second\/members$/);
});

test('selective resources are validated against the official participant catalog', () => {
  assert.deepEqual(buildJoinFederationRequest({ federationId: 'fed-second', originFederationId: 'fed-origin', equipmentSlug: 'cpslai2', resources: ['operational'] }, [originMembership]).resources, ['operational']);
  assert.throws(() => buildJoinFederationRequest({ federationId: 'fed-second', equipmentSlug: 'cpslai2', resources: ['invented'] }, [originMembership]), /official catalog/);
});

test('duplicate membership and destination equal to origin are blocked before a POST', () => {
  assert.throws(() => buildJoinFederationRequest({ federationId: 'fed-origin', equipmentSlug: 'cpslai2', resources: ['operational'] }, [originMembership]), (error) => error.status === 409);
});

test('pending-approval and real membership fields are preserved without invention', () => {
  const raw = { ...originMembership, status: 'pending-approval', approval: { requestedAt: '2026-11-09' } }; const view = membershipFields(raw);
  assert.equal(view.status, 'pending-approval'); assert.deepEqual(view.approval, raw.approval); assert.equal(view.membershipId, 'member-origin'); assert.equal(displayFederationValue(null), 'Not confirmed');
});

test('administrative federation route requires an authenticated session', async () => {
  const response = await GET(new Request('http://localhost/api/data-space/federation-management')); assert.equal(response.status, 401); assert.equal((await response.json()).error.code, 'ADMIN_SESSION_REQUIRED');
});

test('missing and invalid secrets fail closed', async () => {
  await assert.rejects(createFederationManagementService({ env: {}, fetchImpl: async () => json({}) }).listFederations(), (error) => error.code === 'M2M_KEY_NOT_CONFIGURED');
  await assert.rejects(createFederationManagementService({ env: { M2M_API_KEY: 'key' }, fetchImpl: async () => json({}) }).listFederations(), (error) => error.code === 'ORGANIZATION_SECRET_NOT_CONFIGURED');
  assert.equal(federationManagementError(Object.assign(new Error('Forbidden'), { status: 403, code: 'FORBIDDEN' })).status, 403);
});

test('review does not POST and execution requires explicit confirmation', () => {
  assert.deepEqual(buildCreateFederationRequest('Reviewed', 'Open'), { organization: 'IFSC-GASPAR', name: 'Reviewed', type: 'Open' });
  const panel = fs.readFileSync('components/FederationManagementPanel.js', 'utf8'); const route = fs.readFileSync('app/api/data-space/federation-management/route.js', 'utf8');
  assert.match(panel, /Review Create JSON/); assert.match(panel, /Review Join JSON/); assert.match(panel, /No request has been sent/); assert.match(route, /input\?\.confirmed !== true/); assert.match(route, /requireSameOrigin/); assert.match(route, /PATCH \/api\/m2m\/memberships/); assert.doesNotMatch(panel, /X-M2M-Key|X-Sidecar-Secret|SIDECAR_ADMIN_SECRET|M2M_API_KEY/);
});
