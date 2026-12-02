import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { AasArchive } from '../lib/evolution/aasArchive.mjs';
import { coordinateAcceptedPlugEvolution } from '../lib/evolution/evolutionCoordinator.mjs';
import { createExperimentalReturnEvolutionAdapter } from '../lib/evolution/experimentalReturnEvolution.mjs';
import { createEvolutionCycleQuery } from '../lib/evolution/evolutionCycleQuery.mjs';
import { EvolutionStore } from '../lib/evolution/evolutionStore.mjs';
import { createConfinedAasFileReader, createVerifiableAasDocumentSource } from '../lib/evolution/verifiableAasDocumentSource.mjs';
import { OFFICIAL_AAS_CATALOG } from '../lib/evolution/officialAasCatalog.mjs';

const root = path.resolve('.');
const experimentRoot = path.join(root, 'cps-defs', 'experiments', 'evolution-functional-v1-v3');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const tempRoots = new Set();
const makeTempRoot = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-evolution-7q-'));
  tempRoots.add(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of tempRoots) fs.rmSync(directory, { recursive: true, force: true });
  tempRoots.clear();
});

test('integrated V1/V2/V3 Evolution stays isolated, correlated and read-only', async () => {
  const observerFlagBefore = process.env.ACSM_EVOLUTION_OBSERVER_ENABLED;
  assert.notEqual(observerFlagBefore, 'true');
  const manifestBytes = fs.readFileSync(path.join(experimentRoot, 'manifest.json'));
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  assert.equal(manifest.operational, false);
  assert.equal(manifest.physicalImplementationEvidence, false);

  const officialCatalogPath = path.join(root, 'lib', 'evolution', 'officialAasCatalog.mjs');
  const protectedFiles = [officialCatalogPath];
  for (const entry of Object.values(OFFICIAL_AAS_CATALOG)) protectedFiles.push(path.resolve(root, 'cps-defs', entry.locator));
  const protectedHashes = new Map(protectedFiles.map((file) => [file, sha256(fs.readFileSync(file))]));
  const experimentHashes = new Map();
  const references = {};
  for (const cps of manifest.matrix) {
    references[cps.cpsId] = {};
    for (const version of ['v1', 'v2', 'v3']) {
      const metadata = cps.versions[version];
      const bytes = fs.readFileSync(path.join(experimentRoot, metadata.filename));
      assert.equal(sha256(bytes), metadata.documentHash, `${metadata.filename} manifest hash`);
      experimentHashes.set(path.join(experimentRoot, metadata.filename), sha256(bytes));
      const referenceId = `test-only-${cps.cpsId}-${version}`;
      assert.equal(Object.hasOwn(OFFICIAL_AAS_CATALOG, referenceId), false);
      references[cps.cpsId][version] = {
        referenceId,
        cpsId: cps.cpsId,
        aasId: metadata.aasId,
        assetId: metadata.assetId,
        contentHash: metadata.documentHash,
        version: metadata.version,
        revision: metadata.revision,
        locator: metadata.filename,
        sourceId: 'isolated-v1-v3-test-only',
        sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT',
        operational: false,
      };
    }
  }

  const temporary = makeTempRoot();
  const store = new EvolutionStore({ filePath: path.join(temporary, 'evolution-store', 'store.json') });
  const archive = new AasArchive({ rootDir: path.join(temporary, 'aas-archive') });
  const catalog = Object.fromEntries(Object.values(references).flatMap((versions) => Object.values(versions))
    .map((reference) => [reference.referenceId, reference]));
  const baseSource = createVerifiableAasDocumentSource({
    catalog,
    source: createConfinedAasFileReader({ rootDir: experimentRoot }),
    archive,
    sourceId: 'isolated-v1-v3-test-only',
  });
  const verifiedSource = {
    async resolve(request, options) {
      const projection = await baseSource.resolve(request, options);
      const reference = references[projection.cpsId][Object.keys(references[projection.cpsId])
        .find((version) => references[projection.cpsId][version].referenceId === projection.referenceId)];
      const bytes = fs.readFileSync(path.join(experimentRoot, reference.locator));
      return {
        ...projection,
        document: JSON.parse(bytes.toString('utf8')),
        identity: {
          cpsId: projection.cpsId, aasReferenceId: projection.referenceId,
          aasId: projection.aasId, assetId: projection.assetId,
          version: projection.administration.version, revision: projection.administration.revision,
        },
        integrity: { contentHash: projection.contentHash },
        resolvedReference: { referenceId: projection.referenceId, contentHash: projection.contentHash },
        provenance: {
          sourceId: projection.sourceId, sourceType: projection.sourceType,
          operational: false, sourceRevision: projection.administration.revision,
        },
        resolverVersion: projection.sourceVersion,
        evidenceScope: 'EXPERIMENTAL_DECLARATION_ONLY',
        resolvedAt: '2026-01-01T00:00:00.000Z',
      };
    },
  };
  const records = new Map();
  const results = [];

  for (const cps of manifest.matrix) {
    for (const [index, version] of ['v1', 'v2', 'v3'].entries()) {
      const metadata = cps.versions[version];
      const reference = references[cps.cpsId][version];
      const identity = {
        cpsId: cps.cpsId,
        plugCycleId: `${cps.cpsId}-${version}-test-cycle`,
        plugEventId: `${cps.cpsId}-${version}-test-event`,
        profileId: `${cps.cpsId}-${version}-test-profile`,
      };
      const resolvedAas = await verifiedSource.resolve({ referenceId: reference.referenceId, cpsId: cps.cpsId, aasId: metadata.aasId, assetId: metadata.assetId, contentHash: metadata.documentHash });
      const result = await coordinateAcceptedPlugEvolution({
        ...identity,
        plugAccepted: true,
        store,
        resolvedAas,
        capturedAt: new Date(Date.UTC(2026, 0, 1, 0, index + 1)),
        provenance: { scenario: manifest.scenarioType, physicalStateInferred: false },
      });
      results.push({ cpsId: cps.cpsId, version, identity, reference, result, metadata });
      const cycle = {
        ...identity,
        governanceProfileId: identity.profileId,
        state: 'ACTIVE',
        checkpoints: { lifecycleTransitioned: true },
        activationEvidence: { source: 'SYNTHETIC_TEST_ONLY' },
        aasReference: {
          referenceId: reference.referenceId, aasId: metadata.aasId, assetId: metadata.assetId,
          contentHash: metadata.documentHash, sourceId: reference.sourceId, sourceType: reference.sourceType,
          version: metadata.version, revision: metadata.revision,
        },
        identity: { functionalHash: result.functionalHash },
      };
      const profile = { ...identity, status: 'PENDING_APPROVAL' };
      records.set(`${identity.cpsId}|${identity.plugCycleId}`, { cycle, profile });
    }
  }

  assert.deepEqual(results.map(({ result }) => result.status), [
    'BASELINE', 'CHANGED', 'CHANGED', 'BASELINE', 'CHANGED', 'CHANGED', 'BASELINE', 'CHANGED', 'CHANGED',
  ]);
  assert.deepEqual(results.map(({ result }) => result.differences.map((item) => item.type)), [
    [], ['ADDED'], ['REMOVED'], [], ['ADDED'], ['REMOVED'], [], ['ADDED'], ['REMOVED'],
  ]);

  const governanceBytes = Buffer.from(JSON.stringify([...records.values()], null, 2));
  const syntheticGovernancePath = path.join(temporary, 'synthetic-governance-records.json');
  fs.writeFileSync(syntheticGovernancePath, governanceBytes);
  const governanceHashBeforeReads = sha256(fs.readFileSync(syntheticGovernancePath));
  const cycleProvider = { readCycle: async ({ cpsId, plugCycleId }) => records.get(`${cpsId}|${plugCycleId}`) || null };
  const query = createEvolutionCycleQuery({
    cycleProvider,
    aasSource: verifiedSource,
    evolutionProvider: store,
    allowExperimentalSources: true,
  });
  const storeBytesBeforeQueries = fs.readFileSync(store.filePath);
  const archiveFilesBeforeQueries = fs.readdirSync(path.join(temporary, 'aas-archive'), { recursive: true }).sort();
  const projections = [];
  for (const item of results) {
    const projection = await query.query({ ...item.identity, expectedIdentity: item.identity });
    projections.push(projection);
    assert.equal(projection.status, 'CORRELATED');
    assert.equal(projection.evolutionStatus, item.result.status);
    assert.deepEqual(projection.identity, item.identity);
    assert.equal(projection.aas.contentHash, item.metadata.documentHash);
    assert.deepEqual(projection.evolution.differences.map((difference) => difference.type), item.result.differences.map((difference) => difference.type));
  }
  assert.deepEqual(fs.readFileSync(store.filePath), storeBytesBeforeQueries, 'read-only queries must not write Evolution Store');
  assert.deepEqual(fs.readdirSync(path.join(temporary, 'aas-archive'), { recursive: true }).sort(), archiveFilesBeforeQueries,
    'read-only queries must not write AAS archive');

  const storeDocument = await store.inspect();
  assert.equal(Object.keys(storeDocument.snapshots).length, 9);
  assert.equal(Object.keys(storeDocument.comparisons).length, 9);
  assert.equal(Object.keys(storeDocument.identityIndex).length, 9);
  for (const item of results) {
    const indexed = Object.values(storeDocument.identityIndex).find((entry) => entry.plugCycleId === item.identity.plugCycleId);
    const snapshot = storeDocument.snapshots[indexed.snapshotId];
    const comparison = storeDocument.comparisons[indexed.comparisonId];
    assert.deepEqual([indexed.cpsId, indexed.plugCycleId, indexed.plugEventId, indexed.profileId],
      [item.identity.cpsId, item.identity.plugCycleId, item.identity.plugEventId, item.identity.profileId]);
    assert.equal(snapshot.profileId, item.identity.profileId);
    assert.equal(comparison.profileId, item.identity.profileId);
    assert.equal(snapshot.aasReference.contentHash, item.metadata.documentHash);
    assert.equal(snapshot.aasReference.archiveContentHash, item.metadata.documentHash);
    assert.deepEqual(await archive.getByHash(item.metadata.documentHash), fs.readFileSync(path.join(experimentRoot, item.metadata.filename)));
  }
  for (const cps of manifest.matrix) {
    const baseline = await store.getAcceptedBaseline(cps.cpsId);
    const last = results.find((item) => item.cpsId === cps.cpsId && item.version === 'v3');
    assert.equal(baseline.pointer.plugCycleId, last.identity.plugCycleId);
    assert.equal(baseline.pointer.profileId, last.identity.profileId);
  }

  const retry = results[1];
  const retryAas = await verifiedSource.resolve({ referenceId: retry.reference.referenceId, cpsId: retry.cpsId, aasId: retry.metadata.aasId, assetId: retry.metadata.assetId, contentHash: retry.metadata.documentHash });
  const duplicate = await coordinateAcceptedPlugEvolution({
    ...retry.identity, plugAccepted: true, store, resolvedAas: retryAas,
    capturedAt: '2026-01-01T00:00:01.000Z',
    provenance: { scenario: manifest.scenarioType, physicalStateInferred: false },
  });
  assert.equal(duplicate.duplicate, true);
  assert.equal(Object.keys((await store.inspect()).snapshots).length, 9);

  const conflictInput = {
    cpsId: retry.cpsId, plugEventId: retry.identity.plugEventId, plugCycleId: retry.identity.plugCycleId,
    profileId: retry.identity.profileId, snapshot: storeDocument.snapshots[retry.result.snapshotId].snapshot,
    provenance: { scenario: manifest.scenarioType, physicalStateInferred: false },
    aasReference: { ...storeDocument.snapshots[retry.result.snapshotId].aasReference, contentHash: 'f'.repeat(64) },
  };
  await assert.rejects(store.recordCapture(conflictInput), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  await assert.rejects(store.recordCapture({ ...conflictInput, profileId: `${retry.identity.profileId}-wrong`, aasReference: storeDocument.snapshots[retry.result.snapshotId].aasReference }), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  await assert.rejects(store.recordCapture({ ...conflictInput, plugEventId: `${retry.identity.plugEventId}-wrong`, aasReference: storeDocument.snapshots[retry.result.snapshotId].aasReference }), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  await assert.rejects(store.recordCapture({ ...conflictInput, plugCycleId: `${retry.identity.plugCycleId}-wrong`, aasReference: storeDocument.snapshots[retry.result.snapshotId].aasReference }), { code: 'EVOLUTION_IDENTITY_CONFLICT' });

  const wrongExpected = await query.query({ ...retry.identity, expectedIdentity: { ...retry.identity, profileId: 'wrong-profile' } });
  assert.equal(wrongExpected.status, 'CONFLICT');
  const wrongFrozenRecords = new Map(records);
  const wrongCycleEntry = records.get(`${retry.cpsId}|${retry.identity.plugCycleId}`);
  wrongFrozenRecords.set(`${retry.cpsId}|${retry.identity.plugCycleId}`, {
    ...wrongCycleEntry,
    cycle: { ...wrongCycleEntry.cycle, aasReference: { ...wrongCycleEntry.cycle.aasReference, contentHash: 'f'.repeat(64) } },
  });
  const wrongHashQuery = createEvolutionCycleQuery({
    cycleProvider: { readCycle: async ({ cpsId, plugCycleId }) => wrongFrozenRecords.get(`${cpsId}|${plugCycleId}`) || null },
    aasSource: verifiedSource, evolutionProvider: store, allowExperimentalSources: true,
  });
  assert.equal((await wrongHashQuery.query(retry.identity)).status, 'CONFLICT');

  const failedIdentity = { cpsId: 'cpslai1', plugEventId: 'failed-event', plugCycleId: 'failed-cycle', profileId: 'failed-profile' };
  const failedBase = results[0];
  const failedCycle = {
    ...failedIdentity, governanceProfileId: failedIdentity.profileId, state: 'ACTIVE',
    checkpoints: { lifecycleTransitioned: true }, activationEvidence: { source: 'SYNTHETIC_TEST_ONLY' },
    aasReference: failedBase.reference,
  };
  records.set(`${failedIdentity.cpsId}|${failedIdentity.plugCycleId}`, {
    cycle: failedCycle, profile: { ...failedIdentity, status: 'PENDING_APPROVAL' },
  });
  await store.recordObserverFailure({ ...failedIdentity, stage: 'ISOLATED_TEST', error: Object.assign(new Error('isolated failure'), { code: 'ISOLATED_TEST_FAILURE' }) });
  const failedProjection = await query.query(failedIdentity);
  assert.equal(failedProjection.evolutionStatus, 'FAILED');
  assert.equal(failedProjection.evolution.status, 'FAILED');

  assert.equal(sha256(fs.readFileSync(syntheticGovernancePath)), governanceHashBeforeReads);
  assert.deepEqual(fs.readFileSync(syntheticGovernancePath), governanceBytes);
  for (const [file, expectedHash] of protectedHashes) assert.equal(sha256(fs.readFileSync(file)), expectedHash, `protected file changed: ${file}`);
  for (const [file, expectedHash] of experimentHashes) assert.equal(sha256(fs.readFileSync(file)), expectedHash, `experiment changed: ${file}`);
  assert.equal(process.env.ACSM_EVOLUTION_OBSERVER_ENABLED, observerFlagBefore);
  assert.equal(projections.length, 9);

  // Return path: each CPS keeps one Plug cycle/profile while V2/V3 attach to
  // separately verified, completed synthetic Return events in a second Store.
  const returnStore = new EvolutionStore({ filePath: path.join(temporary, 'return-evolution-store', 'store.json') });
  for (const [cpsIndex, cps] of manifest.matrix.entries()) {
    const identity = {
      cpsId: cps.cpsId,
      plugCycleId: `${cps.cpsId}-return-cycle`,
      plugEventId: `${cps.cpsId}-originating-plug`,
      profileId: `${cps.cpsId}-same-governance-profile`,
    };
    const resolveVersion = async (version) => {
      const metadata = cps.versions[version];
      const reference = references[cps.cpsId][version];
      return verifiedSource.resolve({ referenceId: reference.referenceId, cpsId: cps.cpsId,
        aasId: metadata.aasId, assetId: metadata.assetId, contentHash: metadata.documentHash });
    };
    const v1 = await resolveVersion('v1');
    assert.equal((await coordinateAcceptedPlugEvolution({
      ...identity, plugAccepted: true, store: returnStore, resolvedAas: v1,
      provenance: { scenario: manifest.scenarioType, physicalStateInferred: false },
    })).status, 'BASELINE');

    const verifiedEvents = new Map();
    const adapter = createExperimentalReturnEvolutionAdapter({
      manifest, store: returnStore, localDemoEnabled: true, nodeEnv: 'development', observerEnabled: 'false',
      resolveExperimentalAas: ({ aasVersion }) => resolveVersion(aasVersion),
      readCompletedReturnEvent: async ({ eventId, cpsId, plugCycleId, profileId }) => {
        const event = verifiedEvents.get(eventId) || null;
        return event && event.cpsId === cpsId && event.plugCycleId === plugCycleId && event.profileId === profileId ? event : null;
      },
      verifyReturnEvent: async (event) => verifiedEvents.get(event.eventId)?.transitionId === event.transitionId,
    });
    const returnResults = [];
    for (const [index, version] of ['v2', 'v3'].entries()) {
      const event = {
        eventId: `${cps.cpsId}-return-completed-${index + 1}`, operation: 'RETURN', result: 'COMPLETED',
        transitionId: `${cps.cpsId}-return-transition-${index + 1}`,
        cpsId: cps.cpsId, plugCycleId: identity.plugCycleId, profileId: identity.profileId,
      };
      verifiedEvents.set(event.eventId, event);
      returnResults.push(await adapter.observe({
        ...identity, originatingPlugEventId: identity.plugEventId,
        returnEventId: event.eventId, aasVersion: version,
      }));
    }
    assert.deepEqual(returnResults.map((result) => result.status), ['CHANGED', 'CHANGED']);
    assert.deepEqual(returnResults.map((result) => result.differences.map((change) => change.type)), [['ADDED'], ['REMOVED']]);
    assert.equal(returnResults[0].plugCycleId, identity.plugCycleId);
    assert.equal(returnResults[1].profileId, identity.profileId);
    assert.notEqual(returnResults[0].evolutionEventId, returnResults[1].evolutionEventId);
    assert.equal(Object.keys((await returnStore.inspect()).snapshots).length, 3 * (cpsIndex + 1));
  }
  assert.equal(process.env.ACSM_EVOLUTION_OBSERVER_ENABLED, observerFlagBefore);
});
