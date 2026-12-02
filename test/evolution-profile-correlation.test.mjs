import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createEvolutionCycleQuery } from '../lib/evolution/evolutionCycleQuery.mjs';
import { EvolutionStore } from '../lib/evolution/evolutionStore.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const roots = new Set();
const root = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'evolution-profile-correlation-'));
  roots.add(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of roots) fs.rmSync(directory, { recursive: true, force: true });
  roots.clear();
});

function fixture(profileId = 'profile-exact', eventId = 'event-exact', cycleId = 'cycle-exact') {
  const document = JSON.parse(fs.readFileSync(path.resolve('cps-defs/official-history/cps-defs/cps-lai-01-aas-acsm-compatible-revised.json'), 'utf8'));
  const snapshot = buildFunctionalSnapshot(document);
  const reference = {
    referenceId: 'fixture-official-reference',
    aasId: snapshot.source.aasId,
    assetId: snapshot.source.assetId,
    contentHash: 'a'.repeat(64),
    sourceId: 'fixture-authorized-source',
    sourceType: 'AUTHORIZED_OFFICIAL_AAS_DOCUMENT',
    version: '1',
    revision: '1',
  };
  const identity = { cpsId: 'cpslai1', plugEventId: eventId, plugCycleId: cycleId, profileId };
  const cycle = {
    ...identity,
    governanceProfileId: profileId,
    state: 'ACTIVE',
    checkpoints: { lifecycleTransitioned: true },
    activationEvidence: { source: 'ISOLATED_TEST_FIXTURE' },
    aasReference: reference,
    identity: { functionalHash: snapshot.functionalHash },
  };
  const profile = { ...identity, profileId, status: 'PENDING_APPROVAL' };
  const resolved = {
    schemaVersion: 'verifiable-aas-projection/1.0',
    referenceId: reference.referenceId,
    cpsId: 'cpslai1',
    aasId: reference.aasId,
    assetId: reference.assetId,
    contentHash: reference.contentHash,
    functionalHash: snapshot.functionalHash,
    sourceId: reference.sourceId,
    sourceType: reference.sourceType,
    version: reference.version,
    administration: { version: '1', revision: '1' },
    operational: true,
    evidenceLevel: 'DECLARED_ONLY',
    capabilities: snapshot.declarations.filter((item) => item.kind === 'CAPABILITY').map((item) => ({
      kind: item.kind, name: item.name, enabled: item.enabled, identity: item.identity,
      identityBasis: item.identityBasis, technicalIdentity: item.technicalIdentity,
      semanticReferences: item.semanticReferences, attributes: item.attributes, evidenceLevel: item.evidence.level,
    })),
    services: snapshot.declarations.filter((item) => item.kind === 'SERVICE').map((item) => ({
      kind: item.kind, name: item.name, enabled: item.enabled, identity: item.identity,
      identityBasis: item.identityBasis, technicalIdentity: item.technicalIdentity,
      semanticReferences: item.semanticReferences, attributes: item.attributes, evidenceLevel: item.evidence.level,
    })),
  };
  const cycleProvider = { readCycle: async () => ({ cycle, profile }) };
  const aasSource = { resolve: async () => resolved };
  return { cycle, profile, identity, reference, snapshot, resolved, cycleProvider, aasSource };
}

test('persisted failure projects as FAILED and remains distinct from missing data', async () => {
  const directory = root();
  const store = new EvolutionStore({ filePath: path.join(directory, 'evolution.json') });
  const data = fixture();
  const processingFailure = await store.recordFailure({
    ...data.identity,
    snapshot: data.snapshot,
    error: Object.assign(new Error('isolated capture failure'), { code: 'FIXTURE_CAPTURE_FAILED' }),
  });
  assert.equal(processingFailure.profileId, data.identity.profileId);
  const failure = await store.recordObserverFailure({
    ...data.identity,
    stage: 'RESOLUTION',
    error: Object.assign(new Error('isolated resolver failure'), { code: 'FIXTURE_RESOLUTION_FAILED' }),
  });
  assert.equal(failure.profileId, data.identity.profileId);
  await assert.rejects(store.recordObserverFailure({
    ...data.identity,
    profileId: 'another-profile',
    stage: 'RESOLUTION',
    error: new Error('wrong profile'),
  }), { code: 'EVOLUTION_IDENTITY_CONFLICT' });
  let aasReads = 0;
  const query = createEvolutionCycleQuery({
    cycleProvider: data.cycleProvider,
    aasSource: { resolve: async () => { aasReads += 1; throw new Error('should not resolve after exact persisted failure'); } },
    evolutionProvider: store,
  });
  const failed = await query.query({ ...data.identity });
  assert.equal(failed.evolutionStatus, 'FAILED');
  assert.equal(failed.evolution.status, 'FAILED');
  assert.equal(failed.evolution.failure.code, 'FIXTURE_CAPTURE_FAILED');
  assert.equal(failed.readModel.evolution.status, 'FAILED');
  assert.equal(failed.card.evolution.status, 'FAILED');
  assert.equal(aasReads, 0);

  const emptyStore = new EvolutionStore({ filePath: path.join(directory, 'empty.json') });
  const missing = await createEvolutionCycleQuery({
    cycleProvider: data.cycleProvider, aasSource: data.aasSource, evolutionProvider: emptyStore,
  }).query(data.identity);
  assert.equal(missing.evolutionStatus, 'EVOLUTION_NOT_PROCESSED');
});

