import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { AasArchive } from '../lib/evolution/aasArchive.mjs';
import { coordinateAcceptedPlugEvolution, coordinateCompletedReturnEvolution } from '../lib/evolution/evolutionCoordinator.mjs';
import { createEvolutionCycleQuery } from '../lib/evolution/evolutionCycleQuery.mjs';
import { createOperationalEvolutionReadService } from '../lib/evolution/operationalEvolutionReadService.mjs';
import { EvolutionStore } from '../lib/evolution/evolutionStore.mjs';
import { createConfinedAasFileReader, createVerifiableAasDocumentSource } from '../lib/evolution/verifiableAasDocumentSource.mjs';
import { readEvolutionObserverEnabled } from '../lib/evolution/plugEvolutionObserver.mjs';
import { createExperimentalReturnEvolutionAdapter } from '../lib/evolution/experimentalReturnEvolution.mjs';

const root = path.resolve('.');
const experimentRoot = path.join(root, 'cps-defs', 'experiments', 'evolution-functional-v1-v3');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const roots = new Set();
const makeRoot = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-evolution-return-'));
  roots.add(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of roots) fs.rmSync(directory, { recursive: true, force: true });
  roots.clear();
});

test('experimental Return adapter refuses production and invalid experimental AAS selection', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(experimentRoot, 'manifest.json'), 'utf8'));
  const never = async () => { throw new Error('dependency must not be called'); };
  const production = createExperimentalReturnEvolutionAdapter({
    manifest, resolveExperimentalAas: never, readCompletedReturnEvent: never, verifyReturnEvent: never,
    store: {}, localDemoEnabled: true, nodeEnv: 'production', observerEnabled: 'false',
  });
  await assert.rejects(production.observe({}), { code: 'EXPERIMENTAL_RETURN_DISABLED' });
  const invalidVersion = createExperimentalReturnEvolutionAdapter({
    manifest, resolveExperimentalAas: never, readCompletedReturnEvent: never, verifyReturnEvent: never,
    store: {}, localDemoEnabled: true, nodeEnv: 'development', observerEnabled: 'false',
  });
  await assert.rejects(invalidVersion.observe({
    cpsId: 'cpslai1', plugCycleId: 'cycle', profileId: 'profile', originatingPlugEventId: 'plug',
    returnEventId: 'return', aasVersion: 'v1',
  }), { code: 'EXPERIMENTAL_RETURN_SELECTION_INVALID' });
});

