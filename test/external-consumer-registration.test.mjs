import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  INDEPENDENT_ORGANIZATION_BLOCKER,
  createExternalConsumerRegistrationService,
  prepareExternalConsumerRegistration,
  resolveExternalConsumerIdentity,
} from '../lib/acsm/externalConsumerRegistration.mjs';

const input = {
  mode: 'same-organization', name: 'MES-LAI-01', equipmentSlug: 'mes-lai-01', consumerType: 'MES', organization: 'IFSC-GASPAR',
  federationName: 'IFSC', baseUrl: 'https://mes.external.example/api', sidecarEndpoint: 'https://sidecar.external.example',
};
const secret = 'same-organization-secret-at-least-32-chars';
const env = { M2M_API_KEY: 'server-only-key', SIDECAR_ADMIN_SECRET: secret, SIDECAR_ORGANIZATION: 'IFSC-GASPAR', ACSM_DATASPACE_FEDERATION: 'IFSC', DATASPACE_ALLOWED_SIDECAR_HOSTS: 'sidecar.external.example' };
const record = { participantId: 'urn:dataspace:participant:ifsc-gaspar:mes-lai-01', assetId: 'asset-mes', equipmentSlug: 'mes-lai-01', organization: 'IFSC-GASPAR', federation: { id: 'fed-ifsc', name: 'IFSC' }, resources: [{ id: 'production-orders' }], sidecarRegistered: true };
const discoveredMes = {
  assetId: 'eHZASTS4lzA8wCURa5E1', equipmentSlug: 'mes-lai-01', owner: 'urn:dataspace:participant:ifsc-gaspar:mes-lai-01',
  federation: { id: 'rAWNVpN1emuyWIL71B95', name: 'IFSC' }, resources: [{ id: 'production-orders', path: '/api/v1/production-orders' }], status: 'available',
};
const json = (body, status = 200) => Response.json(body, { status });

test('contract review creates an MES provider-consumer with production-orders', () => {
  const payload = prepareExternalConsumerRegistration(input, { allowedHosts: ['sidecar.external.example'] });
  assert.equal(payload.name, input.name);
  assert.equal(payload.equipmentSlug, input.equipmentSlug);
  assert.equal(payload.organization, input.organization);
  assert.equal(payload.assetType, 'MES');
  assert.deepEqual(payload.federation, { joinByName: 'IFSC' });
  assert.deepEqual(payload.resources, [{ id: 'production-orders', name: 'Production Orders', path: '/api/v1/production-orders' }]);
  assert.deepEqual(payload.capabilities, ['ProductionOrderProvider', 'FederatedDataConsumer']);
});

test('consumer name, slug and type are editable while organization and federation stay authorized', () => {
  const second = prepareExternalConsumerRegistration({ ...input, name: 'ERP-LAI-01', equipmentSlug: 'erp-lai-01', consumerType: 'ERP' }, { allowedHosts: ['sidecar.external.example'] });
  assert.equal(second.name, 'ERP-LAI-01');
  assert.equal(second.equipmentSlug, 'erp-lai-01');
  assert.equal(second.organization, 'IFSC-GASPAR');
  assert.deepEqual(second.federation, { joinByName: 'IFSC' });
});

test('different or independent organizations and the ACSM slug are blocked', () => {
  const options = { allowedHosts: ['sidecar.external.example'] };
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, organization: 'OTHER-ORG' }, options), { code: 'ORGANIZATION_NOT_AUTHORIZED' });
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, federationName: 'OTHER-FED' }, options), { code: 'FEDERATION_NOT_AUTHORIZED' });
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, mode: 'independent-organization' }, options), { code: INDEPENDENT_ORGANIZATION_BLOCKER.code });
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, equipmentSlug: 'acsm-ppu-lai' }, options), { code: 'CONSUMER_IDENTITY_RESERVED' });
});

