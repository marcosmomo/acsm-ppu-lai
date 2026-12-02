import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CLASSIFICATIONS, evaluateFederatedCognitiveInput } from '../src/cognitive-integration.mjs';
import { CPSLAI2_OFFICIAL_AAS_REFERENCE } from '../../../lib/evolution/officialAasCatalog.mjs';

const now = Date.parse('2026-11-07T18:00:00.000Z');
const source = {
  provider: 'cpslai2', consumer: 'cpslai3', resourceId: 'cognitive',
  assetId: 'UuFZpm0UhNSI4ToFkh8x', contractRef: 'KolvQP0fqPF4jkLKm821',
};
const n1Evidence = {
  executionId: 'n1-capture-test', outcome: 'success', captureStatus: 'saved', deliveredToSidecar: true,
  readHttpStatus: 200, consumer: source.consumer, provider: source.provider, resourceId: source.resourceId,
  assetId: source.assetId, contractRef: source.contractRef, federationId: 'federation-ifsc',
};
const stationEvidence = {
  provider: 'cpslai2', cpsId: 'cpslai2', station: 'Joining Station',
  referenceId: CPSLAI2_OFFICIAL_AAS_REFERENCE.referenceId,
  contentHash: CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash,
  aasId: CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId,
  globalAssetId: CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId,
};
const cognitiveRecord = (changes = {}) => ({
  schemaVersion: '1.0', cpsId: 'cpslai2', station: 'Joining Station',
  timestamp: '2026-11-07T17:30:00.000Z', knowledgeId: 'knowledge-1', modelVersion: 'cpslai2-cognitive-v1',
  learning: { ready: true, metrics: { availability: { current: 0.91 }, performance: { current: 0.82 } }, provenance: { classification: 'INFERRED', origin: 'cpslai2-local-cognitive-service' } },
  reasoning: { state: 'available' }, prediction: { state: 'generated' }, recommendation: { state: 'generated' },
  evidenceWindow: { sampleCount: 12 }, evidence: { references: [{ reference: 'source-window-12', timestamp: '2026-11-07T17:30:00.000Z', classification: 'SYNTHETIC', source: 'cpslai2/oee' }] },
  sourceMetadata: { source: 'cpslai2-local-cognitive-service' },
  relevance: { relatedStation: 'Sorting Station' },
  ...changes,
});
const manifest = (records = [cognitiveRecord()], sourceChanges = {}) => ({
  source: { ...source, ...sourceChanges }, capturedAt: '2026-11-07T17:35:00.000Z', records,
});
const evaluate = (input = manifest(), options = {}) => evaluateFederatedCognitiveInput(input, {
  n1Evidence, stationEvidence, now: () => now, uuid: () => 'n2-execution-test', ...options,
});
const item = (result, index = 0) => result.report.records[index];

test('1. proveniência válida é mantida por registro e contrato', () => {
  const result = evaluate(); const record = item(result);
  assert.equal(record.provenance.provider, 'cpslai2');
  assert.equal(record.provenance.consumer, 'cpslai3');
  assert.equal(record.provenance.resourceId, 'cognitive');
  assert.equal(record.provenance.assetId, source.assetId);
  assert.equal(record.provenance.contractRef, source.contractRef);
  assert.equal(record.provenance.authenticatedFederatedOrigin.evidenceExecutionId, n1Evidence.executionId);
  assert.equal(record.provenance.declaredProducerOrigin, 'cpslai2-local-cognitive-service');
  assert.equal(record.provenance.stationIdentification.method, 'PROVIDER_CPS_ID_MATCHED_TO_HASH_VERIFIED_OFFICIAL_AAS');
  assert.equal(record.provenance.originalRecordId, 'knowledge-1');
  assert.equal(record.provenance.sourceClassification, 'FEDERATED_EXTERNAL');
  assert.equal(record.provenance.evidenceReferences[0].reference, 'source-window-12');
});

test('contrato dinâmico exige correspondência exata com evidência N1 bem-sucedida', () => {
  assert.throws(() => evaluate(manifest(), { n1Evidence: { ...n1Evidence, contractRef: 'other-contract' } }), { code: 'INPUT_PROVENANCE_MISMATCH' });
  assert.throws(() => evaluate(manifest(), { n1Evidence: { ...n1Evidence, assetId: 'other-asset' } }), { code: 'INPUT_PROVENANCE_MISMATCH' });
  assert.throws(() => evaluate(manifest(), { n1Evidence: { ...n1Evidence, readHttpStatus: 401 } }), { code: 'INPUT_PROVENANCE_MISMATCH' });
});

test('estação ausente só é identificada com a referência/hash oficial verificados', () => {
  const result = evaluate(manifest([cognitiveRecord({ station: undefined })]));
  assert.equal(item(result).semanticSummary.providerStation, 'Joining Station');
  assert.ok(item(result).reasons.some((reason) => reason.code === 'SOURCE_STATION_IDENTIFIED_BY_OFFICIAL_AAS'));
  const unverified = evaluate(manifest([cognitiveRecord({ station: undefined })]), { stationEvidence: { ...stationEvidence, contentHash: 'unverified' } });
  assert.equal(item(unverified).classification, 'INSUFFICIENT_INFORMATION');
  assert.ok(item(unverified).reasons.some((reason) => reason.code === 'SOURCE_STATION_MISSING'));
});

test('2. origem cpsId divergente é rejeitada', () => {
  const result = evaluate(manifest([cognitiveRecord({ cpsId: 'cpslai1' })]));
  assert.equal(item(result).classification, 'REJECTED');
  assert.equal(item(result).reasons[0].code, 'PROVIDER_IDENTITY_MISMATCH');
});

