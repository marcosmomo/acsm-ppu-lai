import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { evaluateSyntheticInterCpsContext } from '../src/inter-cps-context-evaluator.mjs';

const fixturePath = (name) => fileURLToPath(new URL(`./fixtures/inter-cps-context-v1/${name}`, import.meta.url));
const positive = JSON.parse(await readFile(fixturePath('positive.json'), 'utf8'));
const negatives = JSON.parse(await readFile(fixturePath('negative-cases.json'), 'utf8'));
const options = { maxTemporalGapMs: 5 * 60 * 1000 };

test('D4.39F contract schema is versioned and separates required from optional semantic reference', async () => {
  const schema = JSON.parse(await readFile(fileURLToPath(new URL('../contracts/inter-cps-context-v1.schema.json', import.meta.url)), 'utf8'));
  assert.equal(schema.properties.contractVersion.const, '1.0.0');
  assert.ok(schema.required.includes('workpieceId'));
  assert.ok(schema.required.includes('relatedOperation'));
  assert.ok(!schema.required.includes('semanticReference'));
  assert.equal(schema.properties.semanticReference['x-field-status'].startsWith('optional-pending'), true);
});

test('synthetic positive correlates identity, operation, temporal window and explicit purpose without asserting physical validation', () => {
  const result = evaluateSyntheticInterCpsContext(positive, options);
  assert.equal(result.status, 'SYNTHETIC_RELATION_MATCH');
  assert.equal(result.syntheticOnly, true);
  assert.equal(result.physicalValidationStatus, 'NOT_ESTABLISHED');
  assert.equal(result.declaredRelation.workpieceMatched, true);
  assert.equal(result.declaredRelation.operationRelationMatched, true);
  assert.equal(result.declaredRelation.semanticReference, null);
  assert.ok(result.criteria.some((item) => item.code === 'SEMANTIC_REFERENCE' && item.status === 'PENDING'));
});

for (const scenario of negatives) {
  test(`negative synthetic case: ${scenario.name}`, () => {
    const fixture = structuredClone(positive);
    for (const [key, value] of Object.entries(scenario.changes)) {
      fixture[key] = value && typeof value === 'object' && !Array.isArray(value)
        ? { ...fixture[key], ...value } : value;
    }
    const result = evaluateSyntheticInterCpsContext(fixture, options);
    assert.equal(result.status, scenario.status);
    assert.ok(result.criteria.some((item) => item.code === scenario.criterion && item.status !== 'PASS'));
    assert.equal(result.physicalValidationStatus, 'NOT_ESTABLISHED');
  });
}

test('non-synthetic data is blocked from the isolated fixture evaluator', () => {
  const fixture = structuredClone(positive);
  fixture.dataClassification = 'PHYSICAL_VALIDATED';
  fixture.provenance.synthetic = false;
  const result = evaluateSyntheticInterCpsContext(fixture, options);
  assert.equal(result.status, 'BLOCKED_NON_SYNTHETIC_INPUT');
});

test('synthetic declaration cannot claim physical confirmation or substitute another knowledge type', () => {
  const physicallyClaimed = structuredClone(positive);
  physicallyClaimed.physicalValidationStatus = 'CONFIRMED';
  const physicalResult = evaluateSyntheticInterCpsContext(physicallyClaimed, options);
  assert.equal(physicalResult.status, 'REJECTED');
  assert.ok(physicalResult.criteria.some((item) => item.code === 'PHYSICAL_VALIDATION_STATUS' && item.status === 'FAIL'));
  const wrongType = structuredClone(positive);
  wrongType.knowledgeType = 'UNVERIFIED_OPERATIONAL_CAUSE';
  const typeResult = evaluateSyntheticInterCpsContext(wrongType, options);
  assert.equal(typeResult.status, 'REJECTED');
  assert.ok(typeResult.criteria.some((item) => item.code === 'KNOWLEDGE_TYPE' && item.status === 'FAIL'));
});

test('missing test time-window policy does not accept a relation', () => {
  const result = evaluateSyntheticInterCpsContext(positive);
  assert.equal(result.status, 'INSUFFICIENT_INFORMATION');
  assert.ok(result.criteria.some((item) => item.code === 'TEMPORAL_WINDOW' && item.status === 'MISSING'));
});
