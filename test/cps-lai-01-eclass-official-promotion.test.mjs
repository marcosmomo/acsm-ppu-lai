import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CPSLAI1_OFFICIAL_AAS_REFERENCE,
  CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE,
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  HISTORICAL_OFFICIAL_AAS_REFERENCES,
  createOfficialAasDocumentSource,
} from '../lib/evolution/officialAasCatalog.mjs';
import { loadOfficialPublicationAsset } from '../lib/acsm/dataSpacePublication.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const rootDir = path.resolve('cps-defs');
const officialPath = path.join(rootDir, CPSLAI1_OFFICIAL_AAS_REFERENCE.locator);
const candidatePath = path.join(
  rootDir,
  'candidates',
  'aas-v3.2-eclass-basic-16.0-digital-nameplate',
  'cps-lai-01-aas-digital-nameplate-eclass-candidate.json',
);
const official = JSON.parse(fs.readFileSync(officialPath, 'utf8'));
const candidate = JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
const shell = official.assetAdministrationShells[0];
const nameplate = official.submodels.find(({ idShort }) => idShort === 'DigitalNameplate');
const elements = Object.fromEntries(nameplate.submodelElements.map((element) => [element.idShort, element]));
const propertyIrdies = [
  '0173-1#02-AAO677#004', '0173-1#02-AAW338#003', '0173-1#02-AAM556#004',
  '0173-1#02-AAU734#003', '0173-1#02-AAO676#006', '0173-1#02-AAO057#004',
  '0173-1#02-AAO742#004', '0173-1#02-AAU731#003', '0173-1#02-ABH173#003',
  '0173-1#02-ABA669#004',
];

test('promoted revision is active and the former official revision remains historical', () => {
  assert.equal(ACTIVE_OFFICIAL_AAS_REFERENCES.cpslai1, CPSLAI1_OFFICIAL_AAS_REFERENCE);
  assert.equal(CPSLAI1_OFFICIAL_AAS_REFERENCE.authorizationStatus, 'ACTIVE');
  assert.equal(CPSLAI1_OFFICIAL_AAS_REFERENCE.revision, '4');
  assert.equal(CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE.authorizationStatus, 'HISTORICAL');
  assert.ok(HISTORICAL_OFFICIAL_AAS_REFERENCES.includes(CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE));
  assert.ok(fs.existsSync(path.join(rootDir, CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE.locator)));
});

test('official resolver returns revision 1.4 with preserved identity and functional contracts', async () => {
  const resolved = await createOfficialAasDocumentSource({ rootDir }).resolve(CPSLAI1_OFFICIAL_AAS_REFERENCE);
  assert.equal(resolved.contentHash, 'ed544e0a716b6ec0264b1ba610f4bbb86799da6f76342c14ef60920d633b195d');
  assert.equal(resolved.administration.version, '1');
  assert.equal(resolved.administration.revision, '4');
  assert.equal(shell.id, 'urn:ufsc:lai:ppu:cps-lai-01:aas');
  assert.equal(shell.assetInformation.globalAssetId, 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor');
  assert.equal(shell.assetInformation.assetKind, 'Instance');
  assert.equal(shell.assetInformation.assetType, 'Distribution/Conveyor Station');
  assert.equal(official.submodels.length, 14);
  const before = buildFunctionalSnapshot(candidate);
  const after = buildFunctionalSnapshot(official);
  assert.equal(after.functionalHash, before.functionalHash);
  assert.deepEqual(after.declarations, before.declarations);
});

test('human approval is scoped to the functional class and preserves all semantic identifiers', () => {
  const classification = elements.ECLASSClassificationClassIRDI;
  assert.equal(classification.value, '0173-1#01-AKL503#020');
  assert.equal(classification.qualifiers.find(({ type }) => type === 'ValidationStatus')?.value, 'HUMAN_APPROVED');
  assert.equal(classification.qualifiers.find(({ type }) => type === 'ApprovalAuthority')?.value, 'RESEARCHER');
  assert.equal(
    classification.qualifiers.find(({ type }) => type === 'ApprovalScope')?.value,
    'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY',
  );
  const actual = nameplate.submodelElements
    .map((element) => element.semanticId?.keys?.[0]?.value)
    .filter(Boolean);
  assert.deepEqual(new Set(actual), new Set(propertyIrdies));
});

test('publication consumer resolves MultiLanguageProperty and absent physical values safely', async () => {
  const asset = await loadOfficialPublicationAsset('cpslai1', { rootDir });
  assert.equal(asset.equipmentType, 'Distribution/Conveyor Station');
  assert.equal(asset.contentHash, CPSLAI1_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.equal(Object.hasOwn(elements.ManufacturerName, 'value'), false);
  assert.equal(Object.hasOwn(elements.SerialNumber, 'value'), false);
  assert.deepEqual(elements.ManufacturerProductDesignation.value, [
    { language: 'en', text: 'Distribution/Conveyor Station' },
  ]);
});