test('failure associated with a different profile is a conflict, never an Evolution match', async () => {
  const directory = root();
  const store = new EvolutionStore({ filePath: path.join(directory, 'evolution.json') });
  const data = fixture('other-profile');
  await store.recordObserverFailure({
    ...data.identity,
    stage: 'CAPTURE',
    error: Object.assign(new Error('wrong profile'), { code: 'WRONG_PROFILE_FAILURE' }),
  });
  const requested = fixture('profile-exact');
  const result = await createEvolutionCycleQuery({
    cycleProvider: requested.cycleProvider,
    aasSource: requested.aasSource,
    evolutionProvider: store,
  }).query(requested.identity);
  assert.equal(result.evolutionStatus, 'CONFLICT');
  assert.equal(result.issues.some((item) => item.code === 'EVOLUTION_PROFILE_IDENTITY_CONFLICT'), true);
});

test('INDETERMINATE comparison stays distinct from FAILED and UNAVAILABLE', async () => {
  const directory = root();
  const store = new EvolutionStore({ filePath: path.join(directory, 'evolution.json') });
  const data = fixture();
  const incomplete = structuredClone(data.snapshot);
  incomplete.completeness = 'INCOMPLETE';
  const captured = await store.recordCapture({
    ...data.identity,
    snapshot: incomplete,
    aasReference: { ...data.reference },
    provenance: { source: 'ISOLATED_TEST_FIXTURE' },
  });
  assert.equal(captured.comparison.status, 'INDETERMINATE');
  const indeterminate = await createEvolutionCycleQuery({
    cycleProvider: data.cycleProvider, aasSource: data.aasSource, evolutionProvider: store,
  }).query(data.identity);
  assert.equal(indeterminate.evolutionStatus, 'INDETERMINATE');

  const unavailable = await createEvolutionCycleQuery({
    cycleProvider: data.cycleProvider,
    aasSource: data.aasSource,
    evolutionProvider: { inspect: async () => { throw Object.assign(new Error('offline'), { code: 'FIXTURE_STORE_OFFLINE' }); } },
  }).query(data.identity);
  assert.equal(unavailable.evolutionStatus, 'UNAVAILABLE');
});

test('temporary Evolution Stores preserve V1 baseline, V2 ADDED and V3 REMOVED for all CPS', async () => {
  const directory = root();
  const manifest = JSON.parse(fs.readFileSync(path.resolve('cps-defs/experiments/evolution-functional-v1-v3/manifest.json'), 'utf8'));
  for (const cps of manifest.matrix) {
    const store = new EvolutionStore({ filePath: path.join(directory, `${cps.cpsId}.json`) });
    const results = [];
    for (const [index, version] of ['v1', 'v2', 'v3'].entries()) {
      const metadata = cps.versions[version];
      const aasBytes = fs.readFileSync(path.join('cps-defs/experiments/evolution-functional-v1-v3', metadata.filename));
      const document = JSON.parse(aasBytes.toString('utf8'));
      results.push(await store.recordCapture({
        cpsId: cps.cpsId,
        plugEventId: `${cps.cpsId}-${version}-isolated-event`,
        plugCycleId: `${cps.cpsId}-${version}-isolated-cycle`,
        profileId: `${cps.cpsId}-${version}-isolated-profile`,
        snapshot: buildFunctionalSnapshot(document),
        aasReference: {
          referenceId: `${cps.cpsId}-${version}-experimental`,
          cpsId: cps.cpsId,
          aasId: metadata.aasId,
          assetId: metadata.assetId,
          contentHash: metadata.documentHash,
          sourceId: 'isolated-evolution-v1-v3-test',
          sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT',
          version: metadata.version,
          revision: metadata.revision,
          operational: false,
        },
        provenance: { scenario: 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY', physicalStateInferred: false },
      }));
    }
    assert.deepEqual(results.map((item) => item.comparison.status), ['BASELINE', 'CHANGED', 'CHANGED']);
    assert.deepEqual(results.map((item) => item.comparison.differences.map((difference) => difference.type)), [[], ['ADDED'], ['REMOVED']]);
    for (const result of results) {
      assert.match(result.snapshot.profileId, /-isolated-profile$/);
      assert.equal(result.comparison.profileId, result.snapshot.profileId);
      assert.equal(result.processing.profileId, result.snapshot.profileId);
    }
    const persisted = await store.inspect();
    assert.equal(Object.keys(persisted.snapshots).length, 3);
    assert.equal(Object.keys(persisted.comparisons).length, 3);
  }
});
