import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  CPSLAI1_OFFICIAL_AAS_REFERENCE,
  CPSLAI2_OFFICIAL_AAS_REFERENCE,
  CPSLAI3_OFFICIAL_AAS_REFERENCE,
} from '../lib/evolution/officialAasCatalog.mjs';
import { compareFunctionalSnapshots } from '../lib/evolution/functionalComparator.mjs';
import { buildFunctionalSnapshot, stableStringify } from '../lib/evolution/functionalNormalizer.mjs';

const projectRoot = path.resolve('.');
const aasRoot = path.join(projectRoot, 'cps-defs');
const experimentRoot = path.join(aasRoot, 'experiments', 'evolution-functional-v1-v3');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const serviceSignature = (snapshot) => stableStringify(snapshot.declarations.filter((item) => item.kind === 'SERVICE'));

test('nine isolated experimental AAS preserve identity and produce only intended differences', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(experimentRoot, 'manifest.json'), 'utf8'));
  assert.equal(manifest.operational, false);
  assert.equal(manifest.physicalImplementationEvidence, false);
  assert.equal(manifest.scenarioType, 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY');

  const references = [CPSLAI1_OFFICIAL_AAS_REFERENCE, CPSLAI2_OFFICIAL_AAS_REFERENCE, CPSLAI3_OFFICIAL_AAS_REFERENCE];
  assert.equal(manifest.matrix.length, 3);
  for (const reference of references) {
    const matrix = manifest.matrix.find((item) => item.cpsId === reference.cpsId);
    assert.ok(matrix);
    assert.equal(matrix.authorizedDocumentHash, reference.contentHash);
    assert.equal(matrix.versions.v1.capabilityCount + 1, matrix.versions.v2.capabilityCount);
    assert.equal(matrix.versions.v2.capabilityCount - 1, matrix.versions.v3.capabilityCount);
    assert.deepEqual(matrix.comparisons, {
      v1Baseline: { status: 'BASELINE', differences: [] },
      v1ToV2: { status: 'CHANGED', differences: ['ADDED'] },
      v2ToV3: { status: 'CHANGED', differences: ['REMOVED'] },
    });

    const snapshots = {};
    const documents = {};
    for (const version of ['v1', 'v2', 'v3']) {
      const metadata = matrix.versions[version];
      const bytes = fs.readFileSync(path.join(experimentRoot, metadata.filename));
      assert.equal(digest(bytes), metadata.documentHash);
      const document = JSON.parse(bytes.toString('utf8'));
      const shell = document.assetAdministrationShells[0];
      assert.equal(shell.id, reference.aasId);
      assert.equal(shell.assetInformation.globalAssetId, reference.assetId);
      assert.equal(shell.administration.version, '1');
      assert.equal(shell.administration.revision, String(['v1', 'v2', 'v3'].indexOf(version) + 1));
      assert.match(shell.description.map((item) => item.text).join(' '), /EXPERIMENTAL DECLARATION SCENARIO/);
      documents[version] = document;
      snapshots[version] = buildFunctionalSnapshot(document);
      assert.equal(snapshots[version].functionalHash, metadata.functionalHash);
      assert.equal(snapshots[version].completeness, metadata.completeness);
    }

    const official = JSON.parse(fs.readFileSync(path.join(aasRoot, reference.locator), 'utf8'));
    const officialSnapshot = buildFunctionalSnapshot(official);
    assert.equal(snapshots.v1.functionalHash, officialSnapshot.functionalHash);
    assert.equal(serviceSignature(snapshots.v1), serviceSignature(snapshots.v2));
    assert.equal(serviceSignature(snapshots.v1), serviceSignature(snapshots.v3));

    const v1ToV2 = compareFunctionalSnapshots(snapshots.v1, snapshots.v2);
    const v2ToV3 = compareFunctionalSnapshots(snapshots.v2, snapshots.v3);
    assert.deepEqual(v1ToV2.differences.map((item) => item.type), ['ADDED']);
    assert.equal(v1ToV2.differences[0].current.name, 'ScenarioDeclaredCapability');
    assert.equal(v1ToV2.differences[0].current.evidence.level, 'DECLARED_ONLY');
    assert.deepEqual(v2ToV3.differences.map((item) => item.type), ['REMOVED']);
    assert.equal(v2ToV3.ambiguities.length, 0);
    assert.equal(documents.v1.submodels.find((item) => item.idShort === 'Services').submodelElements.length,
      documents.v2.submodels.find((item) => item.idShort === 'Services').submodelElements.length);
  }
});
