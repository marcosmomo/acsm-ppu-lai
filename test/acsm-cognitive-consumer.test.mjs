import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { PersistentSpool } from '../services/cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateConfig } from '../services/acsm-cognitive-consumer/config.js';
import { COGNITIVE_TOPIC, startConsumer } from '../services/acsm-cognitive-consumer/consumer.js';
import { CognitiveConsumerIngestion, createHcmApiClient } from '../services/acsm-cognitive-consumer/ingestion.js';

const directories = [];
const temporarySpool = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-cognitive-consumer-'));
  directories.push(directory);
  return new PersistentSpool(
    path.join(directory, 'pending.jsonl'),
    path.join(directory, 'rejected.jsonl'),
    path.join(directory, 'completed.jsonl'),
  );
};
afterEach(() => directories.splice(0).forEach((directory) => fs.rmSync(directory, { recursive: true, force: true })));

const envelope = (cpsId = 'cpslai1', timestamp = '2026-10-26T12:00:00.000Z') => ({
  schemaVersion: cpsId === 'cpslai1' ? '1.1' : '1.0', cpsId, timestamp,
  modelVersion: `${cpsId}-cognitive-v1`, outputTopic: `acsm/${cpsId}/learning`,
  learning: { state: 'monitoring', ready: true }, reasoning: { state: 'available', dominantLoss: 'performance' },
  prediction: { state: 'generated', expected: { oee: 0.72 } },
  recommendation: { state: 'generated', recommendedAction: 'Observe.' },
  evidence: { references: [{ timestamp, classification: 'SYNTHETIC' }] },
  evidenceWindow: { from: '2026-10-26T11:55:00.000Z', to: timestamp, sampleCount: 5 },
  sourceMetadata: { source: `${cpsId}-local-cognitive-service`, classification: 'SYNTHETIC', physicalValidation: false },
  functionalImpact: { operationalAuthority: 'advisory_only' },
});

const enabledConfig = (spool) => ({
  ...loadConfig({
    ACSM_COGNITIVE_CONSUMER_ENABLED: 'true', ACSM_COGNITIVE_MQTT_URL: 'mqtt://isolated',
    ACSM_COGNITIVE_HCM_INGESTION_OWNER: 'backend',
    ACSM_HCM_API_BASE_URL: 'http://hcm.test', ACSM_COGNITIVE_RETRY_INTERVAL_MS: '60000',
  }),
  spoolPath: spool.file, deadLetterPath: spool.deadLetterFile,
});

class FakeMqttClient extends EventEmitter {
  subscribe(topic, options, callback) { this.subscription = { topic, options }; callback?.(null); }
  end(_force, _options, callback) { callback(); }
}

test('consumer is disabled by default and requires explicit endpoints when enabled', () => {
  assert.equal(loadConfig({}).enabled, false);
  assert.throws(() => validateConfig(loadConfig({})), /disabled/);
  assert.throws(() => validateConfig(loadConfig({
    ACSM_COGNITIVE_CONSUMER_ENABLED: 'true',
    ACSM_COGNITIVE_HCM_INGESTION_OWNER: 'backend',
  })), /MQTT/);
  assert.throws(() => validateConfig(loadConfig({
    ACSM_COGNITIVE_CONSUMER_ENABLED: 'true', ACSM_COGNITIVE_MQTT_URL: 'mqtt://isolated',
    ACSM_HCM_API_BASE_URL: 'http://hcm.test',
  })), /OWNER=backend/);
});