test('current register contract still requires baseUrl and sidecarEndpoint', () => {
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, baseUrl: '' }, { allowedHosts: ['sidecar.external.example'] }), { code: 'EXTERNAL_CONSUMER_BASE_URL_INVALID' });
  assert.throws(() => prepareExternalConsumerRegistration({ ...input, sidecarEndpoint: '' }, { allowedHosts: ['sidecar.external.example'] }), { code: 'SIDECAR_ENDPOINT_INVALID' });
});

test('identity reconciliation requires exact slug, organization and federation', () => {
  const records = [record];
  assert.equal(resolveExternalConsumerIdentity(records, input).participantId, record.participantId);
  assert.equal(resolveExternalConsumerIdentity(records, { ...input, organization: 'ATTACKER' }), null);
  assert.equal(resolveExternalConsumerIdentity(records, { ...input, equipmentSlug: 'other' }), null);
});

test('real MES discovery shape reconciles owner as participant identity and preserves unknown Sidecar state', () => {
  const identity = resolveExternalConsumerIdentity([discoveredMes], input);
  assert.equal(identity.participantId, discoveredMes.owner);
  assert.equal(identity.assetId, discoveredMes.assetId);
  assert.equal(identity.federationId, discoveredMes.federation.id);
  assert.deepEqual(identity.resources, ['production-orders']);
  assert.equal(identity.sidecarRegistered, null);
});

test('MES reconciliation rejects absent, divergent and incomplete identities', () => {
  assert.equal(resolveExternalConsumerIdentity([], input), null);
  assert.equal(resolveExternalConsumerIdentity([{ ...discoveredMes, owner: 'urn:dataspace:participant:other-org:mes-lai-01' }], input), null);
  assert.equal(resolveExternalConsumerIdentity([{ ...discoveredMes, federation: { ...discoveredMes.federation, name: 'OTHER' } }], input), null);
  assert.equal(resolveExternalConsumerIdentity([{ ...discoveredMes, resources: [{ id: 'data' }] }], input), null);
});

test('status reconciliation is read-only and reuses the discovered MES', async () => {
  const methods = [];
  const service = createExternalConsumerRegistrationService({ env, fetchImpl: async (_url, options) => { methods.push(options.method); return json({ results: [discoveredMes] }); } });
  const result = await service.status({ equipmentSlug: 'mes-lai-01', consumerType: 'MES' });
  assert.equal(result.status.participantId, discoveredMes.owner);
  assert.deepEqual(result.status.resources, ['production-orders']);
  assert.deepEqual(methods, ['GET']);
});

test('same-organization registration publishes production-orders, uses server credentials and reconciles identity', async () => {
  const calls = []; let discoveries = 0;
  const service = createExternalConsumerRegistrationService({ env, fetchImpl: async (url, options) => {
    calls.push({ url: String(url), options });
    if (options.method === 'POST') return json({ participantId: record.participantId, assetId: record.assetId, federationId: 'fed-ifsc', sidecarRegistered: true });
    return json({ results: ++discoveries === 1 ? [] : [record] });
  } });
  const result = await service.register(input);
  const post = calls.find(({ options }) => options.method === 'POST');
  const body = JSON.parse(post.options.body);
  assert.deepEqual(body.resources, [{ id: 'production-orders', name: 'Production Orders', path: '/api/v1/production-orders' }]);
  assert.equal(body.organization, 'IFSC-GASPAR');
  assert.deepEqual(body.federation, { joinByName: 'IFSC' });
  assert.equal(body.governance.purposeBinding, false);
  assert.equal(post.options.headers['X-M2M-Key'], env.M2M_API_KEY);
  assert.equal(post.options.headers['X-Sidecar-Secret'], secret);
  assert.equal(result.status.participantId, record.participantId);
  assert.equal(result.status.sidecarRegistered, true);
  assert.equal(result.status.accessAuthorized, false);
});

test('existing exact identity prevents duplicate POST', async () => {
  const methods = [];
  const service = createExternalConsumerRegistrationService({ env, fetchImpl: async (_url, options) => { methods.push(options.method); return json({ results: [record] }); } });
  const result = await service.register(input);
  assert.equal(result.duplicatePrevented, true);
  assert.deepEqual(methods, ['GET']);
});

