import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createEvolutionReconfirmationStore } from '../lib/evolution/evolutionReconfirmationStore.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');

test('isolated reconfirmation journal binds only persisted observations and remains append-only/idempotent', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evolution-reconfirmation-'));
  const previousDemoFlag = process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
  try {
    process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED = 'true';
    const identity = {
      cpsId: 'cpslai1', plugCycleId: 'synthetic-cycle-1', profileId: 'synthetic-profile-1',
      originatingPlugEventId: 'synthetic-plug-event-1', evolutionEventId: 'synthetic-return-observation-2',
    };
    const documentHash = hash('synthetic AAS document bytes');
    const governancePath = path.join(root, 'governance.json');
    const evolutionPath = path.join(root, 'evolution-store.json');
    const journalPath = path.join(root, 'reconfirmation-journal.json');
    fs.writeFileSync(governancePath, JSON.stringify({ profileVersions: { cpslai1: [{
      ...identity, status: 'PENDING_APPROVAL', policies: { unchanged: true },
    }] } }));
    fs.writeFileSync(evolutionPath, JSON.stringify({ schemaVersion: '1.0', snapshots: {
      snapshotV2: {
        ...identity, status: 'CHANGED', aasReference: { referenceId: 'synthetic-aas-v2', contentHash: documentHash },
        observationType: 'RETURN', triggerEventId: 'synthetic-return-event-2',
      },
      snapshotV3: {
        ...identity, evolutionEventId: 'synthetic-return-observation-3', status: 'CHANGED',
        aasReference: { referenceId: 'synthetic-aas-v3', contentHash: hash('synthetic AAS V3 bytes') },
        observationType: 'RETURN', triggerEventId: 'synthetic-return-event-3',
      },
    } }));
    const governanceBefore = fs.readFileSync(governancePath);
    const evolutionBefore = fs.readFileSync(evolutionPath);

    const resolveVerifiedObservation = async (requested) => {
      const persisted = JSON.parse(fs.readFileSync(evolutionPath, 'utf8')).snapshots;
      const snapshot = Object.values(persisted).find((item) => item.cpsId === requested.cpsId &&
        item.plugCycleId === requested.plugCycleId && item.profileId === requested.profileId &&
        item.originatingPlugEventId === requested.plugEventId && item.evolutionEventId === requested.evolutionEventId &&
        item.aasReference.contentHash === requested.aasDocumentHash);
      if (!snapshot) return { correlationStatus: 'UNAVAILABLE' };
      const observation = {
        evolutionEventId: snapshot.evolutionEventId,
        observationType: snapshot.observationType,
        originatingPlugEventId: snapshot.originatingPlugEventId,
        triggerEventId: snapshot.triggerEventId,
        profileId: snapshot.profileId,
        plugCycleId: snapshot.plugCycleId,
        aasReference: snapshot.aasReference,
      };
      return {
        correlationStatus: 'CORRELATED', bindingStatus: 'BOUND',
        identity: { cpsId: snapshot.cpsId, plugCycleId: snapshot.plugCycleId, profileId: snapshot.profileId,
          plugEventId: snapshot.originatingPlugEventId },
        evolution: { ...snapshot, evolutionEventId: snapshot.evolutionEventId,
          aasReference: snapshot.aasReference, observations: [observation] },
      };
    };
    const store = createEvolutionReconfirmationStore({ filePath: journalPath, resolveVerifiedObservation, demoMode: true,
      now: () => new Date('2026-10-27T12:00:00.000Z') });
    const input = {
      ...identity, aasDocumentHash: documentHash, idempotencyKey: 'idem-reconfirmation-1',
      decision: 'RECONFIRMED',
      note: 'Isolated test only; no physical change asserted.',
      provenance: { source: 'ISOLATED_TEST', reference: 'synthetic-test-case-7v' },
    };
    const [first, retry] = await Promise.all([store.record(input), store.record(input)]);
    assert.equal(first.duplicate, false);
    assert.equal(retry.duplicate, true);
    assert.equal(first.record.kind, 'EVOLUTION_RECONFIRMATION');
    assert.equal(first.record.evolutionStatus, 'CHANGED');
    assert.equal(first.record.aasDocumentHash, documentHash);
    assert.equal(first.record.author.id, 'human-operator');
    assert.equal(first.record.author.authenticated, false);
    assert.equal(first.record.author.identityKind, 'DEMO_FIXED_UNAUTHENTICATED');
    assert.equal(retry.record.recordId, first.record.recordId);
    await assert.rejects(store.record({ ...input, decision: 'NOT_RECONFIRMED' }), {
      code: 'EVOLUTION_RECONFIRMATION_IDEMPOTENCY_CONFLICT',
    });
    await assert.rejects(store.record({ ...input, decision: 'NOT_RECONFIRMED', idempotencyKey: 'idem-opposite-decision' }), {
      code: 'EVOLUTION_RECONFIRMATION_DECISION_CONFLICT',
    });

    const repeatedDecision = await store.record({ ...input, idempotencyKey: 'idem-reconfirmation-same-decision', note: null });
    assert.equal(repeatedDecision.duplicate, true);
    const second = await store.record({ ...input, evolutionEventId: 'synthetic-return-observation-3',
      aasDocumentHash: hash('synthetic AAS V3 bytes'), idempotencyKey: 'idem-reconfirmation-3',
      decision: 'NOT_RECONFIRMED', note: null });
    assert.equal(second.duplicate, false);
    const persisted = await store.inspect();
    assert.equal(persisted.revision, 2);
    assert.equal(Object.keys(persisted.reconfirmations).length, 2);
    const storedFirst = Object.values(persisted.reconfirmations).find((record) => record.recordId === first.record.recordId);
    assert.deepEqual(storedFirst, first.record, 'later append leaves the original record byte-for-byte equivalent');
    const history = await store.history({ ...identity, aasDocumentHash: documentHash });
    assert.equal(history.status, 'AVAILABLE');
    assert.equal(history.records.length, 1);
    assert.equal(history.records[0].decision, 'RECONFIRMED');
    assert.ok(history.records.every((record) => record.kind === 'EVOLUTION_RECONFIRMATION'));
    await assert.rejects(store.history({ ...identity, aasDocumentHash: hash('wrong AAS') }), {
      code: 'EVOLUTION_RECONFIRMATION_OBSERVATION_NOT_VERIFIED',
    });
    await assert.rejects(store.record({ ...input, evolutionEventId: 'not-persisted-event', idempotencyKey: 'idem-missing' }), {
      code: 'EVOLUTION_RECONFIRMATION_OBSERVATION_NOT_VERIFIED',
    });
    assert.deepEqual(fs.readFileSync(governancePath), governanceBefore);
    assert.deepEqual(fs.readFileSync(evolutionPath), evolutionBefore);
  } finally {
    if (previousDemoFlag === undefined) delete process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
    else process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED = previousDemoFlag;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('reconfirmation contract requires complete identity, human author, decision and provenance', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evolution-reconfirmation-contract-'));
  const previousDemoFlag = process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
  try {
    delete process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
    assert.throws(() => createEvolutionReconfirmationStore({ filePath: path.join(root, 'demo.json'),
      resolveVerifiedObservation: async () => null, demoMode: true }), { code: 'EVOLUTION_RECONFIRMATION_DEMO_DISABLED' });
    const store = createEvolutionReconfirmationStore({ filePath: path.join(root, 'journal.json'),
      resolveVerifiedObservation: async () => ({ correlationStatus: 'UNAVAILABLE' }) });
    await assert.rejects(store.record({}), { code: 'EVOLUTION_RECONFIRMATION_IDENTITY_REQUIRED' });
    await assert.rejects(store.record({ cpsId: 'cpslai1', plugCycleId: 'c', profileId: 'p',
      originatingPlugEventId: 'plug', evolutionEventId: 'e', aasDocumentHash: 'a'.repeat(64),
      idempotencyKey: 'i', decision: 'APPROVED',
      provenance: { source: 'test', reference: 'test' } }), { code: 'EVOLUTION_RECONFIRMATION_HUMAN_AUTHORIZATION_REQUIRED' });
  } finally {
    if (previousDemoFlag === undefined) delete process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
    else process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED = previousDemoFlag;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
