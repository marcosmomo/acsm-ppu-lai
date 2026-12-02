import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildAddResourcesRequest, createMultifederationPublicationService, publicationMembership } from '../lib/acsm/dataResourcePublication.mjs';

const env = { M2M_API_KEY: 'server-key', SIDECAR_ADMIN_SECRET: 'server-secret' };
const origin = { participantId: 'participant-2', assetId: 'asset-2', equipmentSlug: 'cpslai2', federationId: 'fed-origin', federationName: 'IFSC', membershipId: 'member-origin', status: 'active', resources: ['operational'], version: 7, isOrigin: true };
const additional = { ...origin, federationId: 'fed-additional', federationName: 'Research', membershipId: 'member-additional', resources: ['operational', 'hcm-episodes'], version: 1, isOrigin: false };
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a CPS can expose origin and additional federation memberships without merging identities', () => {
  const records = [origin, additional].map(publicationMembership);
  assert.equal(records.length, 2); assert.equal(records[0].isOrigin, true); assert.equal(records[1].isOrigin, false);
  assert.equal(records[0].participantId, records[1].participantId); assert.equal(records[0].assetId, records[1].assetId);
});

test('an active additional federation can be selected for incremental publication', () => {
  const plan = buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }, [origin, additional]);
  assert.equal(plan.membership.status, 'active'); assert.equal(plan.membership.isOrigin, false);
});

test('pending-approval membership blocks publication', () => {
  assert.throws(() => buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }, [origin, { ...additional, status: 'pending-approval' }]), (error) => error.code === 'MEMBERSHIP_PENDING_APPROVAL');
});

test('origin federation stays on register flow and cannot be patched', () => {
  assert.throws(() => buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-origin', addResources: ['cognitive'] }, [origin, additional]), (error) => error.code === 'ORIGIN_FEDERATION_UPDATE_BLOCKED');
});

test('incremental payload contains addResources only and preserves published resources', () => {
  const { payload } = buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }, [origin, additional]);
  assert.deepEqual(payload.addResources, ['cognitive']); assert.equal(Object.hasOwn(payload, 'removeResources'), false); assert.deepEqual(additional.resources, ['operational', 'hcm-episodes']);
});

test('expectedVersion is copied from the selected official membership', () => {
  const { payload } = buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }, [origin, { ...additional, version: 19 }]);
  assert.equal(payload.expectedVersion, 19);
  assert.throws(() => buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }, [origin, { ...additional, version: null }]), (error) => error.code === 'MEMBERSHIP_VERSION_UNAVAILABLE');
});

test('HTTP 409 version conflict is returned without automatic retry', async () => {
  let patchCalls = 0; const service = createMultifederationPublicationService({ env, fetchImpl: async (url, options) => { if (options.method === 'PATCH') { patchCalls += 1; return response({ error: { message: 'stale version' } }, 409); } return response({ memberships: [origin, additional] }); } });
  await assert.rejects(service.addResources({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] }), (error) => error.code === 'MEMBERSHIP_VERSION_CONFLICT' && error.status === 409); assert.equal(patchCalls, 1);
});

test('unknown resources and absent memberships are rejected before PATCH', () => {
  assert.throws(() => buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['invented'] }, [origin, additional]), (error) => error.code === 'ADD_RESOURCES_INVALID');
  assert.throws(() => buildAddResourcesRequest({ providerId: 'cpslai2', federationId: 'fed-missing', addResources: ['cognitive'] }, [origin, additional]), (error) => error.code === 'MEMBERSHIP_REQUIRED');
});

test('successful PATCH is reconciled through memberships and retains origin', async () => {
  let reads = 0; const calls = []; const service = createMultifederationPublicationService({ env, fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); if (options.method === 'PATCH') return response({ membershipId: 'member-additional', version: 2 }); reads += 1; return response({ memberships: reads === 1 ? [origin, additional] : [origin, { ...additional, version: 2, resources: [...additional.resources, 'cognitive'] }] }); } });
  const result = await service.addResources({ providerId: 'cpslai2', federationId: 'fed-additional', addResources: ['cognitive'] });
  assert.equal(result.membership, undefined); assert.equal(result.body.membership.version, 2); assert.deepEqual(result.body.membership.resources, ['operational', 'hcm-episodes', 'cognitive']); assert.equal(result.body.previousMembership.version, 1);
  assert.equal(calls.filter((call) => call.options.method === 'PATCH').length, 1); assert.match(calls[1].url, /federations\/fed-additional\/members$/); assert.equal(calls[1].options.headers['X-Sidecar-Secret'], 'server-secret');
});

test('review and opening the panel cannot write before explicit confirmation', () => {
  const panel = fs.readFileSync('components/DataResourcePublicationPanel.js', 'utf8'); const route = fs.readFileSync('app/api/data-space/resource-publication/route.js', 'utf8');
  assert.match(panel, /Review Add Resources JSON/); assert.match(panel, /No PATCH has been sent/); assert.match(panel, /confirmed: true/); assert.match(panel, /Use Join Federation in Federation Management first/);
  assert.match(route, /input\?\.confirmed !== true/); assert.match(route, /requireSameOrigin\(request\)/); assert.doesNotMatch(panel, /X-M2M-Key|X-Sidecar-Secret|SIDECAR_ADMIN_SECRET|M2M_API_KEY/);
});
