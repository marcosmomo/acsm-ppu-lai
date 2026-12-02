import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI1_OFFICIAL_AAS_REFERENCE,
  CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE,
} from '../lib/evolution/officialAasCatalog.mjs';
import {
  resolveOfficialAasSemanticMetadata,
  validateOfficialAasSemanticMetadata,
} from '../lib/acsm/officialAasSemanticMetadata.mjs';
import { prepareResourcePublication } from '../lib/acsm/dataResourcePublication.mjs';

const rootDir = path.resolve('cps-defs');
const official = JSON.parse(fs.readFileSync(path.join(rootDir, CPSLAI1_OFFICIAL_AAS_REFERENCE.locator), 'utf8'));
const clone = () => structuredClone(official);
const classification = (document) => document.submodels.find(({ idShort }) => idShort === 'DigitalNameplate')
  .submodelElements.find(({ idShort }) => idShort === 'ECLASSClassificationClassIRDI');
const validate = (document, reference = CPSLAI1_OFFICIAL_AAS_REFERENCE, equipmentSlug = 'cpslai1') =>
  validateOfficialAasSemanticMetadata({ equipmentSlug, reference, document, integrityVerified: true });

test('active official AAS supplies the approved CPS-LAI-01 ECLASS publication metadata', async () => {
  const metadata = await resolveOfficialAasSemanticMetadata('cpslai1', { rootDir });
  assert.equal(metadata.publicationEligible, true);
  assert.equal(metadata.eclassIrdi, '0173-1#01-AKL503#020');
  assert.equal(metadata.classificationName, 'Conveyor');
  assert.equal(metadata.classificationCode, '36120401');
  assert.equal(metadata.eclassRelease, '16.0');
  assert.equal(metadata.semanticMetadataSource, 'Official AAS');
  assert.equal(`${metadata.aasVersion}.${metadata.aasRevision}`, '1.4');
  assert.equal(metadata.validationStatus, 'HUMAN_APPROVED');
  assert.equal(metadata.classificationScopeLabel, 'Experimental functional classification');

  const plan = prepareResourcePublication({
    providerId: 'cpslai1', resourceIds: ['operational'], federationName: 'IFSC',
    sidecarEndpoint: 'https://semantic-test.trycloudflare.com', semanticMetadata: metadata,
  });
  assert.equal(plan.registrationPayload.eclassIrdi, '0173-1#01-AKL503#020');
  assert.equal(Object.hasOwn(plan.registrationPayload, 'aasId'), false);
});

test('candidate and historical references cannot become operational semantic sources', () => {
  assert.equal(validate(official, CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE).absenceReason.code, 'OFFICIAL_AAS_NOT_ACTIVE');
  assert.equal(validate(official, CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE).absenceReason.code, 'OFFICIAL_AAS_NOT_ACTIVE');
});

test('unapproved, property-level and placeholder identifiers are rejected', () => {
  const unapproved = clone();
  classification(unapproved).qualifiers.find(({ type }) => type === 'ValidationStatus').value = 'PROPOSED_FOR_HUMAN_REVIEW';
  assert.equal(validate(unapproved).absenceReason.code, 'ECLASS_CLASSIFICATION_NOT_APPROVED');

  const propertyIrdi = clone();
  classification(propertyIrdi).value = '0173-1#02-AAO677#004';
  assert.equal(validate(propertyIrdi).absenceReason.code, 'ECLASS_CLASS_IRDI_INVALID');

  const placeholder = clone();
  classification(placeholder).value = 'FIELD_CONFIRMATION_REQUIRED';
  assert.equal(validate(placeholder).absenceReason.code, 'ECLASS_CLASSIFICATION_NOT_DECLARED');
});

test('divergent identity and AAS without classification remain non-blocking empty semantics', async () => {
  const divergent = clone();
  divergent.assetAdministrationShells[0].assetInformation.specificAssetIds
    .find(({ name }) => name === 'runtimeId').value = 'cpslai2';
  assert.equal(validate(divergent).absenceReason.code, 'OFFICIAL_AAS_IDENTITY_MISMATCH');

  const absent = clone();
  const elements = absent.submodels.find(({ idShort }) => idShort === 'DigitalNameplate').submodelElements;
  elements.splice(elements.findIndex(({ idShort }) => idShort === 'ECLASSClassificationClassIRDI'), 1);
  assert.equal(validate(absent).absenceReason.code, 'ECLASS_CLASSIFICATION_NOT_DECLARED');

  for (const providerId of ['mes-lai-01', 'acsm-ppu-lai']) {
    const metadata = await resolveOfficialAasSemanticMetadata(providerId, { rootDir });
    assert.equal(metadata.publicationEligible, false);
    assert.equal(metadata.eclassIrdi, '');
  }
  const plan = prepareResourcePublication({
    providerId: 'cpslai3', resourceIds: ['operational'], federationName: 'IFSC',
    sidecarEndpoint: 'https://semantic-test.trycloudflare.com', semanticMetadata: validate(absent),
  });
  assert.equal(plan.registrationPayload.eclassIrdi, '');
});

test('semantic integration contains no remote write path', () => {
  const extractor = fs.readFileSync('lib/acsm/officialAasSemanticMetadata.mjs', 'utf8');
  const route = fs.readFileSync('app/api/data-space/resource-publication/route.js', 'utf8');
  assert.doesNotMatch(extractor, /fetch\(|api\/m2m\/register|method:\s*['"]POST/);
  assert.match(route, /mode'\) === 'semantic'/);
});
