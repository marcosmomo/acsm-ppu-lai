import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createOperationalEvolutionReadService } from '../lib/evolution/operationalEvolutionReadService.mjs';
import { EvolutionStore } from '../lib/evolution/evolutionStore.mjs';
import { createStack } from '../scripts/experiments/run-int-evo-8-dynamic-binding.mjs';

test('operational reader is disabled without a configured existing Evolution Store', async () => {
  const service = createOperationalEvolutionReadService({ governanceStorePath: 'unused' });
  const result = await service.query({ cpsId: 'cpslai1', plugCycleId: 'cycle', profileId: 'profile', plugEventId: 'event' });
  assert.equal(result.evolutionStatus, 'DISABLED');
});

test('exact verified cycle returns the existing projection and does not mutate either store', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'operational-evolution-read-'));
  try {
    const stack = createStack(root);
    const accepted = await stack.composition.acceptPlug({ cpsId: 'cpslai1', plugEventId: 'operational-read', aasReferenceId: 'avm-v1' });
    const governancePath = path.join(root, 'governance.json');
    const evolutionPath = path.join(root, 'evolution-store.json');
    const beforeGovernance = fs.readFileSync(governancePath);
    const beforeEvolution = fs.readFileSync(evolutionPath);
    const governanceDocument = JSON.parse(beforeGovernance.toString('utf8'));
    const reference = governanceDocument.plugCycles[accepted.binding.plugCycleId].aasReference;
    const service = createOperationalEvolutionReadService({
      governanceStorePath: governancePath,
      evolutionStorePath: evolutionPath,
      aasSource: stack.source,
      referenceCatalog: { test: reference },
      allowExperimentalSources: true,
    });
    const result = await service.query(accepted.binding);
    assert.equal(result.correlationStatus, 'CORRELATED');
    assert.equal(result.evolutionStatus, 'BASELINE');
    assert.equal(result.identity.profileId, accepted.binding.profileId);
    assert.deepEqual(fs.readFileSync(governancePath), beforeGovernance);
    assert.deepEqual(fs.readFileSync(evolutionPath), beforeEvolution);
    const wrong = await service.query({ ...accepted.binding, profileId: 'wrong-profile' });
    assert.equal(wrong.evolutionStatus, 'CONFLICT');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('read-only operational adapter exposes an exact persisted failure as FAILED', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'operational-evolution-failure-'));
  try {
    const identity = { cpsId: 'cpslai1', plugEventId: 'failed-event', plugCycleId: 'failed-cycle', profileId: 'failed-profile' };
    const governancePath = path.join(root, 'governance.json');
    const evolutionPath = path.join(root, 'evolution-store.json');
    fs.writeFileSync(governancePath, JSON.stringify({
      profileVersions: { cpslai1: [{ ...identity, status: 'PENDING_APPROVAL', plugCycleStatus: 'ACTIVE' }] },
    }));
    await new EvolutionStore({ filePath: evolutionPath }).recordObserverFailure({
      ...identity,
      stage: 'RESOLUTION',
      error: Object.assign(new Error('isolated resolution failure'), { code: 'FIXTURE_RESOLUTION_FAILED' }),
    });
    const service = createOperationalEvolutionReadService({ governanceStorePath: governancePath, evolutionStorePath: evolutionPath });
    const result = await service.query(identity);
    assert.equal(result.correlationStatus, 'CORRELATED');
    assert.equal(result.evolutionStatus, 'FAILED');
    assert.equal(result.evolution.failure.code, 'FIXTURE_RESOLUTION_FAILED');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
