import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CPSLAI1_OFFICIAL_AAS_REFERENCE,
  CPSLAI2_OFFICIAL_AAS_REFERENCE,
  CPSLAI3_OFFICIAL_AAS_REFERENCE,
} from '../../lib/evolution/officialAasCatalog.mjs';
import { compareFunctionalSnapshots } from '../../lib/evolution/functionalComparator.mjs';
import { buildFunctionalSnapshot, stableStringify } from '../../lib/evolution/functionalNormalizer.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const aasRoot = path.join(projectRoot, 'cps-defs');
const outputDir = path.join(aasRoot, 'experiments', 'evolution-functional-v1-v3');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const clone = (value) => structuredClone(value);
const configurations = [
  { reference: CPSLAI1_OFFICIAL_AAS_REFERENCE, removeCapabilityId: 'PieceSeparation' },
  { reference: CPSLAI2_OFFICIAL_AAS_REFERENCE, removeCapabilityId: 'Joining' },
  { reference: CPSLAI3_OFFICIAL_AAS_REFERENCE, removeCapabilityId: 'PieceClassification' },
];

function addExperimentNotice(shell, cpsId, version) {
  const notice = `EXPERIMENTAL DECLARATION SCENARIO ${version} for ${cpsId}; this document is not evidence of equipment modification or physical implementation.`;
  const description = Array.isArray(shell.description) ? shell.description : [];
  shell.description = [
    ...description,
    { language: 'en', text: notice },
    { language: 'pt-BR', text: `CENÁRIO EXPERIMENTAL DE DECLARAÇÃO ${version} para ${cpsId}; este documento não comprova alteração ou implementação física do equipamento.` },
  ];
}

function setVersion(document, revision, cpsId) {
  const shell = document.assetAdministrationShells[0];
  shell.administration = { ...(shell.administration || {}), version: '1', revision: String(revision) };
  addExperimentNotice(shell, cpsId, `V${revision}`);
}

function capabilityModel(document) {
  const submodel = document.submodels.find((item) => item.idShort === 'Capabilities');
  assert.ok(submodel, 'Capabilities submodel must exist');
  return submodel;
}

function serviceSignature(snapshot) {
  return stableStringify(snapshot.declarations.filter((item) => item.kind === 'SERVICE'));
}

function assertNoReferenceToRemovedElement(document, idShort) {
  const references = [];
  function visit(value) {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.keys) && value.keys.some((key) => key.value === idShort)) references.push(value);
    Object.values(value).forEach(visit);
  }
  visit(document);
  assert.equal(references.length, 0, `Removed capability ${idShort} must not be referenced elsewhere`);
}

