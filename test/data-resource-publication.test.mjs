import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createResourcePublicationService, prepareResourcePublication, publicationResources, validateSidecarEndpoint } from '../lib/acsm/dataResourcePublication.mjs';

const secret = 's'.repeat(32);
const env = { M2M_API_KEY: 'test-only-key', SIDECAR_ADMIN_SECRET: secret, SIDECAR_PUBLIC_ENDPOINT: 'https://sidecar.example.test', DATASPACE_ALLOWED_SIDECAR_HOSTS: 'sidecar.example.test' };
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const selection = { providerId: 'cpslai2', resourceIds: ['operational', 'hcm-knowledge'], organization: 'IFSC-GASPAR', federationName: 'IFSC', sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT, federationAction: 'joinByName', governance: { accessTokenTtlMinutes: 30, purposeBinding: true } };
const sidecarEquipment = (resources = ['operational', 'hcm-knowledge']) => ({ equipment: [{ id: 'cpslai2', dataOwnerId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', dataOwnerName: 'IFSC-GASPAR', resources: resources.map((id) => ({ id })) }] });

test('manual selection supports multiple resources and uses documented CPS paths', () => {
  const resources = publicationResources('cpslai1');
  assert.deepEqual(resources.map((item) => [item.id, item.path]), [
    ['operational', '/api/v1/operational'],
    ['cognitive', '/api/v1/cognitive'],
    ['ppu-events', '/api/v1/ppu/events'],
    ['hcm-episodes', '/api/v1/hcm/episodes'],
    ['hcm-knowledge', '/api/v1/hcm/knowledge'],
  ]);
  assert.equal(publicationResources('acsm-ppu-lai').length, 9);
  assert.ok(publicationResources('acsm-ppu-lai').every((item) => item.path.startsWith('/api/data-space/acsm/')));
});

test('registration payload contains selected resources[] and no unselected resource', () => {
  const plan = prepareResourcePublication({ ...selection, sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT });
  assert.deepEqual(plan.registrationPayload.resources.map((item) => item.id), ['operational', 'hcm-knowledge']);
  assert.equal(plan.registrationPayload.assetType, 'Joining Station');
  assert.equal(plan.registrationPayload.eclassIrdi, '');
  assert.deepEqual(plan.registrationPayload.capabilities, ['operational', 'hcm-knowledge']);
  assert.deepEqual(plan.registrationPayload.federation, { joinByName: 'IFSC' });
  assert.deepEqual(plan.registrationPayload.governance, { accessTokenTtlMinutes: 30, requiresManualApproval: false, purposeBinding: true });
  assert.equal(plan.registrationPayload.sidecarEndpoint, env.SIDECAR_PUBLIC_ENDPOINT);
  assert.doesNotMatch(JSON.stringify(plan), /test-only-key|ssssssssssssssssssssssssssssssss/);
});

test('original provider equipmentSlug and base URL are preserved', () => {
  for (const [providerId, port] of [['cpslai1', 3101], ['cpslai2', 3102], ['cpslai3', 3103], ['acsm-ppu-lai', 3110]]) {
    const resourceId = publicationResources(providerId)[0].id;
    const plan = prepareResourcePublication({ providerId, resourceIds: [resourceId], federationName: 'IFSC', sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT });
    assert.equal(plan.registrationPayload.equipmentSlug, providerId);
    assert.equal(plan.registrationPayload.baseUrl, `http://127.0.0.1:${port}`);
  }
});

test('selection is local and the UI has no automatic M2M POST', () => {
  const panel = fs.readFileSync(path.resolve('components/DataResourcePublicationPanel.js'), 'utf8');
  assert.match(panel, /selectedResourceIds/);
  assert.match(panel, /toggleResource/);
  assert.match(panel, /setSelectedResourceIds\(\[\]\)/);
  assert.match(panel, /Confirm Publication/);
  assert.match(panel, /pinnedProviderId/);
  assert.match(panel, /disabled=\{Boolean\(pinnedProviderId\)\}/);
  assert.match(panel, /if \(pinnedProviderId\) return/);
  assert.match(panel, /confirmed: true/);
  assert.match(panel, /confirmationBlockReason/);
  assert.match(panel, /additiveUpdateAllowed/);
  assert.match(panel, /Existing registration update review/);
  assert.match(panel, /including the governance conditions shown in this review/);
  assert.match(panel, /useState\('IFSC'\)/);
  assert.match(panel, /useState\('IFSC-GASPAR'\)/);
  assert.match(panel, /<label>Owner \/ Organization<input value=\{organization\}/);
  assert.match(panel, /<label>Federation<input value=\{federationName\}/);
  assert.match(panel, /Sidecar HTTPS Endpoint<input type="url" value=\{sidecarEndpoint\}/);
  assert.match(panel, /Asset Type<input readOnly/);
  assert.match(panel, /ECLASS IRDI<input readOnly/);
  assert.match(panel, /Capabilities<input readOnly value=\{selectedResourceIds\.join/);
  assert.match(panel, /Create new federation/);
  assert.match(panel, /Join existing federation by name/);
  assert.match(panel, /setFederationName\(event\.target\.value\); setStatus\(EMPTY_STATUS\); setMessage\(''\); invalidateReview\(\)/);
  assert.match(panel, /setOrganization\(event\.target\.value\); setStatus\(EMPTY_STATUS\); setSecretConfigured\(null\); setOrganizationAuthorized\(null\); setMessage\(''\); invalidateReview\(\)/);
  assert.match(panel, /setSidecarEndpoint\(event\.target\.value\); setStatus\(EMPTY_STATUS\); setMessage\(''\); invalidateReview\(\)/);
  assert.doesNotMatch(panel, /X-M2M-Key|X-Sidecar-Secret|api\/m2m\/register/);
});

test('editable federation name is trimmed and produces create or join payloads', () => {
  const createPlan = prepareResourcePublication({ ...selection, federationName: '  NOVA-IFSC  ', federationAction: 'create', sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT });
  assert.deepEqual(createPlan.registrationPayload.federation, { create: { name: 'NOVA-IFSC', type: 'Open' } });
  const joinPlan = prepareResourcePublication({ ...selection, federationName: '  IFSC-EXISTENTE ', federationAction: 'joinByName', sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT });
  assert.deepEqual(joinPlan.registrationPayload.federation, { joinByName: 'IFSC-EXISTENTE' });
  assert.throws(() => prepareResourcePublication({ ...selection, federationName: '   ' }), (error) => error.code === 'RESOURCE_PUBLICATION_SELECTION_INVALID');
});

test('editable organization is independent, trimmed and required in the payload', () => {
  const plan = prepareResourcePublication({ ...selection, organization: '  OUTRA-ORGANIZACAO  ', federationName: 'FEDERACAO-INDEPENDENTE', sidecarEndpoint: env.SIDECAR_PUBLIC_ENDPOINT });
  assert.equal(plan.registrationPayload.organization, 'OUTRA-ORGANIZACAO');
  assert.deepEqual(plan.registrationPayload.federation, { joinByName: 'FEDERACAO-INDEPENDENTE' });
  assert.equal(plan.registrationPayload.equipmentSlug, 'cpslai2');
  assert.equal(plan.registrationPayload.baseUrl, 'http://127.0.0.1:3102');
  assert.deepEqual(plan.registrationPayload.resources.map((resource) => resource.id), ['operational', 'hcm-knowledge']);
  assert.throws(() => prepareResourcePublication({ ...selection, organization: '   ' }), (error) => error.code === 'RESOURCE_PUBLICATION_SELECTION_INVALID');
});

test('unverified ECLASS is never fabricated and remains an explicit empty optional field', () => {
  const plan = prepareResourcePublication({ ...selection, providerId: 'cpslai1', resourceIds: ['operational'] });
  assert.equal(plan.registrationPayload.assetType, 'Distribution/Conveyor Station');
  assert.equal(plan.registrationPayload.eclassIrdi, '');
  assert.doesNotMatch(JSON.stringify(plan.registrationPayload), /FIELD_CONFIRMATION_REQUIRED|0173-1#01-\.\.\./);
  assert.deepEqual(plan.registrationPayload.capabilities, ['operational']);
});

test('editable Sidecar endpoint is included in review and restricted by backend host policy', () => {
  const currentTunnel = 'https://asset-tires-fantastic-record.trycloudflare.com';
  assert.equal(validateSidecarEndpoint(`${currentTunnel}/`, ['approved.example']), currentTunnel);
  assert.equal(validateSidecarEndpoint('https://approved.example', ['approved.example']), 'https://approved.example');
  for (const invalid of ['http://approved.example', 'https://user:pass@approved.example', 'https://localhost', 'https://127.0.0.1', 'https://192.168.1.20', 'not-a-url']) {
    assert.throws(() => validateSidecarEndpoint(invalid, ['approved.example']), (error) => error.code === 'SIDECAR_ENDPOINT_INVALID');
  }
  assert.throws(() => validateSidecarEndpoint('https://arbitrary.example', ['approved.example']), (error) => error.code === 'SIDECAR_ENDPOINT_HOST_NOT_ALLOWED');
  const plan = prepareResourcePublication({ ...selection, sidecarEndpoint: currentTunnel });
  assert.equal(plan.registrationPayload.sidecarEndpoint, currentTunnel);
});

test('ACSM Services opens the official Data Publication flow and omits the legacy provider flow', () => {
  const modal = fs.readFileSync(path.resolve('components/ApiCatalogModal.js'), 'utf8');
  assert.match(modal, /useState\('data-publication'\)/);
  assert.match(modal, /Data Publication — Official resources\[\] flow/);
  assert.match(modal, /Register ACSM as Consumer/);
  assert.doesNotMatch(modal, /Provider Registration|Deprecated legacy flow|provider-registration/);
  assert.match(modal, /<DataResourcePublicationPanel \/>/);
  assert.match(modal, /<ConsumerRegistrationPanel \/>/);
  assert.doesNotMatch(modal, /DataSpacePublicationPanel/);
  assert.match(modal, /setDataSpaceView\('data-publication'\); setSelectedService\('data-space'\)/);
});

test('an existing provider accepts an additive idempotent update and preserves identity', async () => {
  const calls = [];
  let discoveryCount = 0;
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => {
    calls.push({ url: String(url), method: options.method });
    if (String(url).startsWith(env.SIDECAR_PUBLIC_ENDPOINT)) return response(sidecarEquipment());
    if (options.method === 'POST') return response({ assetId: 'asset-existing', participantId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', federation: { id: 'federation-existing' }, sidecarRegistered: true });
    discoveryCount += 1;
    return response({ results: [{ equipmentSlug: 'cpslai2', organization: 'IFSC-GASPAR', participantId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', assetId: 'asset-existing', federation: { id: 'federation-existing' }, resources: discoveryCount === 1 ? [{ id: 'operational' }] : [{ id: 'operational' }, { id: 'hcm-knowledge' }] }] });
  } });
  const result = await service.publish(selection);
  assert.equal(result.httpStatus, 200);
  assert.equal(result.body.status.assetId, 'asset-existing');
  assert.deepEqual(result.body.status.publishedResourceIds, ['operational', 'hcm-knowledge']);
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'GET', 'POST', 'GET', 'GET']);
  assert.equal(result.body.status.sidecarRegistration.status, 'confirmed');
});

test('an existing provider blocks any resources[] selection that would remove a published resource', async () => {
  const calls = [];
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => {
    calls.push(options.method);
    if (String(url).startsWith(env.SIDECAR_PUBLIC_ENDPOINT)) return response(sidecarEquipment());
    return response({ results: [{ equipmentSlug: 'cpslai2', organization: 'IFSC-GASPAR', assetId: 'asset-existing', resources: [{ id: 'operational' }, { id: 'hcm-knowledge' }] }] });
  } });
  const result = await service.publish({ ...selection, resourceIds: ['hcm-knowledge'] });
  assert.equal(result.httpStatus, 409);
  assert.equal(result.body.error.code, 'EXISTING_REGISTRATION_UPDATE_BLOCKED');
  assert.deepEqual(result.body.status.resourcesToRemove, ['operational']);
  assert.deepEqual(calls, ['GET', 'GET']);
});

test('equivalent existing provider prevents duplicate publication', async () => {
  const calls = [];
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => {
    calls.push(options.method);
    if (String(url).startsWith(env.SIDECAR_PUBLIC_ENDPOINT)) return response(sidecarEquipment());
    return response({ results: [{ equipmentSlug: 'cpslai2', organization: 'IFSC-GASPAR', assetId: 'asset-existing', resources: [{ id: 'hcm-knowledge' }, { id: 'operational' }] }] });
  } });
  const result = await service.publish(selection);
  assert.equal(result.body.duplicatePrevented, true);
  assert.deepEqual(calls, ['GET', 'GET']);
});

test('catalog status verifies partial Sidecar synchronization instead of trusting historical status', async () => {
  const service = createResourcePublicationService({ env, fetchImpl: async (url) => String(url).startsWith(env.SIDECAR_PUBLIC_ENDPOINT) ? response(sidecarEquipment(['operational'])) : response({ results: [{
    equipmentSlug: 'cpslai2', owner: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', assetId: 'asset-existing',
    federation: { id: 'federation-existing', name: 'IFSC' }, resources: [{ id: 'operational' }, { id: 'hcm-knowledge' }],
    sidecarRegistered: false, contractOfferId: 'offer-existing',
  }] }) });
  const result = await service.status(selection);
  assert.equal(result.status.participantId, 'urn:dataspace:participant:ifsc-gaspar:cpslai2');
  assert.equal(result.status.participantIdentityMatches, true);
  assert.equal(result.status.registeredInCatalog, true);
  assert.equal(result.status.assetId, 'asset-existing');
  assert.equal(result.status.federationId, 'federation-existing');
  assert.deepEqual(result.status.publishedResourceIds, ['operational', 'hcm-knowledge']);
  assert.equal(result.status.sidecarRegistered, false);
  assert.equal(result.status.sidecarRegistration.status, 'partially-synchronized');
  assert.equal(result.status.sidecarRegistration.synchronizedResourceCount, 1);
  assert.equal(result.status.sidecarRegistration.totalPublishedResources, 2);
  assert.equal(result.status.contractOfferId, 'offer-existing');
});

test('organization authentication is server-side and blocks publication when absent', async () => {
  const noSecret = createResourcePublicationService({ env: { ...env, SIDECAR_ADMIN_SECRET: '' }, fetchImpl: async () => response({ results: [] }) });
  await assert.rejects(() => noSecret.publish(selection), (error) => error.code === 'ORGANIZATION_SECRET_NOT_CONFIGURED' && error.status === 503);

  const calls = [];
  let discoveryCount = 0;
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).startsWith(env.SIDECAR_PUBLIC_ENDPOINT)) return response({ equipment: [{ id: 'cpslai2', assetId: 'asset-new', dataOwnerId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', dataOwnerName: 'IFSC-GASPAR', resources: [{ id: 'operational' }, { id: 'hcm-knowledge' }] }] });
    if (options.method === 'POST') return response({ assetId: 'asset-new', participantId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', federation: { id: 'federation-new' }, sidecarRegistered: true, contractOfferId: 'offer-new' });
    discoveryCount += 1;
    return response({ results: discoveryCount === 1 ? [] : [{ equipmentSlug: 'cpslai2', organization: 'IFSC-GASPAR', participantId: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', assetId: 'asset-new', federation: { id: 'federation-new' }, resources: [{ id: 'operational' }, { id: 'hcm-knowledge' }], sidecarRegistered: true }] });
  } });
  const result = await service.publish(selection);
  const post = calls.find((call) => call.options.method === 'POST');
  assert.equal(post.options.headers['X-Sidecar-Secret'], secret);
  assert.equal(post.options.headers['X-M2M-Key'], env.M2M_API_KEY);
  assert.deepEqual(Object.keys(post.options.headers).sort(), ['Content-Type', 'X-M2M-Key', 'X-Sidecar-Secret'].sort());
  assert.equal(result.body.status.assetId, 'asset-new');
  assert.equal(result.body.status.sidecarRegistered, true);
  assert.equal(result.body.status.contractOfferId, 'offer-new');
  assert.equal(result.body.status.participantId, 'urn:dataspace:participant:ifsc-gaspar:cpslai2');
  assert.equal(result.body.status.federationId, 'federation-new');
  assert.equal(result.body.fullyVerified, true);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(secret));
});

test('M2M authentication distinguishes missing key, rejected key and rejected organization secret', async () => {
  assert.throws(() => createResourcePublicationService({ env: { ...env, M2M_API_KEY: '' } }), (error) => error.code === 'M2M_KEY_NOT_CONFIGURED' && error.status === 503);
  const rejectedKey = createResourcePublicationService({ env, fetchImpl: async () => response({ error: 'Missing or invalid X-M2M-Key header.' }, 401) });
  await assert.rejects(() => rejectedKey.publish(selection), (error) => error.code === 'M2M_KEY_REJECTED' && error.status === 401);
  const rejectedSecret = createResourcePublicationService({ env, fetchImpl: async () => response({ error: 'Organization secret rejected.' }, 403) });
  await assert.rejects(() => rejectedSecret.publish(selection), (error) => error.code === 'ORGANIZATION_SECRET_REJECTED' && error.status === 403);
});

test('configured IFSC-GASPAR secret is not reused for another organization', async () => {
  const calls = [];
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => {
    calls.push(options.method);
    return response({ results: [] });
  } });
  const status = await service.status({ ...selection, organization: 'OUTRA-ORGANIZACAO' });
  assert.equal(status.authentication.organizationSecretConfigured, true);
  assert.equal(status.authentication.selectedOrganizationAuthorized, false);
  await assert.rejects(() => service.publish({ ...selection, organization: 'OUTRA-ORGANIZACAO' }), (error) => error.code === 'ORGANIZATION_SECRET_MISMATCH' && error.status === 403);
  assert.deepEqual(calls, ['GET']);
});

test('backend rejects an unauthorized Sidecar endpoint before discovery or registration', async () => {
  const calls = [];
  const service = createResourcePublicationService({ env, fetchImpl: async (url, options) => { calls.push(options.method); return response({ results: [] }); } });
  assert.equal(service.configuration().sidecarEndpoint, env.SIDECAR_PUBLIC_ENDPOINT);
  await assert.rejects(() => service.publish({ ...selection, sidecarEndpoint: 'https://arbitrary.example' }), (error) => error.code === 'SIDECAR_ENDPOINT_HOST_NOT_ALLOWED' && error.status === 400);
  assert.deepEqual(calls, []);
});
