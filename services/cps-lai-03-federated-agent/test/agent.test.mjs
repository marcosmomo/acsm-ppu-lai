import assert from 'node:assert/strict';
import test from 'node:test';
import { createFederatedAgent } from '../src/agent.mjs';

const secret = 'super-secret-value';
const resourceUrl = 'https://sidecar.example/api/proxy/cpslai2/cognitive';
const base = {
  provider: { equipmentSlug: 'cpslai2', owner: 'urn:dataspace:participant:ifsc-gaspar:cpslai2', organization: 'IFSC-GASPAR', federation: { id: 'fed-1', name: 'IFSC' }, assetId: 'asset-2', resources: [{ id: 'cognitive', url: resourceUrl }] },
  consumer: { equipmentSlug: 'cpslai3', owner: 'urn:dataspace:participant:ifsc-gaspar:cpslai3', organization: 'IFSC-GASPAR', federation: { id: 'fed-1', name: 'IFSC' } },
  offer: { assetId: 'asset-2', negotiation: 'automatic', resources: ['cognitive'], directives: { requiresManualApproval: false, purposeBinding: false } },
  negotiation: { status: 'finalized', token: secret, expiresAt: '2030-01-01T00:00:00Z', contractRef: 'contract-1', sidecarTokenId: 'token-1', resourceUrls: { cognitive: resourceUrl } },
  agreement: { effectiveStatus: 'active', tokens: [{ sidecarTokenId: 'token-1', deliveredToSidecar: true }] },
  cognitive: { records: [{ id: 1 }] }, readStatus: 200,
};

function fixture(changes = {}) {
  const data = { ...structuredClone(base), ...changes }; const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options }); let body; let status = 200;
    if (url.includes('discover?slug=cpslai2')) body = data.provider;
    else if (url.includes('discover?slug=cpslai3')) body = data.consumer;
    else if (url.includes('/offer?')) body = data.offer;
    else if (url.endsWith('/negotiate')) body = data.negotiation;
    else if (url.includes('/agreement?')) body = data.agreement;
    else if (url === resourceUrl) { body = data.cognitive; status = data.readStatus; }
    else throw new Error(`Unexpected URL: ${url}`);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { data, calls, fetchImpl };
}

async function execute(changes = {}, options = {}) {
  const f = fixture(changes); const logs = [];
  const { captureWriter, capturePreflight, ...runOptions } = options;
  const run = createFederatedAgent({ fetchImpl: f.fetchImpl, now: () => Date.parse('2029-01-01T00:00:00Z'), uuid: () => 'execution-1', logger: (entry) => logs.push(entry),
    ...(captureWriter ? { captureWriter } : {}), ...(capturePreflight ? { capturePreflight } : {}) });
  const evidence = await run({ m2mKey: secret, sidecarSecret: secret, liveEnabled: true, needCognitive: true, ...runOptions });
  return { ...f, logs, run, evidence };
}
const errorCode = (result) => result.evidence.errors[0]?.code;