function createVersionSet({ reference, removeCapabilityId }) {
  const officialPath = path.join(aasRoot, reference.locator);
  const officialBytes = fs.readFileSync(officialPath);
  assert.equal(hash(officialBytes), reference.contentHash, `${reference.cpsId} official bytes must match authorized hash`);
  const official = JSON.parse(officialBytes.toString('utf8'));
  const cpsId = reference.cpsId;
  const v1 = clone(official);
  const v2 = clone(official);
  const v3 = clone(official);
  [v1, v2, v3].forEach((document, index) => setVersion(document, index + 1, cpsId));

  const scenarioCapability = {
    modelType: 'Property',
    idShort: 'ScenarioDeclaredCapability',
    valueType: 'xs:string',
    value: `EXPERIMENTAL_DECLARATION_ONLY_${cpsId.toUpperCase()}`,
    description: [
      { language: 'en', text: 'Scenario-only functional declaration; not implemented or physically verified.' },
      { language: 'pt-BR', text: 'Declaração funcional exclusiva do cenário; não implementada nem verificada fisicamente.' },
    ],
  };
  capabilityModel(v2).submodelElements.push(clone(scenarioCapability));
  capabilityModel(v3).submodelElements.push(clone(scenarioCapability));

  const v3Capabilities = capabilityModel(v3);
  const removeIndex = v3Capabilities.submodelElements.findIndex((item) => item.idShort === removeCapabilityId);
  assert.notEqual(removeIndex, -1, `Original capability ${removeCapabilityId} must exist`);
  assertNoReferenceToRemovedElement(v3, removeCapabilityId);
  v3Capabilities.submodelElements.splice(removeIndex, 1);

  const documents = { v1, v2, v3 };
  const snapshots = Object.fromEntries(Object.entries(documents)
    .map(([version, document]) => [version, buildFunctionalSnapshot(document)]));
  for (const [version, snapshot] of Object.entries(snapshots)) {
    assert.notEqual(snapshot.completeness, 'INCOMPLETE', `${cpsId} ${version} must extract completely`);
    assert.equal(snapshot.source.aasId, reference.aasId);
    assert.equal(snapshot.source.assetId, reference.assetId);
  }

  const officialSnapshot = buildFunctionalSnapshot(official);
  assert.equal(snapshots.v1.functionalHash, officialSnapshot.functionalHash, `${cpsId} V1 functional declaration must match official`);
  assert.equal(serviceSignature(snapshots.v1), serviceSignature(snapshots.v2));
  assert.equal(serviceSignature(snapshots.v1), serviceSignature(snapshots.v3));

  const baseline = compareFunctionalSnapshots(null, snapshots.v1);
  const v1ToV2 = compareFunctionalSnapshots(snapshots.v1, snapshots.v2);
  const v2ToV3 = compareFunctionalSnapshots(snapshots.v2, snapshots.v3);
  assert.equal(baseline.status, 'BASELINE');
  assert.equal(v1ToV2.status, 'CHANGED');
  assert.deepEqual(v1ToV2.differences.map((item) => item.type), ['ADDED']);
  assert.equal(v1ToV2.differences[0].current.name, 'ScenarioDeclaredCapability');
  assert.equal(v1ToV2.differences[0].current.evidence.level, 'DECLARED_ONLY');
  assert.equal(v2ToV3.status, 'CHANGED');
  assert.deepEqual(v2ToV3.differences.map((item) => item.type), ['REMOVED']);
  assert.equal(v2ToV3.differences[0].before.source.idShort, removeCapabilityId);
  assert.equal(v2ToV3.ambiguities.length, 0);

  const manifest = {};
  for (const [version, document] of Object.entries(documents)) {
    const bytes = Buffer.from(`${JSON.stringify(document, null, 2)}\n`, 'utf8');
    const filename = `${cpsId}-${version.toUpperCase()}.json`;
    manifest[version] = {
      filename,
      aasId: reference.aasId,
      assetId: reference.assetId,
      version: document.assetAdministrationShells[0].administration.version,
      revision: document.assetAdministrationShells[0].administration.revision,
      documentHash: hash(bytes),
      functionalHash: snapshots[version].functionalHash,
      capabilityCount: snapshots[version].declarations.filter((item) => item.kind === 'CAPABILITY').length,
      serviceCount: snapshots[version].declarations.filter((item) => item.kind === 'SERVICE').length,
      completeness: snapshots[version].completeness,
    };
    documents[version] = bytes;
  }

  return {
    cpsId,
    authorizedReferenceId: reference.referenceId,
    authorizedDocumentHash: reference.contentHash,
    removedOriginalCapabilityInV3: removeCapabilityId,
    versions: manifest,
    comparisons: {
      v1Baseline: { status: baseline.status, differences: baseline.differences.map((item) => item.type) },
      v1ToV2: { status: v1ToV2.status, differences: v1ToV2.differences.map((item) => item.type) },
      v2ToV3: { status: v2ToV3.status, differences: v2ToV3.differences.map((item) => item.type) },
    },
    documents,
  };
}

if (fs.existsSync(outputDir)) {
  throw new Error(`Refusing to overwrite existing experiment directory: ${outputDir}`);
}

const results = configurations.map(createVersionSet);
fs.mkdirSync(outputDir, { recursive: true });
const matrix = results.map(({ documents, ...summary }) => summary);
for (const result of results) {
  for (const bytes of Object.values(result.documents)) {
    const filename = result.versions[Object.keys(result.documents).find((key) => result.versions[key].documentHash === hash(bytes))].filename;
    fs.writeFileSync(path.join(outputDir, filename), bytes, { flag: 'wx' });
  }
}
fs.writeFileSync(path.join(outputDir, 'manifest.json'), `${JSON.stringify({
  schemaVersion: 'acsm-evolution-experiment-manifest/1.0',
  scenarioType: 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY',
  operational: false,
  physicalImplementationEvidence: false,
  matrix,
}, null, 2)}\n`, { flag: 'wx' });

console.log(JSON.stringify(matrix, null, 2));
