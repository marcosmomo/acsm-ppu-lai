import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI3_OFFICIAL_AAS_REFERENCE,
  OFFICIAL_AAS_CATALOG,
  VERSIONED_AAS_REFERENCE_CATALOG,
  createOfficialAasDocumentSource,
} from '../lib/evolution/officialAasCatalog.mjs';
import { loadOfficialPublicationAsset } from '../lib/acsm/dataSpacePublication.mjs';
import { resolveOfficialAasSemanticMetadata } from '../lib/acsm/officialAasSemanticMetadata.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const rootDir = path.resolve('cps-defs');
const officialPath = path.join(rootDir, CPSLAI3_OFFICIAL_AAS_REFERENCE.locator);
const candidatePath = path.join(rootDir, CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.locator);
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

test('candidate preserves official CPS-LAI-03 identity, 14 submodels, and functional contracts', async () => {
  const resolved = await createOfficialAasDocumentSource({ rootDir }).resolve(CPSLAI3_OFFICIAL_AAS_REFERENCE);
  assert.equal(resolved.contentHash, CPSLAI3_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.equal(ACTIVE_OFFICIAL_AAS_REFERENCES.cpslai3, CPSLAI3_OFFICIAL_AAS_REFERENCE);
  assert.equal(shell.id, officialShell.id);
  assert.equal(shell.assetInformation.globalAssetId, officialShell.assetInformation.globalAssetId);
  assert.deepEqual(shell.submodels, officialShell.submodels);
  assert.deepEqual(candidate.submodels.map(({ id }) => id), official.submodels.map(({ id }) => id));
  assert.equal(candidate.submodels.length, 14);
  assert.deepEqual(shell.administration, { version: '1', revision: '2' });
  const before = buildFunctionalSnapshot(official);
  const after = buildFunctionalSnapshot(candidate);
  assert.equal(after.functionalHash, before.functionalHash);
  assert.deepEqual(after.declarations, before.declarations);
});

test('nameplate contains exact ECLASS property contracts and only confirmed designation value', () => {
  for (const [idShort, [irdi, modelType, valueType]] of Object.entries(propertyContracts)) {
    const element = elements[idShort];
    assert.equal(element.modelType, modelType);
    assert.equal(element.valueType ?? null, valueType);
    assert.deepEqual(element.semanticId, {
      type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: irdi }],
    });
    if (idShort !== 'ManufacturerProductDesignation') assert.equal(Object.hasOwn(element, 'value'), false);
  }
  assert.deepEqual(elements.ManufacturerProductDesignation.value, [{ language: 'en', text: 'Sorting Station' }]);
  assert.equal(elements.ECLASSReleaseTarget.value, '16.0');
  assert.equal(elements.ECLASSClassificationClassCode.value, '36190990');
  assert.equal(elements.ECLASSClassificationClassName.value, 'Sorter (solid matter, unspecified)');
  assert.equal(elements.ECLASSClassificationClassIRDI.value, '0173-1#01-AKL719#020');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ValidationStatus')?.value, 'PROPOSED_FOR_HUMAN_REVIEW');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ApprovalScope')?.value, 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY');
  assert.equal(elements.ECLASSClassificationClassIRDI.qualifiers.some(({ type }) => type === 'ApprovalAuthority'), false);
  assert.doesNotMatch(JSON.stringify(nameplate), /HUMAN_APPROVED|FIELD_CONFIRMATION_REQUIRED/);
});

test('candidate hash is frozen and candidate remains outside official resolution and publication', async () => {
  const reference = CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE;
  assert.equal(crypto.createHash('sha256').update(candidateRaw).digest('hex'), reference.contentHash);
  assert.equal(reference.authorizationStatus, 'CANDIDATE');
  assert.equal(reference.operational, false);
  assert.equal(OFFICIAL_AAS_CATALOG[reference.referenceId], undefined);
  assert.equal(VERSIONED_AAS_REFERENCE_CATALOG[reference.referenceId], reference);
  await assert.rejects(createOfficialAasDocumentSource({ rootDir }).resolve(reference), { code: 'AAS_REFERENCE_NOT_AUTHORIZED' });
  const publication = await loadOfficialPublicationAsset('cpslai3', { rootDir });
  assert.equal(publication.contentHash, CPSLAI3_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.notEqual(publication.contentHash, reference.contentHash);
  const metadata = await resolveOfficialAasSemanticMetadata('cpslai3', { rootDir });
  assert.equal(metadata.publicationEligible, true);
  assert.equal(metadata.eclassIrdi, '0173-1#01-AKL719#020');
  assert.equal(metadata.contentHash, CPSLAI3_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.notEqual(metadata.contentHash, reference.contentHash);
});
