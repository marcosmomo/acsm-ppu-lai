import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createOfficialAasDocumentSource, OFFICIAL_AAS_CATALOG } from '../lib/evolution/officialAasCatalog.mjs';
import { createStack } from '../scripts/experiments/run-int-evo-8-dynamic-binding.mjs';
import { createConfiguredPlugEvolutionObserver } from '../lib/evolution/plugEvolutionObserver.mjs';

const projectRoot = path.resolve('.');
const aasRoot = path.join(projectRoot, 'cps-defs');
const experimentRoot = path.join(aasRoot, 'experiments', 'evolution-functional-v1-v3');
const manifestPath = path.join(experimentRoot, 'manifest.json');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const roots = new Set();
const tempRoot = (name) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), `acsm-7r-${name}-`));
  roots.add(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of roots) fs.rmSync(directory, { recursive: true, force: true });
  roots.clear();
});

// Deliberately test-scoped: no application route imports this selector, and it
// returns only a manifest-owned reference ID (never a client-supplied path/hash).
function createTestOnlyVersionSelector(manifest, references) {
  assert.equal(manifest.operational, false);
  assert.equal(manifest.scenarioType, 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY');
  return Object.freeze({
    select(cpsId, version) {
      const normalizedVersion = String(version || '').toLowerCase();
      const metadata = manifest.matrix.find((entry) => entry.cpsId === cpsId)?.versions?.[normalizedVersion];
      const reference = references[cpsId]?.[normalizedVersion];
      if (!metadata || !reference || reference.contentHash !== metadata.documentHash) {
        const error = new Error('Requested experimental AAS version is not explicitly authorized by this isolated test manifest.');
        error.code = 'TEST_AAS_VERSION_NOT_AUTHORIZED';
        throw error;
      }
      return reference.referenceId;
    },
  });
}

test('test-only selector binds each experimental V1/V2/V3 to a separate accepted Plug cycle', async () => {
  const observerFlagBefore = process.env.ACSM_EVOLUTION_OBSERVER_ENABLED;
  assert.notEqual(observerFlagBefore, 'true');
  assert.equal(createConfiguredPlugEvolutionObserver({}), null);
  const manifestBytes = fs.readFileSync(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  assert.equal(manifest.operational, false);

  const references = {};
  const experimentalCatalog = {};
  const protectedExperimental = new Map();
  for (const cps of manifest.matrix) {
    references[cps.cpsId] = {};
    for (const version of ['v1', 'v2', 'v3']) {
      const metadata = cps.versions[version];
      const filename = `experiments/evolution-functional-v1-v3/${metadata.filename}`;
      const bytes = fs.readFileSync(path.join(aasRoot, filename));
      assert.equal(sha256(bytes), metadata.documentHash);
      const referenceId = `test-only-${cps.cpsId}-${version}`;
      const reference = {
        referenceId,
        locator: filename,
        cpsId: cps.cpsId,
        aasId: metadata.aasId,
        assetId: metadata.assetId,
        contentHash: metadata.documentHash,
        version: metadata.version,
        revision: metadata.revision,
        sourceId: 'isolated-7r-test-manifest',
        sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT',
        operational: false,
      };
      references[cps.cpsId][version] = reference;
      experimentalCatalog[referenceId] = reference;
      protectedExperimental.set(path.join(aasRoot, filename), metadata.documentHash);
      assert.equal(Object.hasOwn(OFFICIAL_AAS_CATALOG, referenceId), false);
    }
  }
  const selectVersion = createTestOnlyVersionSelector(manifest, references);
  assert.throws(() => selectVersion.select('cpslai1', 'v4'), { code: 'TEST_AAS_VERSION_NOT_AUTHORIZED' });

  const operationalSource = createOfficialAasDocumentSource({ rootDir: aasRoot });
  await assert.rejects(operationalSource.resolve({ referenceId: selectVersion.select('cpslai1', 'v1') }), {
    code: 'AAS_REFERENCE_NOT_AUTHORIZED',
  });

  const officialFiles = [path.join(projectRoot, 'lib/evolution/officialAasCatalog.mjs')];
  for (const entry of Object.values(OFFICIAL_AAS_CATALOG)) officialFiles.push(path.join(aasRoot, entry.locator));
  const protectedOfficial = new Map(officialFiles.map((file) => [file, sha256(fs.readFileSync(file))]));
  const expectedStatuses = ['BASELINE', 'CHANGED', 'CHANGED'];
  const expectedDifferences = [[], ['ADDED'], ['REMOVED']];

  for (const cps of manifest.matrix) {
    const stack = createStack(tempRoot(cps.cpsId), {
      catalogOverride: experimentalCatalog,
      initialStateByCps: { [cps.cpsId]: 'idle' },
    });
    const acceptedResults = [];
    for (const [index, version] of ['v1', 'v2', 'v3'].entries()) {
      const referenceId = selectVersion.select(cps.cpsId, version);
      const accepted = await stack.composition.acceptPlug({
        cpsId: cps.cpsId,
        plugEventId: `7r-${cps.cpsId}-${version}-event`,
        aasReferenceId: referenceId,
      });
      acceptedResults.push(accepted);
      assert.equal(accepted.evolution.status, expectedStatuses[index]);
      assert.deepEqual(accepted.evolution.differences.map((item) => item.type), expectedDifferences[index]);
      assert.equal(accepted.plug.governanceStatus, 'PENDING_APPROVAL');
      const profile = stack.repository.read().document.profileVersions[cps.cpsId].at(-1);
      assert.equal(profile.status, 'PENDING_APPROVAL');
      assert.equal(profile.profileId, accepted.binding.profileId);
      const frozen = stack.repository.read().document.plugCycles[accepted.binding.plugCycleId].aasReference;
      const metadata = cps.versions[version];
      assert.deepEqual({
        cpsId: frozen.cpsId,
        plugCycleId: frozen.plugCycleId,
        plugEventId: frozen.plugEventId,
        profileId: frozen.profileId,
        referenceId: frozen.referenceId,
        contentHash: frozen.contentHash,
        sourceType: frozen.sourceType,
      }, {
        cpsId: cps.cpsId,
        plugCycleId: accepted.binding.plugCycleId,
        plugEventId: accepted.binding.plugEventId,
        profileId: accepted.binding.profileId,
        referenceId,
        contentHash: metadata.documentHash,
        sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT',
      });
      assert.equal(frozen.version, metadata.version);
      assert.equal(frozen.revision, metadata.revision);
      assert.equal(stack.repository.read().document.plugCycles[accepted.binding.plugCycleId].identityHash.length, 64);
      assert.equal(accepted.binding.contentHash, metadata.documentHash);
      assert.equal(accepted.projection.aas.contentHash, metadata.documentHash);

      const retry = await stack.composition.acceptPlug({
        cpsId: cps.cpsId,
        plugEventId: accepted.binding.plugEventId,
        aasReferenceId: referenceId,
      });
      assert.equal(retry.binding.plugCycleId, accepted.binding.plugCycleId);
      assert.equal(retry.binding.profileId, accepted.binding.profileId);
      assert.equal(retry.binding.contentHash, metadata.documentHash);
      if (index < 2) await stack.composition.unplug(accepted.binding);
    }
    assert.equal(new Set(acceptedResults.map((item) => item.binding.plugCycleId)).size, 3);
    assert.equal(new Set(acceptedResults.map((item) => item.binding.profileId)).size, 3);
    const store = await stack.evolutionStore.inspect();
    assert.equal(Object.keys(store.snapshots).length, 3);
    assert.equal(Object.keys(store.comparisons).length, 3);
    for (const item of acceptedResults) {
      assert.equal(item.evolution.profileId, item.binding.profileId);
      assert.equal(item.evolution.plugCycleId, item.binding.plugCycleId);
      const snapshot = store.snapshots[item.evolution.snapshotId];
      assert.equal(snapshot.aasReference.sourceType, 'EXPERIMENTAL_STATIC_DOCUMENT');
      assert.equal(snapshot.aasReference.operational, false);
      assert.equal(snapshot.aasReference.version, item.binding.aasVersion);
      assert.equal(snapshot.aasReference.revision, item.binding.aasRevision);
    }
  }

  for (const [file, expectedHash] of protectedOfficial) assert.equal(sha256(fs.readFileSync(file)), expectedHash);
  for (const [file, expectedHash] of protectedExperimental) assert.equal(sha256(fs.readFileSync(file)), expectedHash);
  assert.equal(sha256(fs.readFileSync(manifestPath)), sha256(manifestBytes));
  assert.equal(process.env.ACSM_EVOLUTION_OBSERVER_ENABLED, observerFlagBefore);
});
