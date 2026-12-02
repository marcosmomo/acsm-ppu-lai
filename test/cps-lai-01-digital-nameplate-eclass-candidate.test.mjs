import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  OFFICIAL_AAS_CATALOG,
  VERSIONED_AAS_REFERENCE_CATALOG,
} from '../lib/evolution/officialAasCatalog.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const basePath = path.join(
  'cps-defs',
  'candidates',
  'aas-v3.2-description-revision',
  'cps-lai-01-aas-acsm-compatible-description-rev.json',
);
const candidatePath = path.join(
  'cps-defs',
  'candidates',
  'aas-v3.2-eclass-basic-16.0-digital-nameplate',
  'cps-lai-01-aas-digital-nameplate-eclass-candidate.json',
);

const base = JSON.parse(fs.readFileSync(basePath, 'utf8'));
const candidateRaw = fs.readFileSync(candidatePath);
const candidate = JSON.parse(candidateRaw.toString('utf8'));
const shell = candidate.assetAdministrationShells[0];
const digitalNameplate = candidate.submodels.find(({ idShort }) => idShort === 'DigitalNameplate');
const technicalData = candidate.submodels.find(({ idShort }) => idShort === 'TechnicalData');
const elements = Object.fromEntries(
  digitalNameplate.submodelElements.map((element) => [element.idShort, element]),
);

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

test('candidate preserves CPS identity and all 14 existing submodels', () => {
  const baseShell = base.assetAdministrationShells[0];
  assert.equal(shell.id, 'urn:ufsc:lai:ppu:cps-lai-01:aas');
  assert.equal(shell.assetInformation.globalAssetId, 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor');
  assert.equal(shell.assetInformation.assetKind, 'Instance');
  assert.equal(shell.assetInformation.assetType, 'Distribution/Conveyor Station');
  assert.equal(shell.administration.version, '1');
  assert.equal(shell.administration.revision, '3');
  assert.equal(candidate.submodels.length, 14);
  assert.deepEqual(
    candidate.submodels.map(({ id }) => id),
    base.submodels.map(({ id }) => id),
  );
  assert.deepEqual(shell.submodels, baseShell.submodels);
  const before = buildFunctionalSnapshot(base);
  const after = buildFunctionalSnapshot(candidate);
  assert.equal(after.functionalHash, before.functionalHash);
  assert.deepEqual(after.declarations, before.declarations);
});

test('ten ECLASS properties use exact external semantic references and AAS-compatible data types', () => {
  for (const [idShort, [irdi, modelType, valueType]] of Object.entries(propertyContracts)) {
    const element = elements[idShort];
    assert.ok(element, `${idShort} must exist`);
    assert.equal(element.modelType, modelType);
    assert.equal(element.valueType ?? null, valueType);
    assert.deepEqual(element.semanticId, {
      type: 'ExternalReference',
      keys: [{ type: 'GlobalReference', value: irdi }],
    });
  }
});

test('classification is an explicitly unverified functional proposal and is not used as a property semanticId', () => {
  assert.equal(elements.ECLASSReleaseTarget.value, '16.0');
  assert.equal(elements.ECLASSClassificationClassCode.value, '36120401');
  assert.equal(elements.ECLASSClassificationClassName.value, 'Conveyor');
  assert.equal(elements.ECLASSClassificationClassIRDI.value, '0173-1#01-AKL503#020');
  assert.equal(
    elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ValidationStatus')?.value,
    'PROPOSED_FOR_HUMAN_REVIEW',
  );
  assert.equal(
    elements.ECLASSClassificationClassIRDI.qualifiers.find(({ type }) => type === 'ManufacturerAttribution')?.value,
    'NOT_CLAIMED_AS_FESTO_ASSIGNED',
  );
  for (const [idShort] of Object.entries(propertyContracts)) {
    assert.notEqual(elements[idShort].semanticId.keys[0].value, '0173-1#01-AKL503#020');
  }
});

test('unknown commercial and physical values remain absent while controller manufacturer remains Siemens', () => {
  const knownValues = ['ManufacturerProductDesignation'];
  for (const idShort of Object.keys(propertyContracts).filter((item) => !knownValues.includes(item))) {
    assert.equal(Object.hasOwn(elements[idShort], 'value'), false, `${idShort} must not assert an unverified value`);
  }
  assert.deepEqual(elements.ManufacturerProductDesignation.value, [
    { language: 'en', text: 'Distribution/Conveyor Station' },
  ]);
  assert.equal(
    technicalData.submodelElements.find(({ idShort }) => idShort === 'ControllerManufacturer')?.value,
    'Siemens',
  );
  assert.doesNotMatch(JSON.stringify(digitalNameplate), /FIELD_CONFIRMATION_REQUIRED/);
});

test('candidate contains no ECLASS identifiers beyond the supplied class and property IRDIs', () => {
  const allowed = new Set([
    '0173-1#01-AKL503#020',
    ...Object.values(propertyContracts).map(([irdi]) => irdi),
  ]);
  const found = new Set(candidateRaw.toString('utf8').match(/0173-1#[0-9A-Z#-]+/g) || []);
  assert.deepEqual(found, allowed);
});

test('version catalog records the frozen candidate without making it operational or official', () => {
  const hash = crypto.createHash('sha256').update(candidateRaw).digest('hex');
  assert.equal(hash, CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.contentHash);
  assert.equal(CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.authorizationStatus, 'CANDIDATE');
  assert.equal(CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.operational, false);
  assert.equal(OFFICIAL_AAS_CATALOG['cpslai1-eclass-digital-nameplate-candidate'], undefined);
  assert.equal(
    VERSIONED_AAS_REFERENCE_CATALOG['cpslai1-eclass-digital-nameplate-candidate'],
    CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  );
});
