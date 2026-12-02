import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  ECLASS_FUNCTIONAL_CATEGORY_MAP,
  buildSemanticIdentification,
  enrichPlugStateWithSemanticIdentification,
  identifyCpsSemantics,
} from '../lib/acsm/cpsSemanticIdentification.mjs';
import { getPlugState, updatePlugSnapshot } from '../lib/acsm/plugStore.mjs';

const approved = (classIrdi, extra = {}) => ({
  available: true,
  publicationEligible: true,
  classIrdi,
  eclassIrdi: classIrdi,
  classificationCode: 'code',
  classificationName: 'class',
  eclassRelease: '16.0',
  aasVersion: '1',
  aasRevision: '1',
  contentHash: 'a'.repeat(64),
  semanticMetadataSource: 'Official AAS',
  validationStatus: 'HUMAN_APPROVED',
  approvalScope: 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY',
  absenceReason: null,
  ...extra,
});
const unavailable = (code, extra = {}) => ({
  available: false, publicationEligible: false,
  absenceReason: { code, message: code }, ...extra,
});
const asset = (cpsId, aasId = null) => ({
  cps: { cpsId, id: cpsId, lifecyclePhase: 'registered' },
  identification: { assetType: null },
  aas: aasId ? { id: aasId } : null,
  interfaces: { baseTopic: cpsId }, capabilities: [], supportedPhases: [],
});

test('explicit IRDI map is functional and independent from individual cpsId', async () => {
  assert.deepEqual(ECLASS_FUNCTIONAL_CATEGORY_MAP, {
    '0173-1#01-AKL503#020': 'DISTRIBUTION_CONVEYOR',
    '0173-1#01-ACK224#019': 'JOINING',
    '0173-1#01-AKL719#020': 'SORTING',
  });
  const result = await identifyCpsSemantics(asset('fixture-other-cps'), {
    semanticResolver: async () => approved('0173-1#01-AKL719#020'),
    operationalCategoryResolver: () => null,
  });
  assert.equal(result.status, 'MATCHED');
  assert.equal(result.recognizedCategory, 'SORTING');
});

test('adapter implements mapped, unmapped, absence, approval, invalidity, and conflict states', () => {
  assert.equal(buildSemanticIdentification({
    metadata: approved('0173-1#01-AKL503#020'), operationalCategory: 'DISTRIBUTION_CONVEYOR',
  }).status, 'MATCHED');
  assert.equal(buildSemanticIdentification({
    metadata: approved('0173-1#01-UNMAPPED#001'), operationalCategory: null,
  }).status, 'UNMAPPED');
  assert.equal(buildSemanticIdentification({
    metadata: unavailable('ECLASS_CLASSIFICATION_NOT_DECLARED'),
  }).status, 'NOT_DECLARED');
  assert.equal(buildSemanticIdentification({
    metadata: unavailable('OFFICIAL_AAS_NOT_AVAILABLE'),
  }).status, 'NOT_DECLARED');
  assert.equal(buildSemanticIdentification({
    metadata: unavailable('ECLASS_CLASSIFICATION_NOT_APPROVED', { classIrdi: '0173-1#01-AKL503#020' }),
  }).status, 'NOT_APPROVED');
  assert.equal(buildSemanticIdentification({
    metadata: unavailable('OFFICIAL_AAS_HASH_MISMATCH'),
  }).status, 'INVALID_METADATA');
  assert.equal(buildSemanticIdentification({
    metadata: approved('0173-1#01-AKL719#020'), operationalCategory: 'JOINING',
  }).status, 'SEMANTIC_CONFLICT');
});

test('GET Plug recognizes all official CPS and remains independent from remote services', async () => {
  updatePlugSnapshot({
    acsmId: 'acsm1', operationallyLinked: 0,
    assets: [asset('cpslai1'), asset('cpslai2'), asset('cpslai3'), asset('legacy-cps')],
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Remote access is forbidden in this test.'); };
  try {
    const body = await enrichPlugStateWithSemanticIdentification(getPlugState());
    assert.equal(body.phase, 'plug');
    assert.equal(body.assets.length, 4);
    const semantics = Object.fromEntries(body.assets.map((item) => [item.cps.cpsId, item.semanticIdentification]));
    assert.deepEqual(
      ['cpslai1', 'cpslai2', 'cpslai3'].map((id) => [id, semantics[id].status, semantics[id].recognizedCategory]),
      [
        ['cpslai1', 'MATCHED', 'DISTRIBUTION_CONVEYOR'],
        ['cpslai2', 'MATCHED', 'JOINING'],
        ['cpslai3', 'MATCHED', 'SORTING'],
      ],
    );
    assert.equal(semantics['legacy-cps'].status, 'NOT_DECLARED');
    assert.equal(semantics['legacy-cps'].absenceReason.code, 'OFFICIAL_AAS_NOT_AVAILABLE');
    assert.equal(semantics['legacy-cps'].informationalOnly, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Plug POST and governance implementation are not coupled to semantic recognition', () => {
  const route = fs.readFileSync('app/api/acsm/plug/route.js', 'utf8');
  const handler = fs.readFileSync('lib/acsm/plugPostHandler.mjs', 'utf8');
  const plugUi = fs.readFileSync('components/PlugFase.js', 'utf8');
  assert.match(route, /enrichPlugStateWithSemanticIdentification\(getPlugState\(\)\)/);
  assert.doesNotMatch(handler, /SemanticIdentification|identifyCpsSemantics|ECLASS/);
  assert.doesNotMatch(route.slice(route.indexOf('export async function POST')), /enrichPlugStateWithSemanticIdentification/);
  assert.match(plugUi, /Semantic Identification/);
  assert.match(plugUi, /Informational only/);
  assert.match(plugUi, /Semantic provenance/);
});
