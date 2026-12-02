import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateHcmIngestionConfig } from '../src/config.js';
import { HcmIngestion } from '../src/hcm-ingestion.js';
import { startHcmPersistence } from '../src/hcm-persistence.js';

const mongoUri = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function eventually(check, timeoutMS = 10000) {
  const deadline = Date.now() + timeoutMS;
  let lastError;
  while (Date.now() < deadline) {
    try { return await check(); } catch (error) { lastError = error; await delay(30); }
  }
  throw lastError || new Error('Condition not met.');
}

const times = {
  opened: '2026-01-15T12:00:00.000Z', decision: '2026-01-15T12:01:00.000Z', feedback: '2026-01-15T12:02:00.000Z', closed: '2026-01-15T12:03:00.000Z',
};

function episode(revision, overrides = {}) {
  return {
    episodeId: 'hcm_episode_test_001', targetCps: 'cpslai1', status: revision >= 3 ? 'closed' : 'open', trigger: 'oee_below_target', triggerReasons: ['oee_below_target'],
    source: 'acsm1', startedAt: times.opened, updatedAt: revision >= 3 ? times.closed : times.opened, closedAt: revision >= 3 ? times.closed : null,
    contextSnapshot: { oee: 0.62, evidenceClassification: 'PHYSICAL' }, revision, expectedRevision: revision - 1,
    knowledgeIds: revision >= 2 ? ['knowledge_test_001'] : [], cognitiveKnowledgeIds: revision >= 2 ? ['cognitive_test_001'] : [],
    ppuEventIds: revision >= 2 ? ['ppu-test-001'] : [],
    events: revision >= 2 ? [
      { eventId: 'hcm_event_ppu', episodeId: 'hcm_episode_test_001', timestamp: times.decision, source: 'cps', eventType: 'ppu_event', content: { eventId: 'ppu-test-001', result: 'COMPLETED' } },
      { eventId: 'hcm_event_feedback', episodeId: 'hcm_episode_test_001', timestamp: times.feedback, source: 'acsm1', eventType: 'feedback', content: { contributionType: 'human', contributor: { subject: 'operator-42', authenticationId: 'session-42' }, provenance: { classification: 'HUMAN' }, observation: 'Flow stabilized.' } },
    ] : [],
    decisions: revision >= 2 ? [{ decisionId: 'hcm_decision_001', episodeId: 'hcm_episode_test_001', timestamp: times.decision, decisionType: 'human', decidedBy: 'operator-42', authenticationId: 'session-42', action: 'inspect-conveyor', rationale: 'Observed availability loss.', provenance: { classification: 'HUMAN' } }] : [],
    effectiveness: revision >= 3 ? [{ effectivenessId: 'hcm_effectiveness_001', episodeId: 'hcm_episode_test_001', timestamp: times.closed, feedbackEventId: 'hcm_event_feedback', result: 'effective', beforeMetrics: { oee: 0.62 }, afterMetrics: { oee: 0.78 }, evidenceProvenance: { before: { classification: 'PHYSICAL' }, after: { classification: 'SYNTHETIC', scenario: 'controlled-validation' } } }] : [],
    ...overrides,
  };
}

function knowledge(revision, overrides = {}) {
  return {
    knowledgeId: 'knowledge_test_001', cpsId: 'cpslai1', source: 'level1', createdAt: times.opened, timestamp: times.opened,
    originalKnowledge: { learning: { pattern: 'availability_degradation' }, reasoning: { probableCause: 'intermittent stop' }, prediction: { expectedOee: 0.58 }, recommendation: { action: 'inspect-conveyor' }, evidence: { classification: 'PHYSICAL', evidenceStatus: 'PHYSICALLY_VALIDATED' }, cognitiveKnowledgeId: 'cognitive_test_001' },
    contentSignature: 'hcm-content-signature-test-001', episodeId: 'hcm_episode_test_001', associatedAt: times.decision,
    seenCount: revision, lastSeenAt: revision > 1 ? times.feedback : times.opened, revision, expectedRevision: revision - 1,
    humanCuration: revision > 1 ? { status: 'CONFIRMED', comment: 'Reviewed against physical evidence.', curatedBy: 'operator-42', curatedAt: times.feedback, provenance: { classification: 'HUMAN' } } : null,
    curationHistory: revision > 1 ? [{ status: 'CONFIRMED', comment: 'Reviewed against physical evidence.', curatedBy: 'operator-42', curatedAt: times.feedback, provenance: { classification: 'HUMAN' } }] : [],
    provenance: { classification: 'INFERRED', origin: 'cpslai1-cognitive-layer', reference: 'cpslai1-cognitive-v1' }, ...overrides,
  };
}

test('HCM persistence is disabled by default', () => {
  const config = loadConfig({ MONGODB_URI: mongoUri });
  assert.equal(config.hcmIngestionEnabled, false);
  assert.throws(() => validateHcmIngestionConfig(config), /disabled/);
});

