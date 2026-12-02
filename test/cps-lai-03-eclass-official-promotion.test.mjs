import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI3_OFFICIAL_AAS_REFERENCE,
  CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE,
  HISTORICAL_OFFICIAL_AAS_REFERENCES,
  createOfficialAasDocumentSource,
} from '../lib/evolution/officialAasCatalog.mjs';
import { resolveOfficialAasSemanticMetadata } from '../lib/acsm/officialAasSemanticMetadata.mjs';
import { prepareResourcePublication } from '../lib/acsm/dataResourcePublication.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const rootDir = path.resolve('cps-defs');
const read = (reference) => {
  const bytes = fs.readFileSync(path.join(rootDir, reference.locator));
  return { bytes, document: JSON.parse(bytes.toString('utf8')) };
};
const promoted = read(CPSLAI3_OFFICIAL_AAS_REFERENCE);
const candidate = read(CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE);
const previous = read(CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE);
const shell = promoted.document.assetAdministrationShells[0];
const nameplate = promoted.document.submodels.find(({ idShort }) => idShort === 'DigitalNameplate');
const elements = Object.fromEntries(nameplate.submodelElements.map((element) => [element.idShort, element]));

test('CPS-LAI-03 revision 1.3 is active while prior official and candidate remain frozen', async () => {
  assert.equal(ACTIVE_OFFICIAL_AAS_REFERENCES.cpslai3, CPSLAI3_OFFICIAL_AAS_REFERENCE);
  assert.ok(HISTORICAL_OFFICIAL_AAS_REFERENCES.includes(CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE));
  assert.equal(crypto.createHash('sha256').update(promoted.bytes).digest('hex'), CPSLAI3_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.equal(crypto.createHash('sha256').update(candidate.bytes).digest('hex'), CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE.contentHash);
  assert.equal(crypto.createHash('sha256').update(previous.bytes).digest('hex'), CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE.contentHash);
  const resolved = await createOfficialAasDocumentSource({ rootDir }).resolve(CPSLAI3_OFFICIAL_AAS_REFERENCE);
  assert.equal(resolved.contentHash, CPSLAI3_OFFICIAL_AAS_REFERENCE.contentHash);
  assert.equal(resolved.administration.version, '1');
  assert.equal(resolved.administration.revision, '3');
});

test('promotion preserves identity, all 14 submodels, and functional contracts', () => {
  const candidateShell = candidate.document.assetAdministrationShells[0];
  assert.equal(shell.id, candidateShell.id);
  assert.equal(shell.assetInformation.globalAssetId, candidateShell.assetInformation.globalAssetId);
  assert.deepEqual(shell.submodels, candidateShell.submodels);
  assert.equal(promoted.document.submodels.length, 14);
  assert.deepEqual(promoted.document.submodels.map(({ id }) => id), candidate.document.submodels.map(({ id }) => id));
  const before = buildFunctionalSnapshot(candidate.document);
  const after = buildFunctionalSnapshot(promoted.document);
  assert.equal(after.functionalHash, before.functionalHash);
  assert.deepEqual(after.declarations, before.declarations);
});

test('researcher approval is recorded only for the experimental functional class', () => {
  const classification = elements.ECLASSClassificationClassIRDI;
  const qualifier = (type) => classification.qualifiers.find((item) => item.type === type)?.value;
  assert.equal(classification.value, '0173-1#01-AKL719#020');
  assert.equal(elements.ECLASSClassificationClassCode.value, '36190990');
  assert.equal(elements.ECLASSClassificationClassName.value, 'Sorter (solid matter, unspecified)');
  assert.equal(elements.ECLASSReleaseTarget.value, '16.0');
  assert.equal(qualifier('ValidationStatus'), 'HUMAN_APPROVED');
  assert.equal(qualifier('ApprovalAuthority'), 'RESEARCHER');
  assert.equal(qualifier('ApprovalScope'), 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY');
  assert.equal(qualifier('ApprovalDate'), '2026-12-01');
});

test('Data Publication retrieves approved semantics for all three active official AAS documents', async () => {
  const expected = {
    cpslai1: '0173-1#01-AKL503#020',
    cpslai2: '0173-1#01-ACK224#019',
    cpslai3: '0173-1#01-AKL719#020',
  };
  for (const [cpsId, irdi] of Object.entries(expected)) {
    const metadata = await resolveOfficialAasSemanticMetadata(cpsId, { rootDir });
    assert.equal(metadata.publicationEligible, true);
    assert.equal(metadata.eclassIrdi, irdi);
    assert.equal(metadata.semanticMetadataSource, 'Official AAS');
    assert.equal(metadata.validationStatus, 'HUMAN_APPROVED');
    assert.equal(metadata.approvalScope, 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY');
  }
  const metadata = await resolveOfficialAasSemanticMetadata('cpslai3', { rootDir });
  assert.equal(metadata.classificationCode, '36190990');
  assert.equal(metadata.classificationName, 'Sorter (solid matter, unspecified)');
  assert.equal(metadata.eclassRelease, '16.0');
  assert.equal(`${metadata.aasVersion}.${metadata.aasRevision}`, '1.3');
  const plan = prepareResourcePublication({
    providerId: 'cpslai3', resourceIds: ['operational'], federationName: 'IFSC',
    sidecarEndpoint: 'https://semantic-test.trycloudflare.com', semanticMetadata: metadata,
  });
  assert.equal(plan.registrationPayload.eclassIrdi, '0173-1#01-AKL719#020');
});
