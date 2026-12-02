const DATA_SPACE_ORIGIN = 'https://dataspace-v2.vercel.app';
const PROVIDER = Object.freeze({
  providerId: 'cpslai1',
  owner: 'IFSC-GASPAR',
  federation: Object.freeze({ id: 'RTD2MihRufujfMhECEOX', name: 'IFSC' }),
});
const RESOURCE = Object.freeze({
  resourceId: 'operational-data',
  name: 'Operational Data',
  description: 'Validated current operational snapshot exposed by the CPS-LAI-01 read-only API.',
  logicalEndpoint: 'data',
  accessMode: 'read-only',
  contentType: 'application/json',
});
const fail = (code, message) => Object.assign(new Error(message), { code });
const clean = (value) => typeof value === 'string' ? value.trim() : '';

export function buildCpsLai1OperationalDataPublication(catalogRecord) {
  if (clean(catalogRecord?.equipmentSlug || catalogRecord?.slug) !== PROVIDER.providerId) throw fail('PROVIDER_IDENTITY_MISMATCH', 'The catalog record is not CPS-LAI-01.');
  const providerParticipantId = clean(catalogRecord?.participantId || catalogRecord?.owner);
  const providerAssetId = clean(catalogRecord?.assetId);
  const federationId = clean(catalogRecord?.federation?.id || catalogRecord?.federationId);
  if (!providerParticipantId || !providerAssetId) throw fail('PROVIDER_REGISTRATION_INCOMPLETE', 'The existing provider participantId and assetId are required.');
  if (federationId !== PROVIDER.federation.id) throw fail('FEDERATION_IDENTITY_MISMATCH', 'The provider is not registered in the expected IFSC federation.');
  return Object.freeze({
    schemaVersion: 'acsm-individual-resource-publication/1.0',
    providerId: PROVIDER.providerId,
    providerParticipantId,
    providerAssetId,
    owner: PROVIDER.owner,
    federation: PROVIDER.federation,
    resourceId: RESOURCE.resourceId,
    resourceName: RESOURCE.name,
    description: RESOURCE.description,
    logicalEndpoint: RESOURCE.logicalEndpoint,
    accessMode: RESOURCE.accessMode,
    contentType: RESOURCE.contentType,
  });
}

export function inspectIndividualResourcePublicationContract(contract) {
  if (!contract || contract.confirmed !== true) return Object.freeze({ supported: false, reason: 'REMOTE_CONTRACT_UNCONFIRMED' });
  let endpoint;
  try { endpoint = new URL(contract.endpoint); } catch { return Object.freeze({ supported: false, reason: 'REMOTE_ENDPOINT_INVALID' }); }
  const requiredRequestFields = ['providerId', 'providerParticipantId', 'providerAssetId', 'federation', 'resourceId', 'logicalEndpoint', 'accessMode'];
  const requiredResponseFields = ['resourcePublicationId', 'status'];
  if (endpoint.origin !== DATA_SPACE_ORIGIN || endpoint.pathname === '/api/m2m/register' || contract.method !== 'POST' || !clean(contract.version) ||
      !requiredRequestFields.every((field) => contract.requestFields?.includes(field)) ||
      !requiredResponseFields.every((field) => contract.responseFields?.includes(field))) {
    return Object.freeze({ supported: false, reason: 'REMOTE_CONTRACT_INCOMPATIBLE' });
  }
  return Object.freeze({ supported: true, endpoint: endpoint.toString(), method: 'POST', version: clean(contract.version) });
}

export function createIndividualResourcePublicationAdapter({ contract = null, env = process.env, fetchImpl = fetch } = {}) {
  const compatibility = inspectIndividualResourcePublicationContract(contract);
  return Object.freeze({
    compatibility,
    prepare: buildCpsLai1OperationalDataPublication,
    async publish({ catalogRecord, confirmed = false } = {}) {
      if (!compatibility.supported) throw fail('REMOTE_RESOURCE_PUBLICATION_CONTRACT_UNCONFIRMED', 'Individual resource publication requires Data Space API support.');
      if (confirmed !== true) throw fail('PUBLICATION_CONFIRMATION_REQUIRED', 'Explicit resource publication confirmation is required.');
      const key = clean(env.M2M_API_KEY);
      if (!key) throw fail('M2M_NOT_CONFIGURED', 'M2M publication is not configured.');
      const payload = buildCpsLai1OperationalDataPublication(catalogRecord);
      const response = await fetchImpl(compatibility.endpoint, { method: compatibility.method, cache: 'no-store', headers: { 'X-M2M-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
      const body = await response.json().catch(() => null);
      const result = body?.data && typeof body.data === 'object' ? body.data : body;
      if (!response.ok || clean(result?.status).toLowerCase() !== 'published' || !clean(result?.resourcePublicationId)) {
        throw fail('REMOTE_RESOURCE_PUBLICATION_NOT_CONFIRMED', 'The Data Space did not confirm individual resource publication.');
      }
      return Object.freeze({ publicationStatus: 'PUBLISHED', resourcePublicationId: clean(result.resourcePublicationId), providerAssetId: payload.providerAssetId, resourceId: payload.resourceId });
    },
  });
}