test('uses a persistent MQTT 5 session, QoS 1 and acknowledges only after durable enqueue', async () => {
  const spool = temporarySpool();
  const client = new FakeMqttClient();
  let options;
  const consumer = await startConsumer(enabledConfig(spool), {
    spool,
    mqttConnect: (_url, value) => { options = value; return client; },
    postKnowledge: async () => ({ ok: false, status: 503, error: 'temporarily unavailable' }),
    onError: () => {},
  });
  client.emit('connect');
  assert.equal(options.clean, false);
  assert.equal(options.protocolVersion, 5);
  assert.equal(options.clientId, 'acsm-cognitive-hcm-consumer');
  assert.equal(client.subscription.topic, COGNITIVE_TOPIC);
  assert.equal(client.subscription.options.qos, 1);

  const acknowledgement = await new Promise((resolve) => options.customHandleAcks(
    'acsm/cpslai1/learning', Buffer.from(JSON.stringify(envelope())), { qos: 1, retain: false },
    (error, reasonCode) => resolve({ error, reasonCode })
  ));
  await consumer.ingestion.drain();
  assert.equal(acknowledgement.error, null);
  assert.equal(acknowledgement.reasonCode, 0);
  assert.equal(spool.size(), 1, 'HTTP failure must leave the durably acknowledged delivery pending');
  await consumer.close();
});

test('returns an MQTT error acknowledgement when durable custody cannot be established', async () => {
  const client = new FakeMqttClient();
  let options;
  const failingSpool = {
    file: 'unused', deadLetterFile: 'unused', load: async () => [], size: () => 0,
    enqueue: async () => { throw new Error('disk unavailable'); },
    reject: async () => { throw new Error('disk unavailable'); }, acknowledge: async () => {},
  };
  const consumer = await startConsumer(enabledConfig(failingSpool), {
    spool: failingSpool, mqttConnect: (_url, value) => { options = value; return client; },
    postKnowledge: async () => ({ ok: true, status: 201 }), onError: () => {},
  });
  const acknowledgement = await new Promise((resolve) => options.customHandleAcks(
    'acsm/cpslai1/learning', Buffer.from(JSON.stringify(envelope())), { qos: 1, retain: false },
    (error, reasonCode) => resolve({ error, reasonCode })
  ));
  assert.match(acknowledgement.error.message, /disk unavailable/);
  assert.equal(acknowledgement.reasonCode, 128);
  await consumer.close();
});

test('recovers a pending delivery after restart and preserves the complete HCM payload', async () => {
  const firstSpool = temporarySpool();
  const posted = [];
  const first = new CognitiveConsumerIngestion({
    spool: firstSpool, postKnowledge: async () => ({ ok: false, status: 503 }), onError: () => {},
  });
  const input = envelope('cpslai3');
  await first.accept({ topic: input.outputTopic, payload: JSON.stringify(input), qos: 1 });
  await first.drain();
  assert.equal(firstSpool.size(), 1);

  const reloadedSpool = new PersistentSpool(firstSpool.file, firstSpool.deadLetterFile, firstSpool.completedFile);
  const recovered = new CognitiveConsumerIngestion({
    spool: reloadedSpool,
    postKnowledge: async (payload) => { posted.push(payload); return { ok: true, status: 201 }; },
  });
  await recovered.drain();
  assert.equal(reloadedSpool.size(), 0);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].cpsId, 'cpslai3');
  assert.equal(posted[0].source, 'reasoning');
  assert.deepEqual(posted[0].originalKnowledge.prediction, input.prediction);
  assert.deepEqual(posted[0].originalKnowledge.recommendation, input.recommendation);
  assert.deepEqual(posted[0].originalKnowledge.sourceMetadata, input.sourceMetadata);
});

test('deduplicates repeated deliveries and sends knowledge only through POST /api/hcm/knowledge', async () => {
  const spool = temporarySpool();
  const requests = [];
  const postKnowledge = createHcmApiClient({
    baseUrl: 'http://acsm.test',
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, status: 201, json: async () => ({ persisted: true }) };
    },
  });
  const ingestion = new CognitiveConsumerIngestion({ spool, postKnowledge });
  const input = envelope('cpslai2');
  await Promise.all([
    ingestion.accept({ topic: input.outputTopic, payload: JSON.stringify(input) }),
    ingestion.accept({ topic: input.outputTopic, payload: JSON.stringify(input) }),
  ]);
  await ingestion.drain();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'http://acsm.test/api/hcm/knowledge');
  assert.equal(requests[0].options.method, 'POST');
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.cpsId, 'cpslai2');
  assert.deepEqual(body.originalKnowledge.evidence, input.evidence);
  assert.equal(spool.size(), 0);
});

