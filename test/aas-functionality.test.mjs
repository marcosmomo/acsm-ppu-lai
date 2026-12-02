import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { extractAasFunctionalities } from '../lib/acsm/aasFunctionality.mjs';
import { extractCpsIdFromAas, normalizeCpsId } from '../lib/acsm/config.js';

const load = (name) => JSON.parse(fs.readFileSync(`cps-defs/${name}`, 'utf8'));

const contracts = [
  {
    cpsId: 'cpslai1',
    file: 'cps-lai-01-aas-acsm-compatible-revised.json',
    names: ['MaterialTransport', 'ConveyorForward', 'ConveyorReverse', 'PieceSeparation', 'SlideActuation'],
  },
  {
    cpsId: 'cpslai2',
    file: 'cps-lai-02-aas-acsm-compatible-revised.json',
    names: ['Joining Station'],
  },
  {
    cpsId: 'cpslai3',
    file: 'cps-lai-03-aas-acsm-compatible-revised.json',
    names: ['Sorting', 'PieceDetection', 'PieceClassification', 'PieceRouting', 'ProcessMonitoring', 'StateMonitoring'],
  },
];

for (const contract of contracts) {
  test(`${contract.cpsId} functionality is extracted only from its real revised AAS Capabilities submodel`, () => {
    const document = load(contract.file);
    assert.equal(normalizeCpsId(extractCpsIdFromAas(document)), contract.cpsId);
    const result = extractAasFunctionalities(document);
    assert.deepEqual(result.map((item) => item.name), contract.names);
    for (const item of result) {
      assert.equal(item.sourceSubmodel, 'Capabilities');
      assert.equal(item.declarationState, 'DECLARED_ONLY');
      assert.match(item.aasReference, /:submodel:capabilities#/);
      assert.equal(item.operationalValidation, 'NOT_OPERATIONALLY_VALIDATED');
      assert.deepEqual(item.semanticReferences, []);
    }
  });
}

test('collection status is preserved without converting it into operational validation', () => {
  const [joining] = extractAasFunctionalities(load('cps-lai-02-aas-acsm-compatible-revised.json'));
  assert.equal(joining.declaredStatus, 'PHYSICAL_VALIDATION_PENDING');
  assert.equal(joining.operationalValidation, 'NOT_OPERATIONALLY_VALIDATED');
});

test('documents without a Capabilities submodel return the required empty state projection', () => {
  assert.deepEqual(extractAasFunctionalities({ submodels: [] }), []);
  assert.deepEqual(extractAasFunctionalities(null), []);
});