test('1 discovery válido com captura desativada por padrão', async () => { const r = await execute(); assert.equal(r.evidence.outcome, 'success'); assert.equal(r.evidence.recordCount, 1); assert.equal(r.evidence.captureStatus, 'disabled'); });
test('2 identidade do consumidor incorreta', async () => { const consumer = { ...base.consumer, owner: 'urn:dataspace:participant:ifsc-gaspar:other' }; assert.equal(errorCode(await execute({ consumer })), 'CONSUMER_IDENTITY_MISMATCH'); });
test('3 federação divergente', async () => { const provider = structuredClone(base.provider); provider.federation.name = 'OTHER'; assert.equal(errorCode(await execute({ provider })), 'FEDERATION_MISMATCH'); });
test('4 recurso inexistente', async () => { const r = await execute({ provider: { ...base.provider, resources: [] } }); assert.equal(errorCode(r), 'RESOURCE_NOT_FOUND'); assert.equal(r.calls.some((call) => call.url.includes('/offer?')), false); });
test('5 oferta sem autorização automática', async () => { assert.equal(errorCode(await execute({ offer: { ...base.offer, negotiation: 'manual' } })), 'MANUAL_APPROVAL_REQUIRED'); });
test('6 propósito incompatível', async () => { const offer = { ...base.offer, directives: { purposeBinding: true, allowedPurposes: ['maintenance-only'] } }; assert.equal(errorCode(await execute({ offer })), 'PURPOSE_INCOMPATIBLE'); });
test('7 negociação válida usa identidade reconciliada', async () => { const r = await execute(); const call = r.calls.find((item) => item.url.endsWith('/negotiate')); const body = JSON.parse(call.options.body); assert.equal(body.consumerParticipantId, base.consumer.owner); assert.deepEqual(body.resources, ['cognitive']); });
test('8 token não entregue ao Sidecar', async () => { assert.equal(errorCode(await execute({ negotiation: { ...base.negotiation, sidecarTokenId: null } })), 'TOKEN_NOT_DELIVERED'); });
test('9 token expirado', async () => { assert.equal(errorCode(await execute({ negotiation: { ...base.negotiation, expiresAt: '2020-01-01T00:00:00Z' } })), 'TOKEN_EXPIRED'); });
test('10 leitura HTTP 401/403', async () => { for (const readStatus of [401, 403]) { const r = await execute({ readStatus }); assert.equal(errorCode(r), 'SIDECAR_READ_FAILED'); assert.equal(r.evidence.readHttpStatus, readStatus); } });
test('11 leitura HTTP 200 com dados', async () => { const r = await execute(); assert.equal(r.evidence.readHttpStatus, 200); assert.equal(r.evidence.recordCount, 1); });
test('12 resposta HTTP 200 vazia', async () => { assert.equal(errorCode(await execute({ cognitive: { records: [] } })), 'COGNITIVE_CONTENT_EMPTY'); });
test('13 ausência de credenciais', async () => { const r = await execute({}, { m2mKey: '' }); assert.equal(errorCode(r), 'M2M_CREDENTIALS_MISSING'); assert.equal(r.calls.length, 0); });
test('14 nenhum segredo em logs ou evidência', async () => { const r = await execute(); assert.equal(JSON.stringify({ evidence: r.evidence, logs: r.logs }).includes(secret), false); });
test('15 execução única sem repetição automática', async () => { const r = await execute(); await assert.rejects(() => r.run({ m2mKey: secret, sidecarSecret: secret, liveEnabled: true, needCognitive: true }), /single attempt/); assert.equal(r.calls.filter((call) => call.url.endsWith('/negotiate')).length, 1); });

test('16 captura explícita recebe o payload original e proveniência autorizada', async () => {
  let captured; let preflightCount = 0;
  const r = await execute({}, {
    captureCognitive: true,
    capturePreflight: async () => { preflightCount += 1; },
    captureWriter: async (payload, source, options) => { captured = { payload, source, options }; },
  });
  assert.equal(preflightCount, 1);
  assert.equal(r.evidence.captureStatus, 'saved');
  assert.equal(captured.payload, r.data.cognitive);
  assert.deepEqual(captured.source, { provider: 'cpslai2', consumer: 'cpslai3', resourceId: 'cognitive', assetId: 'asset-2', contractRef: 'contract-1' });
  assert.equal(captured.options.sensitiveValues.includes(secret), true);
});

test('17 destino de captura existente bloqueia antes de qualquer GET ou POST', async () => {
  const r = await execute({}, { captureCognitive: true, capturePreflight: async () => { throw Object.assign(new Error('exists'), { code: 'CAPTURE_FILE_EXISTS' }); } });
  assert.equal(errorCode(r), 'CAPTURE_FILE_EXISTS');
  assert.equal(r.calls.length, 0);
});