test('organization credential binding is required before registration', async () => {
  const service = createExternalConsumerRegistrationService({ env: { ...env, SIDECAR_ORGANIZATION: 'OTHER-ORG' }, fetchImpl: async () => json({ results: [] }) });
  assert.equal(service.configuration().registrationEnabled, false);
  await assert.rejects(() => service.register({ ...input, organization: 'OTHER-ORG' }), { code: 'ORGANIZATION_SECRET_MISMATCH' });
});

test('missing server credentials keep registration disabled', () => {
  const withoutKey = createExternalConsumerRegistrationService({ env: { ...env, M2M_API_KEY: '' }, fetchImpl: async () => json({ results: [] }) }).configuration();
  const withoutSecret = createExternalConsumerRegistrationService({ env: { ...env, SIDECAR_ADMIN_SECRET: '' }, fetchImpl: async () => json({ results: [] }) }).configuration();
  assert.equal(withoutKey.registrationEnabled, false);
  assert.equal(withoutKey.authentication.m2mKeyConfigured, false);
  assert.equal(withoutSecret.registrationEnabled, false);
  assert.equal(withoutSecret.authentication.organizationSecretConfigured, false);
});

test('negotiation identity is resolved from discovery and never supplied by the browser', async () => {
  const service = createExternalConsumerRegistrationService({ env, fetchImpl: async () => json({ results: [record] }) });
  const identity = await service.negotiationIdentity(input);
  assert.equal(identity.participantId, record.participantId);
  assert.equal(identity.accessAuthorized, false);
});

test('UI exposes all fields, explicit confirmation, blocked action and no browser secrets', () => {
  const modal = fs.readFileSync(path.resolve('components/ApiCatalogModal.js'), 'utf8');
  const panel = fs.readFileSync(path.resolve('components/ExternalConsumerRegistrationPanel.js'), 'utf8');
  for (const label of ['Register External Consumer', 'Consumer Name', 'Consumer ID / equipmentSlug', 'Consumer Type', 'Owner / Organization', 'Federation Registration', 'Consumer Base URL', 'Consumer Sidecar Endpoint']) assert.match(`${modal}\n${panel}`, new RegExp(label.replace('/', '\\/')));
  assert.match(panel, /Same Organization — Experimental MES\/ERP/);
  assert.match(panel, /Independent Organization — Not Supported/);
  assert.match(panel, /I confirm this same-organization experimental consumer registration/);
  assert.match(panel, /confirmed: true/);
  assert.match(panel, /registrationEnabled/);
  assert.match(panel, /\/api\/data-space\/registration\/session/);
  assert.match(panel, /if \(!adminAuthorized\) return/);
  assert.match(panel, /configurationChecked && configuration\?\.registrationEnabled === false/);
  assert.match(panel, /configuration\?\.registrationEnabled !== true/);
  assert.match(panel, /external-consumer-registration\?reconcile=true/);
  assert.match(panel, /Identity Reconciled/);
  assert.match(panel, /status\.resources\?\.join/);
  assert.doesNotMatch(panel, /M2M_API_KEY|SIDECAR_ADMIN_SECRET|X-M2M-Key|X-Sidecar-Secret|consumerParticipantId/);
});

test('Discovery negotiation accepts only server-resolved ACSM or MES identities and never a participant id from UI', () => {
  const access = fs.readFileSync(path.resolve('lib/acsm/dataSpaceFederatedAccess.mjs'), 'utf8');
  const catalog = fs.readFileSync(path.resolve('components/CpsServicesCatalog.js'), 'utf8');
  assert.match(access, /const consumer = await consumerIdentity/);
  assert.match(access, /CONSUMER_IDENTITIES/);
  assert.match(catalog, /<option value="acsm-ppu-lai">ACSM-PPU-LAI<\/option>/);
  assert.match(catalog, /<option value="mes-lai-01">MES-LAI-01<\/option>/);
  assert.doesNotMatch(catalog, /consumerParticipantId/);
});