test('classifies confirmed duplicates, temporal conflicts, stale and invalid messages separately', async () => {
  const spool = temporarySpool();
  const posted = [];
  const ingestion = new CognitiveConsumerIngestion({
    spool,
    postKnowledge: async (payload) => { posted.push(payload); return { ok: true, status: 201 }; },
  });
  const first = envelope('cpslai1', '2026-10-26T12:00:00.000Z');
  first.messageId = 'message-first';
  first.sourceMetadata.messageId = first.messageId;
  const accepted = await ingestion.accept({ topic: first.outputTopic, payload: JSON.stringify(first) });
  await ingestion.drain();
  assert.equal(accepted.accepted, true);
  assert.equal(posted.length, 1);

  const duplicate = await ingestion.accept({ topic: first.outputTopic, payload: JSON.stringify(first) });
  assert.deepEqual(
    { accepted: duplicate.accepted, duplicate: duplicate.duplicate, reason: duplicate.reason },
    { accepted: false, duplicate: true, reason: 'duplicate_confirmed' },
  );

  const conflictPayload = { ...first, messageId: 'message-conflict', learning: { ...first.learning, state: 'changed' } };
  const conflict = await ingestion.accept({ topic: first.outputTopic, payload: JSON.stringify(conflictPayload) });
  assert.equal(conflict.reason, 'cognitive_timestamp_conflict');
  assert.equal(conflict.conflict, true);

  const stale = envelope('cpslai1', '2026-10-26T11:59:59.000Z');
  const staleResult = await ingestion.accept({ topic: stale.outputTopic, payload: JSON.stringify(stale) });
  assert.equal(staleResult.reason, 'stale_cognitive_snapshot');

  const invalid = await ingestion.accept({ topic: first.outputTopic, payload: '{invalid-json' });
  assert.equal(invalid.reason, 'invalid_json');

  const rejected = fs.readFileSync(spool.deadLetterFile, 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.deepEqual(rejected.map((entry) => entry.errors[0]), [
    'cognitive_timestamp_conflict', 'stale_cognitive_snapshot', 'invalid_json',
  ]);
  assert.equal(rejected.some((entry) => entry.dedupeKey === duplicate.dedupeKey), false);
  const completed = await spool.findCompleted(accepted.dedupeKey);
  assert.equal(completed.messageId, 'message-first');
  assert.equal(completed.provenance.messageId, 'message-first');
});

test('restart preserves pending work and recognizes only HCM-confirmed deliveries as duplicates', async () => {
  const firstSpool = temporarySpool();
  const input = envelope('cpslai3', '2026-10-26T12:00:00.000Z');
  input.messageId = 'restart-message';
  const unavailable = new CognitiveConsumerIngestion({
    spool: firstSpool,
    postKnowledge: async () => ({ ok: false, status: 503 }),
    onError: () => {},
  });
  const initial = await unavailable.accept({ topic: input.outputTopic, payload: JSON.stringify(input) });
  await unavailable.drain();
  assert.equal(firstSpool.size(), 1);
  assert.equal(await firstSpool.findCompleted(initial.dedupeKey), null);

  const recoveredSpool = new PersistentSpool(firstSpool.file, firstSpool.deadLetterFile, firstSpool.completedFile);
  let posts = 0;
  const recovered = new CognitiveConsumerIngestion({
    spool: recoveredSpool,
    postKnowledge: async () => { posts += 1; return { ok: true, status: 201 }; },
  });
  await recovered.drain();
  assert.equal(posts, 1);
  assert.equal(recoveredSpool.size(), 0);

  const afterRestart = new PersistentSpool(firstSpool.file, firstSpool.deadLetterFile, firstSpool.completedFile);
  const restarted = new CognitiveConsumerIngestion({
    spool: afterRestart,
    postKnowledge: async () => { posts += 1; return { ok: true, status: 201 }; },
  });
  const duplicate = await restarted.accept({ topic: input.outputTopic, payload: JSON.stringify(input) });
  assert.equal(duplicate.reason, 'duplicate_confirmed');
  assert.equal(posts, 1);
  assert.equal(fs.existsSync(firstSpool.deadLetterFile), false);
});
