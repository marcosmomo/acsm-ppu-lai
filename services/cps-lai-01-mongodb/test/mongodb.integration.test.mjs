import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { validateConfig } from '../src/config.js';
import { initializeCollections } from '../src/schema.js';
import { CpsLai1MongoRepository } from '../src/repository.js';
import { buildCognitiveKnowledge, buildHcmEpisode, buildHcmKnowledge, buildOperationalRecord, buildPpuEvent, COLLECTIONS } from '../src/model.js';

const uri = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017';
const database = `cpslai1_db_test_${randomUUID().replaceAll('-', '')}`;

test('isolated MongoDB model validates collections and idempotency', async (t) => {
  const config = validateConfig({ uri, database, appName: 'cpslai1-mongodb-test', connectTimeoutMS: 3000 }, { requireTestDatabase: true });
  const repository = new CpsLai1MongoRepository(config);
  await repository.connect();
  t.after(async () => {
    await repository.db.dropDatabase();
    await repository.close();
  });
  await initializeCollections(repository.db);
  assert.deepEqual((await repository.db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name).sort(), [...COLLECTIONS].sort());

  const first = buildOperationalRecord({ cpsId: 'cpslai1', recordType: 'telemetry', topic: 'cpslai1/data', sourceTimestamp: '2026-10-23T10:00:00.000Z', payload: { timestamp: '2026-10-23T10:00:00.000Z', evidence: {}, speed: 10 } });
  const equalLater = buildOperationalRecord({ cpsId: 'cpslai1', recordType: 'telemetry', topic: 'cpslai1/data', sourceTimestamp: '2026-10-23T10:00:01.000Z', payload: { timestamp: '2026-10-23T10:00:01.000Z', evidence: {}, speed: 10 } });
  assert.equal((await repository.insertOperational(first)).created, true);
  assert.equal((await repository.insertOperational(first)).reused, true);
  assert.equal((await repository.insertOperational(equalLater)).created, true);
  assert.equal(await repository.collection('operational_records').countDocuments(), 2, 'equal values at distinct source timestamps are distinct readings');

  const cognitive = buildCognitiveKnowledge({ cpsId: 'cpslai1', timestamp: '2026-10-23T10:01:00Z', modelVersion: 'cpslai1-cognitive-v1', outputTopic: 'acsm/cpslai1/learning', learning: { state: 'ready' }, reasoning: { state: 'available' }, prediction: { state: 'generated' }, recommendation: { state: 'generated' }, evidence: {}, evidenceWindow: { sampleCount: 5 } });
  assert.equal((await repository.insertCognitive(cognitive)).created, true);
  assert.equal((await repository.insertCognitive(cognitive)).reused, true);

  const ppu = buildPpuEvent({ eventId: 'ppu:cpslai1:plug:test:requested', cpsId: 'cpslai1', operation: 'PLUG', result: 'REQUESTED', occurredAt: '2026-10-23T10:02:00Z', source: 'ACSM', evidence: {} });
  await repository.insertPpuEvent(ppu);
  assert.equal((await repository.insertPpuEvent(ppu)).reused, true);

  const episode = buildHcmEpisode({ episodeId: 'hcm_episode_test', cpsId: 'cpslai1', status: 'open', trigger: 'risk', startedAt: '2026-10-23T10:03:00Z' });
  const knowledge = buildHcmKnowledge({ knowledgeId: 'knowledge_test', cpsId: 'cpslai1', source: 'level1', createdAt: '2026-10-23T10:03:01Z', originalKnowledge: { learning: { state: 'ready' } }, episodeId: 'hcm_episode_test' });
  await repository.insertHcmEpisode(episode);
  await repository.insertHcmKnowledge(knowledge);
  assert.equal(await repository.collection('hcm_episodes').countDocuments(), 1);
  assert.equal(await repository.collection('hcm_knowledge').countDocuments(), 1);

  const invalid = { ...first, cpsId: 'other-cps', recordId: randomUUID(), dedupeKey: randomUUID() };
  await assert.rejects(repository.collection('operational_records').insertOne(invalid), /validation/i);
});

test('test database guard rejects operational database', () => {
  assert.throws(() => validateConfig({ uri, database: 'cpslai1_db', appName: 'test', connectTimeoutMS: 1000 }, { requireTestDatabase: true }), /isolated/);
});

test('idempotency survives repository restart in an isolated database', async (t) => {
  const restartDatabase = `cpslai1_db_test_${randomUUID().replaceAll('-', '')}`;
  const config = validateConfig({ uri, database: restartDatabase, appName: 'cpslai1-restart-test', connectTimeoutMS: 3000 }, { requireTestDatabase: true });
  const document = buildOperationalRecord({
    cpsId: 'cpslai1', recordType: 'oee', topic: 'cpslai1/oee', sourceTimestamp: '2026-10-23T11:00:00Z',
    payload: { timestamp: '2026-10-23T11:00:00Z', calculationState: 'CALCULATED', oee: { oee: 0.8 } },
  });
  const firstRepository = new CpsLai1MongoRepository(config);
  await firstRepository.connect({ initialize: true });
  await firstRepository.insertOperational(document);
  await firstRepository.close();

  const restartedRepository = new CpsLai1MongoRepository(config);
  await restartedRepository.connect();
  t.after(async () => {
    await restartedRepository.db.dropDatabase();
    await restartedRepository.close();
  });
  assert.equal((await restartedRepository.insertOperational(document)).reused, true);
  assert.equal(await restartedRepository.collection('operational_records').countDocuments(), 1);
});
