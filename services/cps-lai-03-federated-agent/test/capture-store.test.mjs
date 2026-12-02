import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertN1CaptureTargetAvailable, saveCognitiveCapture } from '../src/capture-store.mjs';
import { evaluateFederatedCognitiveInput } from '../src/cognitive-integration.mjs';
import { CPSLAI2_OFFICIAL_AAS_REFERENCE } from '../../../lib/evolution/officialAasCatalog.mjs';

const source = { provider: 'cpslai2', consumer: 'cpslai3', resourceId: 'cognitive', assetId: 'UuFZpm0UhNSI4ToFkh8x', contractRef: 'KolvQP0fqPF4jkLKm821' };
const n1Evidence = { executionId: 'capture-test-n1', outcome: 'success', captureStatus: 'saved', deliveredToSidecar: true, readHttpStatus: 200,
  consumer: source.consumer, provider: source.provider, resourceId: source.resourceId, assetId: source.assetId,
  contractRef: source.contractRef, federationId: 'federation-ifsc' };
const stationEvidence = { provider: 'cpslai2', cpsId: 'cpslai2', station: 'Joining Station',
  referenceId: CPSLAI2_OFFICIAL_AAS_REFERENCE.referenceId, contentHash: CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash,
  aasId: CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId, globalAssetId: CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId };
const payload = {
  records: [{ schemaVersion: '1.0', cpsId: 'cpslai2', station: 'Joining Station', timestamp: '2026-11-07T17:30:00.000Z', knowledgeId: 'n2-record-1', modelVersion: 'cpslai2-cognitive-v1',
    learning: { ready: true, metrics: { availability: { current: 0.9 } }, provenance: { classification: 'INFERRED', origin: 'cpslai2-local-cognitive-service' } },
    reasoning: { state: 'available' }, prediction: { state: 'generated' }, recommendation: { state: 'generated' },
    relevance: { relatedStation: 'Sorting Station' }, evidence: { references: [{ reference: 'evidence-1', source: 'cpslai2/oee' }] } }],
};

test('capture conserva o payload original e gera envelope compatível com N2', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n1-cognitive-capture-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, 'n1-cognitive.json');
  const before = structuredClone(payload);
  await assertN1CaptureTargetAvailable({ targetPath });
  await saveCognitiveCapture(payload, source, { targetPath, sensitiveValues: ['secret-value', 'bearer-value'], now: () => Date.parse('2026-11-07T18:00:00Z') });
  const capture = JSON.parse(await readFile(targetPath, 'utf8'));
  assert.deepEqual(capture.source, source);
  assert.equal(capture.capturedAt, '2026-11-07T18:00:00.000Z');
  assert.deepEqual(capture.payload, before);
  assert.deepEqual(payload, before);
  const result = evaluateFederatedCognitiveInput(capture, { n1Evidence, stationEvidence, now: () => Date.parse('2026-11-07T18:00:00Z'), uuid: () => 'capture-test' });
  assert.equal(result.report.recordsExamined, 1);
  assert.equal(result.report.origin.contractRef, source.contractRef);
});

test('captura não sobrescreve arquivo preexistente', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n1-cognitive-capture-existing-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, 'n1-cognitive.json');
  await saveCognitiveCapture(payload, source, { targetPath });
  await assert.rejects(() => assertN1CaptureTargetAvailable({ targetPath }), { code: 'CAPTURE_FILE_EXISTS' });
  const first = await readFile(targetPath, 'utf8');
  await assert.rejects(() => saveCognitiveCapture({ overwritten: true }, source, { targetPath }), { code: 'CAPTURE_FILE_EXISTS' });
  assert.equal(await readFile(targetPath, 'utf8'), first);
});

test('captura recusa credenciais conhecidas e campos de segredo', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n1-cognitive-capture-secret-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, 'n1-cognitive.json');
  await assert.rejects(() => saveCognitiveCapture({ ...payload, note: 'contains bearer-value' }, source, { targetPath, sensitiveValues: ['bearer-value'] }), { code: 'CAPTURE_CONTAINS_SENSITIVE_DATA' });
  await assert.rejects(() => saveCognitiveCapture({ ...payload, apiKey: 'must-not-be-saved' }, source, { targetPath }), { code: 'CAPTURE_CONTAINS_SENSITIVE_DATA' });
});

test('captura só aceita a combinação cpslai2 → cpslai3 cognitive', async () => {
  await assert.rejects(() => saveCognitiveCapture(payload, { ...source, provider: 'cpslai1' }), { code: 'CAPTURE_SOURCE_INVALID' });
});