test('3. timestamp ausente gera informação insuficiente', () => {
  const result = evaluate(manifest([cognitiveRecord({ timestamp: undefined })]));
  assert.equal(item(result).classification, 'INSUFFICIENT_INFORMATION');
  assert.equal(item(result).reasons[0].code, 'SOURCE_TIMESTAMP_MISSING');
});

test('4. registro duplicado é detectado', () => {
  const record = cognitiveRecord(); const result = evaluate(manifest([record, structuredClone(record)]));
  assert.equal(result.report.classificationCounts.REJECTED, 2);
  assert.ok(result.report.records.every((entry) => entry.reasons.some((reason) => reason.code === 'DUPLICATE_RECORD')));
});

test('5. mesmo identificador com conteúdo divergente é contradição', () => {
  const first = cognitiveRecord(); const second = cognitiveRecord({ learning: { ...first.learning, metrics: { availability: { current: 0.4 } } } });
  const result = evaluate(manifest([first, second]));
  assert.ok(result.report.records.every((entry) => entry.classification === 'REJECTED'));
  assert.ok(result.report.records.every((entry) => entry.reasons.some((reason) => reason.code === 'CONTRADICTORY_RECORD_ID')));
});

test('6. semântica sem nomes métricos comuns é rejeitada', () => {
  const result = evaluate(manifest(), { localContext: { sharedMetricNames: ['temperature'] } });
  assert.equal(item(result).classification, 'REJECTED');
  assert.equal(item(result).reasons[0].code, 'NO_SHARED_SEMANTIC_IDENTIFIERS');
});

test('7. alvo Sorting Station explícito permite contexto aceito com ressalva de procedência', () => {
  const result = evaluate(manifest([cognitiveRecord({ functionalImpact: { targetStation: 'Sorting Station' } })]));
  assert.equal(item(result).classification, 'ACCEPTED_AS_CONTEXT');
  assert.ok(item(result).reasons.some((reason) => reason.code === 'EXPLICIT_SORTING_STATION_TARGET'));
});

test('8. relevância indeterminada não é presumida pelos nomes métricos', () => {
  const record = cognitiveRecord({ relevance: undefined });
  const result = evaluate(manifest([record]));
  assert.equal(item(result).classification, 'INSUFFICIENT_INFORMATION');
  assert.ok(item(result).reasons.some((reason) => reason.code === 'RELEVANCE_UNDETERMINED'));
});

test('9. envelope cognitivo incompleto requer informação adicional', () => {
  const record = cognitiveRecord({ prediction: undefined });
  const result = evaluate(manifest([record]));
  assert.equal(item(result).classification, 'INSUFFICIENT_INFORMATION');
  assert.equal(item(result).reasons[0].code, 'COGNITIVE_ENVELOPE_INCOMPLETE');
});

test('10. classificação sempre apresenta justificativa verificável', () => {
  const cases = [
    cognitiveRecord({ knowledgeId: 'knowledge-accepted', functionalImpact: { targetStation: 'Sorting Station' } }),
    cognitiveRecord({ knowledgeId: 'knowledge-undetermined', relevance: undefined }),
    cognitiveRecord({ knowledgeId: 'knowledge-incomplete', prediction: undefined }),
    cognitiveRecord({ knowledgeId: 'knowledge-wrong-provider', cpsId: 'cpslai1' }),
  ];
  const result = evaluate(manifest(cases));
  assert.deepEqual(result.report.records.map((record) => record.classification), [
    'ACCEPTED_AS_CONTEXT', 'INSUFFICIENT_INFORMATION', 'INSUFFICIENT_INFORMATION', 'REJECTED',
  ]);
  assert.ok(result.report.records.every((record) => CLASSIFICATIONS.includes(record.classification) && record.reasons.length > 0));
});

test('11. contexto local é preservado sem mutação', () => {
  const localContext = { station: 'Sorting Station', learning: { metrics: { availability: { current: 0.8 } } }, marker: 'local-only' };
  const before = structuredClone(localContext); const result = evaluate(manifest(), { localContext });
  assert.deepEqual(localContext, before);
  assert.equal(result.experimentalContext.localContext, localContext);
  assert.equal(result.report.enrichedContextSummary.localContextPreservedInMemory, true);
  assert.equal(JSON.stringify(result.report).includes('local-only'), false);
});

test('12. integração é pura e não aciona HCM, CPS, banco ou rede', () => {
  const sourcePath = fileURLToPath(new URL('../src/cognitive-integration.mjs', import.meta.url));
  const implementation = fs.readFileSync(sourcePath, 'utf8');
  assert.doesNotMatch(implementation, /cognitiveEpisodicMemoryService|MongoClient|mqtt\.connect|fetch\s*\(|writeFile|child_process/);
  const input = manifest(); const before = structuredClone(input); const result = evaluate(input);
  assert.deepEqual(input, before);
  assert.equal(result.report.recordsExamined, 1);
  assert.equal(result.report.enrichedContextSummary.externalEvidenceIncludedByReference, 1);
  assert.equal(JSON.stringify(result.report).includes('source-window-12'), true);
  assert.equal(JSON.stringify(result.report).includes('0.91'), false);
});

test('13. strings de referências com credenciais são sanitizadas no relatório', () => {
  const record = cognitiveRecord({ evidence: { references: [{ reference: 'Bearer secret-value-123', source: 'api_key=private-value' }] } });
  const result = evaluate(manifest([record]));
  const serialized = JSON.stringify(result.report);
  assert.equal(serialized.includes('secret-value-123'), false);
  assert.equal(serialized.includes('private-value'), false);
  assert.match(serialized, /REDACTED/);
});
