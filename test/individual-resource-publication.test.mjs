import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCpsLai1OperationalDataPublication, createIndividualResourcePublicationAdapter, inspectIndividualResourcePublicationContract } from '../lib/acsm/individualResourcePublication.mjs';

const catalogRecord = {
  equipmentSlug: 'cpslai1',
  participantId: 'urn:dataspace:participant:ifsc-gaspar:cpslai1',
  assetId: 'existing-catalog-asset-id',
  federation: { id: 'RTD2MihRufujfMhECEOX', name: 'IFSC' },
};

test('operational-data payload reuses the exact existing provider, asset and federation identities', () => {
  const payload = buildCpsLai1OperationalDataPublication(catalogRecord);
  assert.equal(payload.providerId, 'cpslai1');
  assert.equal(payload.providerParticipantId, catalogRecord.participantId);
  assert.equal(payload.providerAssetId, catalogRecord.assetId);
  assert.equal(payload.federation.id, 'RTD2MihRufujfMhECEOX');
  assert.equal(payload.resourceId, 'operational-data');
  assert.equal(payload.logicalEndpoint, 'data');
  assert.equal(payload.accessMode, 'read-only');
  assert.doesNotMatch(JSON.stringify(payload), /cognitive|lifecycle|hcm|policy|contract|authorization/i);
});

test('payload preparation fails closed for missing identity, another provider or federation', () => {
  assert.throws(() => buildCpsLai1OperationalDataPublication({ ...catalogRecord, assetId: '' }), { code: 'PROVIDER_REGISTRATION_INCOMPLETE' });
  assert.throws(() => buildCpsLai1OperationalDataPublication({ ...catalogRecord, equipmentSlug: 'cpslai2' }), { code: 'PROVIDER_IDENTITY_MISMATCH' });
  assert.throws(() => buildCpsLai1OperationalDataPublication({ ...catalogRecord, federation: { id: 'IFSC2' } }), { code: 'FEDERATION_IDENTITY_MISMATCH' });
});

test('adapter rejects absent, invented, or equipment-registration contracts without network access', async () => {
  let calls = 0;
  const adapter = createIndividualResourcePublicationAdapter({ fetchImpl: async () => { calls += 1; throw new Error('must not run'); } });
  await assert.rejects(adapter.publish({ catalogRecord, confirmed: true }), { code: 'REMOTE_RESOURCE_PUBLICATION_CONTRACT_UNCONFIRMED' });
  assert.equal(calls, 0);
  assert.equal(inspectIndividualResourcePublicationContract({ confirmed: true, endpoint: 'https://dataspace-v2.vercel.app/api/m2m/register', method: 'POST', version: '1', requestFields: [], responseFields: [] }).supported, false);
});

test('a future adapter requires a confirmed schema and only marks publication after a remote published receipt', async () => {
  const contract = { confirmed: true, endpoint: 'https://dataspace-v2.vercel.app/__confirmed-contract-test-only__', method: 'POST', version: 'future-confirmed-version', requestFields: ['providerId', 'providerParticipantId', 'providerAssetId', 'federation', 'resourceId', 'logicalEndpoint', 'accessMode'], responseFields: ['resourcePublicationId', 'status'] };
  let request;
  const adapter = createIndividualResourcePublicationAdapter({ contract, env: { M2M_API_KEY: 'server-only-key' }, fetchImpl: async (url, options) => { request = { url, options }; return Response.json({ status: 'published', resourcePublicationId: 'remote-resource-id' }); } });
  await assert.rejects(adapter.publish({ catalogRecord }), { code: 'PUBLICATION_CONFIRMATION_REQUIRED' });
  const result = await adapter.publish({ catalogRecord, confirmed: true });
  assert.equal(result.publicationStatus, 'PUBLISHED');
  assert.equal(result.resourceId, 'operational-data');
  assert.equal(request.options.headers['X-M2M-Key'], 'server-only-key');
  assert.doesNotMatch(request.url, /m2m\/register/);
});