test('one cycle supports verified V1 Plug baseline followed by Return V2 and V3 observations', async () => {
  const observerFlagBefore = process.env.ACSM_EVOLUTION_OBSERVER_ENABLED;
  assert.equal(readEvolutionObserverEnabled({}), false);
  assert.notEqual(observerFlagBefore, 'true');

  const manifestBytes = fs.readFileSync(path.join(experimentRoot, 'manifest.json'));
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const cps = manifest.matrix.find((entry) => entry.cpsId === 'cpslai1');
  const references = Object.fromEntries(['v1', 'v2', 'v3'].map((version) => {
    const metadata = cps.versions[version];
    const bytes = fs.readFileSync(path.join(experimentRoot, metadata.filename));
    assert.equal(digest(bytes), metadata.documentHash);
    return [version, {
      referenceId: `test-return-cpslai1-${version}`,
      locator: metadata.filename,
      cpsId: cps.cpsId,
      aasId: metadata.aasId,
      assetId: metadata.assetId,
      contentHash: metadata.documentHash,
      version: metadata.version,
      revision: metadata.revision,
      sourceId: 'isolated-return-test-only',
      sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT',
      operational: false,
    }];
  }));
  const archive = new AasArchive({ rootDir: path.join(makeRoot(), 'archive') });
  const storeRoot = makeRoot();
  const store = new EvolutionStore({ filePath: path.join(storeRoot, 'evolution-store.json') });
  const source = createVerifiableAasDocumentSource({
    catalog: Object.fromEntries(Object.values(references).map((entry) => [entry.referenceId, entry])),
    source: createConfinedAasFileReader({ rootDir: experimentRoot }),
    archive,
  });
  const resolve = async (version) => {
    const reference = references[version];
    const projection = await source.resolve({ referenceId: reference.referenceId, cpsId: cps.cpsId, aasId: reference.aasId,
      assetId: reference.assetId, contentHash: reference.contentHash });
    const bytes = fs.readFileSync(path.join(experimentRoot, reference.locator));
    return {
      ...projection,
      document: JSON.parse(bytes.toString('utf8')),
      identity: {
        cpsId: projection.cpsId, aasReferenceId: projection.referenceId, aasId: projection.aasId,
        assetId: projection.assetId, version: projection.administration.version, revision: projection.administration.revision,
      },
      integrity: { contentHash: projection.contentHash },
      resolvedReference: { referenceId: projection.referenceId, contentHash: projection.contentHash },
      provenance: { sourceId: projection.sourceId, sourceType: projection.sourceType, operational: false },
      evidenceScope: 'EXPERIMENTAL_DECLARATION_ONLY',
      resolverVersion: projection.sourceVersion,
      resolvedAt: '2026-01-01T00:00:00.000Z',
    };
  };

  const cycleIdentity = {
    cpsId: 'cpslai1', plugEventId: 'plug-origin-1', plugCycleId: 'same-cycle-1', profileId: 'same-profile-1',
  };
  const v1 = await resolve('v1');
  const baseline = await coordinateAcceptedPlugEvolution({
    ...cycleIdentity, plugAccepted: true, resolvedAas: v1, store,
    capturedAt: '2026-01-01T00:00:01.000Z',
    provenance: { scenario: manifest.scenarioType, physicalStateInferred: false },
  });
  assert.equal(baseline.status, 'BASELINE');
  assert.equal(baseline.plugAccepted, true);

  const verifiedEvents = new Map();
  const verifier = async (event) => verifiedEvents.get(event.eventId)?.transitionId === event.transitionId && event.result === 'COMPLETED';
  const returnAdapter = createExperimentalReturnEvolutionAdapter({
    manifest,
    localDemoEnabled: true,
    nodeEnv: 'development',
    observerEnabled: 'false',
    store,
    resolveExperimentalAas: ({ aasVersion }) => resolve(aasVersion),
    readCompletedReturnEvent: async ({ eventId, cpsId, plugCycleId, profileId }) => {
      const event = verifiedEvents.get(eventId)?.event || null;
      return event && event.cpsId === cpsId && event.plugCycleId === plugCycleId && event.profileId === profileId ? event : null;
    },
    verifyReturnEvent: verifier,
  });
  const returnObservation = async (version, ordinal) => {
    const event = {
      eventId: `return-completed-${ordinal}`,
      operation: 'RETURN',
      result: 'COMPLETED',
      transitionId: `return-transition-${ordinal}`,
      cpsId: cycleIdentity.cpsId,
      plugCycleId: cycleIdentity.plugCycleId,
      profileId: cycleIdentity.profileId,
    };
    verifiedEvents.set(event.eventId, { event, transitionId: event.transitionId });
    return returnAdapter.observe({
      ...cycleIdentity,
      originatingPlugEventId: cycleIdentity.plugEventId,
      returnEventId: event.eventId,
      aasVersion: version,
    });
  };
  const v2 = await returnObservation('v2', 1);
  const v3 = await returnObservation('v3', 2);
  assert.equal(v2.status, 'CHANGED');
  assert.deepEqual(v2.differences.map((item) => item.type), ['ADDED']);
  assert.equal(v2.plugAccepted, false);
  assert.equal(v2.observationAccepted, true);
  assert.equal(v3.status, 'CHANGED');
  assert.deepEqual(v3.differences.map((item) => item.type), ['REMOVED']);
  assert.equal(v3.plugCycleId, cycleIdentity.plugCycleId);
  assert.equal(v3.profileId, cycleIdentity.profileId);
  assert.notEqual(v2.evolutionEventId, v3.evolutionEventId);

  const cycles = new Map();
  const cycle = {
    ...cycleIdentity,
    governanceProfileId: cycleIdentity.profileId,
    state: 'ACTIVE',
    checkpoints: { lifecycleTransitioned: true },
    activationEvidence: { source: 'SYNTHETIC_TEST_ONLY' },
    aasReference: {
      referenceId: references.v1.referenceId,
      aasId: references.v1.aasId,
      assetId: references.v1.assetId,
      contentHash: references.v1.contentHash,
      sourceId: references.v1.sourceId,
      sourceType: references.v1.sourceType,
      version: references.v1.version,
      revision: references.v1.revision,
    },
    identity: { functionalHash: baseline.functionalHash },
  };
  cycles.set(`${cycleIdentity.cpsId}|${cycleIdentity.plugCycleId}`, {
    cycle,
    profile: { ...cycleIdentity, status: 'PENDING_APPROVAL' },
  });
  const query = createEvolutionCycleQuery({
    cycleProvider: { readCycle: async ({ cpsId: requestedCps, plugCycleId }) => cycles.get(`${requestedCps}|${plugCycleId}`) || null },
    aasSource: source,
    evolutionProvider: store,
    allowExperimentalSources: true,
  });
  const series = await query.query(cycleIdentity);
  assert.equal(series.bindingStatus, 'BOUND');
  assert.equal(series.evolutionStatus, 'CHANGED');
  assert.equal(series.aas.contentHash, references.v3.contentHash);
  assert.deepEqual(series.evolution.observations.map((item) => item.evolutionEventId), [cycleIdentity.plugEventId, v2.evolutionEventId, v3.evolutionEventId]);
  assert.deepEqual(series.evolution.observations.map((item) => item.observationSequence), [1, 2, 3]);
  const selectedV2 = await query.query({ ...cycleIdentity, evolutionEventId: v2.evolutionEventId });
  assert.equal(selectedV2.evolutionStatus, 'CHANGED');
  assert.equal(selectedV2.aas.contentHash, references.v2.contentHash);
  assert.deepEqual(selectedV2.evolution.differences.map((item) => item.type), ['ADDED']);

  const governancePath = path.join(storeRoot, 'governance.json');
  fs.writeFileSync(governancePath, JSON.stringify({ profileVersions: { [cycleIdentity.cpsId]: [{
    ...cycleIdentity, status: 'PENDING_APPROVAL', plugCycleStatus: 'ACTIVE',
  }] } }));
  const operationalReader = createOperationalEvolutionReadService({
    governanceStorePath: governancePath,
    evolutionStorePath: store.filePath,
    aasSource: source,
    referenceCatalog: Object.fromEntries(Object.values(references).map((entry) => [entry.referenceId, entry])),
    allowExperimentalSources: true,
  });
  const readOnlyGovernanceBefore = fs.readFileSync(governancePath);
  const readOnlyEvolutionBefore = fs.readFileSync(store.filePath);
  const readHistory = await operationalReader.query(cycleIdentity);
  assert.equal(readHistory.correlationStatus, 'CORRELATED');
  assert.deepEqual(readHistory.evolution.observations.map((item) => item.evolutionEventId),
    [cycleIdentity.plugEventId, v2.evolutionEventId, v3.evolutionEventId]);
  assert.equal(readHistory.evolution.observations[1].originatingPlugEventId, cycleIdentity.plugEventId);
  assert.equal(readHistory.evolution.observations[1].profileId, cycleIdentity.profileId);
  const selectedOperationalV2 = await operationalReader.query({ ...cycleIdentity, evolutionEventId: v2.evolutionEventId });
  assert.equal(selectedOperationalV2.evolution.evolutionEventId, v2.evolutionEventId);
  assert.equal(selectedOperationalV2.aas.contentHash, references.v2.contentHash);
  assert.deepEqual(selectedOperationalV2.evolution.differences.map((item) => item.type), ['ADDED']);
  const wrongProfile = await operationalReader.query({ ...cycleIdentity, profileId: 'wrong-profile' });
  assert.equal(wrongProfile.evolutionStatus, 'CONFLICT');
  assert.deepEqual(fs.readFileSync(governancePath), readOnlyGovernanceBefore);
  assert.deepEqual(fs.readFileSync(store.filePath), readOnlyEvolutionBefore);

  const storeBeforeQueries = fs.readFileSync(store.filePath);
  const retryV2 = await returnObservation('v2', 1);
  assert.equal(retryV2.duplicate, true);
  assert.equal(retryV2.snapshotId, v2.snapshotId);
  const invalidTrigger = { ...cycleIdentity, evolutionEventId: 'invalid-observation', returnEvent: {
    eventId: 'unverified-return', operation: 'RETURN', result: 'COMPLETED', transitionId: 'unverified-transition',
    cpsId: cycleIdentity.cpsId, plugCycleId: cycleIdentity.plugCycleId, profileId: cycleIdentity.profileId,
  }, verifyReturnEvent: async () => false, resolvedAas: await resolve('v3'), store };
  await assert.rejects(coordinateCompletedReturnEvolution(invalidTrigger), { code: 'EVOLUTION_RETURN_TRIGGER_NOT_VERIFIED' });
  await assert.rejects(returnObservation('v3', 1), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  const reusedReturnEvent = {
    eventId: 'return-completed-1', operation: 'RETURN', result: 'COMPLETED', transitionId: 'return-transition-1',
    cpsId: cycleIdentity.cpsId, plugCycleId: cycleIdentity.plugCycleId, profileId: cycleIdentity.profileId,
  };
  await assert.rejects(coordinateCompletedReturnEvolution({
    ...cycleIdentity,
    originatingPlugEventId: cycleIdentity.plugEventId,
    evolutionEventId: 'evolution-observation-reused-trigger',
    returnEvent: reusedReturnEvent,
    verifyReturnEvent: verifier,
    resolvedAas: await resolve('v3'),
    store,
  }), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  assert.deepEqual(fs.readFileSync(store.filePath), storeBeforeQueries, 'query execution must be read-only');

  const persisted = await store.inspect();
  assert.equal(Object.keys(persisted.snapshots).length, 3);
  assert.equal(Object.keys(persisted.comparisons).length, 3);
  assert.equal(Object.keys(persisted.identityIndex).length, 3);
  assert.equal(persisted.acceptedBaselines.cpslai1.plugCycleId, cycleIdentity.plugCycleId);
  assert.equal(persisted.acceptedBaselines.cpslai1.profileId, cycleIdentity.profileId);
  assert.equal(persisted.acceptedBaselines.cpslai1.evolutionEventId, v3.evolutionEventId);
  for (const observation of [baseline, v2, v3]) {
    const snapshot = persisted.snapshots[observation.snapshotId];
    const comparison = persisted.comparisons[observation.comparisonId];
    assert.equal(snapshot.plugEventId, cycleIdentity.plugEventId);
    assert.equal(snapshot.plugCycleId, cycleIdentity.plugCycleId);
    assert.equal(snapshot.profileId, cycleIdentity.profileId);
    assert.equal(comparison.profileId, cycleIdentity.profileId);
    assert.equal(snapshot.aasReference.archiveContentHash, snapshot.aasReference.contentHash);
    assert.deepEqual(await archive.getByHash(snapshot.aasReference.contentHash),
      fs.readFileSync(path.join(experimentRoot, references[snapshot.aasReference.revision === '1' ? 'v1' : snapshot.aasReference.revision === '2' ? 'v2' : 'v3'].locator)));
  }

  const legacyView = structuredClone(persisted);
  const legacySnapshot = legacyView.snapshots[baseline.snapshotId];
  const legacyComparison = legacyView.comparisons[baseline.comparisonId];
  const legacyIndex = Object.values(legacyView.identityIndex).find((item) => item.snapshotId === baseline.snapshotId);
  const legacyProcessing = Object.values(legacyView.processing).find((item) => item.snapshotId === baseline.snapshotId);
  legacyView.snapshots = { [baseline.snapshotId]: legacySnapshot };
  legacyView.comparisons = { [baseline.comparisonId]: legacyComparison };
  legacyView.identityIndex = { legacy: legacyIndex };
  legacyView.processing = { legacy: legacyProcessing };
  legacyView.acceptedBaselines.cpslai1 = {
    cpsId: cycleIdentity.cpsId, plugEventId: cycleIdentity.plugEventId,
    plugCycleId: cycleIdentity.plugCycleId, profileId: cycleIdentity.profileId,
    snapshotId: baseline.snapshotId, comparisonId: baseline.comparisonId,
  };
  for (const record of [...Object.values(legacyView.snapshots), ...Object.values(legacyView.comparisons),
    ...Object.values(legacyView.identityIndex), ...Object.values(legacyView.processing)]) {
    delete record.evolutionEventId;
    delete record.originatingPlugEventId;
    delete record.observationType;
    delete record.trigger;
    delete record.triggerEventId;
    delete record.observationSequence;
  }
  const legacyQuery = createEvolutionCycleQuery({
    cycleProvider: { readCycle: async () => cycles.get(`${cycleIdentity.cpsId}|${cycleIdentity.plugCycleId}`) },
    aasSource: source,
    evolutionProvider: { inspect: async () => legacyView },
    allowExperimentalSources: true,
  });
  const legacy = await legacyQuery.query(cycleIdentity);
  assert.equal(legacy.evolutionStatus, 'BASELINE');
  assert.deepEqual(legacy.evolution.observations.map((item) => item.evolutionEventId), [cycleIdentity.plugEventId]);
  assert.equal(process.env.ACSM_EVOLUTION_OBSERVER_ENABLED, observerFlagBefore);
  assert.equal((await store.inspect()).snapshots[baseline.snapshotId].profileId, cycleIdentity.profileId);
});
