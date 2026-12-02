import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  CPSLAI2_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI2_OFFICIAL_AAS_REFERENCE,
  OFFICIAL_AAS_CATALOG,
  VERSIONED_AAS_REFERENCE_CATALOG,
  createOfficialAasDocumentSource,
} from '../lib/evolution/officialAasCatalog.mjs';
import { loadOfficialPublicationAsset } from '../lib/acsm/dataSpacePublication.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const rootDir = path.resolve('cps-defs');
const officialPath = path.join(rootDir, CPSLAI2_OFFICIAL_AAS_REFERENCE.locator);
const candidatePath = path.join(rootDir, CPSLAI2_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.locator);
const official = JSON.parse(fs.readFileSync(officialPath, 'utf8'));
const candidateRaw = fs.readFileSync(candidatePath);
const candidate = JSON.parse(candidateRaw.toString('utf8'));
const officialShell = official.assetAdministrationShells[0];
const shell = candidate.assetAdministrationShells[0];
const nameplate = candidate.submodels.find(({ idShort }) => idShort === 'DigitalNameplate');
const elements = Object.fromEntries(nameplate.submodelElements.map((element) => [element.idShort, element]));

const propertyContracts = {
  ManufacturerName: ['0173-1#02-AAO677#004', 'Property', 'xs:string'],
  ManufacturerProductDesignation: ['0173-1#02-AAW338#003', 'MultiLanguageProperty', null],
  SerialNumber: ['0173-1#02-AAM556#004', 'MultiLanguageProperty', null],
  ManufacturerProductDescription: ['0173-1#02-AAU734#003', 'MultiLanguageProperty', null],
  ManufacturerArticleNumber: ['0173-1#02-AAO676#006', 'Property', 'xs:string'],
  ProductType: ['0173-1#02-AAO057#004', 'MultiLanguageProperty', null],
  Brand: ['0173-1#02-AAO742#004', 'Property', 'xs:string'],
  ManufacturerProductFamily: ['0173-1#02-AAU731#003', 'MultiLanguageProperty', null],
  ProductURI: ['0173-1#02-ABH173#003', 'Property', 'xs:anyURI'],
  ManufacturerURI: ['0173-1#02-ABA669#004', 'Property', 'xs:anyURI'],
};

test('official resolver remains pinned and candidate preserves identity and functional contracts', async () => {
  const resolved = await createOfficialAasDocumentSource({ rootDir }).resolve(CPSLAI2_OFFICIAL_AAS_REFERENCE);
  assert.equal(resolved.contentHash, CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.equal(ACTIVE_OFFICIAL_AAS_REFERENCES.cpslai2, CPSLAI2_OFFICIAL_AAS_REFERENCE);
  assert.equal(shell.id, officialShell.id);
  assert.equal(shell.assetInformation.globalAssetId, officialShell.assetInformation.globalAssetId);
  assert.deepEqual(shell.submodels, officialShell.submodels);
  assert.deepEqual(candidate.submodels.map(({ id }) => id), official.submodels.map(({ id }) => id));
  assert.equal(candidate.submodels.length, 14);
  assert.equal(shell.administration.version, '1');
  assert.equal(shell.administration.revision, '2');
  const before = buildFunctionalSnapshot(official);
  const after = buildFunctionalSnapshot(candidate);
  assert.equal(after.functionalHash, before.functionalHash);
  assert.deepEqual(after.declarations, before.declarations);
});

test('nameplate carries exact ECLASS 16.0 property contracts and only confirmed value', () => {
  for (const [idShort, [irdi, modelType, valueType]] of Object.entries(propertyContracts)) {
    const element = elements[idShort];
    assert.equal(element.modelType, modelType);
    assert.equal(element.valueType ?? null, valueType);
    assert.deepEqual(element.semanticId, {
      type: 'ExternalReference',
      keys: [{ type: 'GlobalReference', value: irdi }],
    });
    if (idShort !== 'ManufacturerProductDesignation') assert.equal(Object.hasOwn(element, 'value'), false);
  }
  assert.deepEqual(elements.ManufacturerProductDesignation.value, [{ language: 'en', text: 'Joining Station' }]);
  assert.equal(elements.ECLASSReleaseTarget.value, '16.0');
  assert.equal(elements.ECLASSClassificationClassCode.value, '36650290');
  assert.equal(elements.ECLASSClassificationClassName.value, 'Station for fastening/joining (assembly- and handling technology, unspecified)');
  assert.equal(elements.ECLASSClassificationClassIRDI.value, '0173-1#01-ACK224#019');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ValidationStatus')?.value, 'PROPOSED_FOR_HUMAN_REVIEW');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ApprovalScope')?.value, 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.some(({ type }) => type === 'ApprovalAuthority'), false);
  assert.doesNotMatch(JSON.stringify(nameplate), /HUMAN_APPROVED|FIELD_CONFIRMATION_REQUIRED|6ES7 512-1CK01-0AB0/);
});

test('candidate is frozen but excluded from official resolution and publication', async () => {
  const reference = CPSLAI2_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE;
  assert.equal(crypto.createHash('sha256').update(candidateRaw).digest('hex'), reference.contentHash);
  assert.equal(reference.authorizationStatus, 'CANDIDATE');
  assert.equal(reference.operational, false);
  assert.equal(OFFICIAL_AAS_CATALOG[reference.referenceId], undefined);
  assert.equal(VERSIONED_AAS_REFERENCE_CATALOG[reference.referenceId], reference);
  await assert.rejects(createOfficialAasDocumentSource({ rootDir }).resolve(reference), { code: 'AAS_REFERENCE_NOT_AUTHORIZED' });
  const publication = await loadOfficialPublicationAsset('cpslai2', { rootDir });
  assert.equal(publication.contentHash, CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.notEqual(publication.contentHash, reference.contentHash);
});