test('HCM episode and immutable knowledge snapshots are revisioned and recoverable', async (t) => {
  const database = `cpslai1_db_test_hcm_${Date.now()}_${process.pid}`;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'cpslai1-hcm-'));
  const config = { ...loadConfig({ MONGODB_URI: mongoUri, MONGODB_DATABASE: database }), hcmIngestionEnabled: true, hcmSpoolPath: path.join(tempDirectory, 'pending.jsonl'), hcmDeadLetterPath: path.join(tempDirectory, 'rejected.jsonl') };
  const cleanupClient = new MongoClient(mongoUri);
  let service;
  t.after(async () => {
    if (service) await service.close();
    await cleanupClient.connect(); await cleanupClient.db(database).dropDatabase(); await cleanupClient.close();
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });
  service = await startHcmPersistence(config);
  await service.persistEpisode(episode(1));
  await service.persistKnowledge(knowledge(1));
  await service.persistEpisode(episode(2));
  await service.persistKnowledge(knowledge(2));
  await service.persistEpisode(episode(3));
  await eventually(() => assert.equal(service.spool.size(), 0));

  const storedEpisode = await service.repository.collection('hcm_episodes').findOne({ episodeId: 'hcm_episode_test_001' });
  const storedKnowledge = await service.repository.collection('hcm_knowledge').findOne({ knowledgeId: 'knowledge_test_001' });
  assert.equal(storedEpisode.status, 'closed');
  assert.equal(storedEpisode.revision, 3);
  assert.equal(storedEpisode.decisions[0].decisionId, 'hcm_decision_001');
  assert.equal(storedEpisode.events[1].content.contributor.subject, 'operator-42');
  assert.equal(storedEpisode.effectiveness[0].feedbackEventId, 'hcm_event_feedback');
  assert.deepEqual(storedEpisode.ppuEventIds, ['ppu-test-001']);
  assert.deepEqual(storedEpisode.cognitiveKnowledgeIds, ['cognitive_test_001']);
  assert.equal(storedKnowledge.revision, 2);
  assert.equal(storedKnowledge.humanCuration.curatedBy, 'operator-42');
  assert.deepEqual(storedKnowledge.originalKnowledge, knowledge(1).originalKnowledge);
  assert.equal(storedKnowledge.provenance.classification, 'INFERRED');
  assert.deepEqual(await service.reconcile(), { missingKnowledge: [], missingEpisodes: [] });

  await service.persistEpisode(episode(3));
  await eventually(() => assert.equal(service.spool.size(), 0));
  assert.equal(await service.repository.collection('hcm_episodes').countDocuments(), 1);

  const conflictSpool = new PersistentSpool(path.join(tempDirectory, 'conflict.jsonl'), path.join(tempDirectory, 'conflict-rejected.jsonl'));
  const errors = [];
  const conflicting = new HcmIngestion({ repository: service.repository, spool: conflictSpool, onError: (error) => errors.push(error) });
  await conflicting.accept('episode', episode(3, { recommendation: 'conflicting update' }));
  await conflicting.drain();
  assert.equal(conflictSpool.size(), 1);
  assert.equal(errors.at(-1).code, 'MONGODB_HCM_REVISION_CONFLICT');

  const immutableSpool = new PersistentSpool(path.join(tempDirectory, 'immutable.jsonl'), path.join(tempDirectory, 'immutable-rejected.jsonl'));
  const immutableErrors = [];
  const immutable = new HcmIngestion({ repository: service.repository, spool: immutableSpool, onError: (error) => immutableErrors.push(error) });
  await immutable.accept('knowledge', knowledge(3, { originalKnowledge: { altered: true } }));
  await immutable.drain();
  assert.equal(immutableErrors.at(-1).code, 'MONGODB_HCM_IMMUTABLE_CONFLICT');

  const recoveryPath = path.join(tempDirectory, 'recovery.jsonl');
  const failedSpool = new PersistentSpool(recoveryPath, path.join(tempDirectory, 'recovery-rejected.jsonl'));
  const nextEpisode = episode(4, { status: 'closed', updatedAt: '2026-01-15T12:04:00.000Z' });
  const failing = new HcmIngestion({ repository: { async saveHcmEpisode() { throw new Error('synthetic outage'); } }, spool: failedSpool });
  await failing.accept('episode', nextEpisode);
  await failing.drain();
  assert.equal(failedSpool.size(), 1);
  const reloaded = new PersistentSpool(recoveryPath, path.join(tempDirectory, 'recovery-rejected.jsonl'));
  await new HcmIngestion({ repository: service.repository, spool: reloaded }).drain();
  assert.equal(reloaded.size(), 0);
  assert.equal((await service.repository.collection('hcm_episodes').findOne({ episodeId: nextEpisode.episodeId })).revision, 4);
});
