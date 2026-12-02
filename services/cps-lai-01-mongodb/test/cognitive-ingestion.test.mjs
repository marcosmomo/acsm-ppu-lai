import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import mqtt from 'mqtt';
import mqttPacket from 'mqtt-packet';
import { MongoClient } from 'mongodb';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateCognitiveIngestionConfig } from '../src/config.js';
import { CognitiveIngestion } from '../src/cognitive-ingestion.js';
import { startCognitiveConsumer } from '../src/cognitive-consumer.js';

const mongoUri = process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function eventually(check, timeoutMS = 10000) {
  const deadline = Date.now() + timeoutMS;
  let lastError;
  while (Date.now() < deadline) {
    try { return await check(); } catch (error) { lastError = error; await delay(50); }
  }
  throw lastError || new Error('Condition not met.');
}

function createMqtt5TestBroker() {
  const clients = new Set();
  let outboundId = 1;
  return net.createServer((socket) => {
    const client = { socket, topics: new Set() };
    clients.add(client);
    const parser = mqttPacket.parser({ protocolVersion: 5 });
    socket.on('data', (chunk) => parser.parse(chunk));
    socket.on('close', () => clients.delete(client));
    parser.on('packet', (packet) => {
      if (packet.cmd === 'connect') socket.write(mqttPacket.generate({ cmd: 'connack', reasonCode: 0, sessionPresent: false, properties: {} }, { protocolVersion: 5 }));
      else if (packet.cmd === 'subscribe') {
        packet.subscriptions.forEach(({ topic }) => client.topics.add(topic));
        socket.write(mqttPacket.generate({ cmd: 'suback', messageId: packet.messageId, granted: packet.subscriptions.map(() => 1), properties: {} }, { protocolVersion: 5 }));
      } else if (packet.cmd === 'publish') {
        if (packet.qos === 1) socket.write(mqttPacket.generate({ cmd: 'puback', messageId: packet.messageId, reasonCode: 0 }, { protocolVersion: 5 }));
        for (const target of clients) if (target.topics.has(packet.topic)) target.socket.write(mqttPacket.generate({ cmd: 'publish', topic: packet.topic, payload: packet.payload, qos: 1, dup: false, retain: false, messageId: outboundId++, properties: {} }, { protocolVersion: 5 }));
      } else if (packet.cmd === 'pingreq') socket.write(mqttPacket.generate({ cmd: 'pingresp' }, { protocolVersion: 5 }));
      else if (packet.cmd === 'disconnect') socket.end();
    });
  });
}

function envelope(overrides = {}) {
  const timestamp = overrides.timestamp || new Date().toISOString();
  return {
    schemaVersion: '1.1', cpsId: 'cpslai1', timestamp, modelVersion: 'cpslai1-cognitive-v1', outputTopic: 'acsm/cpslai1/learning',
    knowledgeId: overrides.knowledgeId || 'knowledge-test-001', messageId: 'message-test-001', correlationId: 'window-test-001', revision: 2,
    learning: { state: 'monitoring', ready: true, sampleCount: 5, minimumSamples: 5, confidence: 0.8, patterns: [] },
    reasoning: { state: 'available', recommendation: 'Continue monitoring.', riskLevel: 'low', evidence: [timestamp] },
    prediction: { state: 'generated', confidence: 0.75, expected: { oee: 0.81 } },
    recommendation: { state: 'generated', recommendedAction: 'Continue operation.', rationale: 'Stable evidence.', evidence: [timestamp], execution: 'not_applicable' },
    evidence: { oeeTimestamps: [timestamp] },
    evidenceWindow: { from: timestamp, to: timestamp, rawSampleCount: 5, aggregatedSampleCount: 5, minimumSamples: 5, historicalWindowId: 'window-test-001' },
    sourceMetadata: { source: 'cpslai1-local-cognitive-service', reliability: { level: 'high', confidence: 0.8 }, modelRevision: 'temporal-v1' },
    functionalImpact: { capability: 'MaterialTransport', participationRisk: 'low', operationalAuthority: 'advisory_only' },
    ...overrides,
  };
}

async function publish(client, payload) {
  await new Promise((resolve, reject) => client.publish('acsm/cpslai1/learning', JSON.stringify(payload), { qos: 1 }, (error) => error ? reject(error) : resolve()));
}

test('cognitive ingestion is disabled by default', () => {
  const config = loadConfig({ MONGODB_URI: mongoUri });
  assert.equal(config.cognitiveIngestionEnabled, false);
  assert.throws(() => validateCognitiveIngestionConfig(config), /disabled/);
});

test('existing cognitive envelope persists idempotently and recovers from spool', async (t) => {
  const database = `cpslai1_db_test_cognitive_${Date.now()}_${process.pid}`;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'cpslai1-cognitive-'));
  const server = createMqtt5TestBroker();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const config = {
    ...loadConfig({ MONGODB_URI: mongoUri, MONGODB_DATABASE: database }),
    cognitiveIngestionEnabled: true,
    mqttUrl: `mqtt://127.0.0.1:${server.address().port}`,
    cognitiveMqttClientId: `cpslai1-cognitive-test-${process.pid}`,
    retryIntervalMS: 50,
    cognitiveSpoolPath: path.join(tempDirectory, 'pending.jsonl'),
    cognitiveDeadLetterPath: path.join(tempDirectory, 'rejected.jsonl'),
  };
  const cleanupClient = new MongoClient(mongoUri);
  let consumer;
  let publisher;
  t.after(async () => {
    if (publisher) await new Promise((resolve) => publisher.end(true, {}, resolve));
    if (consumer) await consumer.close();
    await cleanupClient.connect();
    await cleanupClient.db(database).dropDatabase();
    await cleanupClient.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });

  consumer = await startCognitiveConsumer(config);
  await consumer.ready;
  publisher = mqtt.connect(config.mqttUrl, { protocolVersion: 5 });
  await once(publisher, 'connect');
  const valid = envelope();
  await publish(publisher, valid);
  await publish(publisher, valid);
  const collection = consumer.repository.collection('cognitive_knowledge');
  await eventually(async () => assert.equal(await collection.countDocuments(), 1));
  const stored = await collection.findOne({ knowledgeId: valid.knowledgeId });
  assert.equal(stored.messageId, valid.messageId);
  assert.equal(stored.correlationId, valid.correlationId);
  assert.equal(stored.revision, 2);
  assert.deepEqual(stored.originalPayload, valid);
  assert.equal(stored.provenance.contract, 'cps-lai-01-cognitive/contracts.js');

  const insufficient = envelope({ knowledgeId: 'knowledge-insufficient', learning: { state: 'insufficient_evidence', ready: false, sampleCount: 1, minimumSamples: 5, confidence: 0 }, prediction: { state: 'not_generated', reason: 'insufficient_historical_evidence' }, reasoning: { state: 'insufficient_evidence', recommendation: 'Continue collecting evidence.' }, recommendation: { state: 'not_generated', recommendedAction: 'Continue observation.', rationale: 'Insufficient evidence.', evidence: [], execution: 'not_applicable' }, evidenceWindow: { rawSampleCount: 1, minimumSamples: 5 } });
  await publish(publisher, insufficient);
  await delay(100);
  assert.equal(await collection.countDocuments(), 1);
  assert.match(await fs.readFile(config.cognitiveDeadLetterPath, 'utf8'), /insufficient_evidence/);

  const recoverySpoolPath = path.join(tempDirectory, 'recovery.jsonl');
  const recoveryDeadLetterPath = path.join(tempDirectory, 'recovery-rejected.jsonl');
  const firstSpool = new PersistentSpool(recoverySpoolPath, recoveryDeadLetterPath);
  const failing = new CognitiveIngestion({ repository: { async insertCognitive() { throw new Error('synthetic MongoDB outage'); } }, spool: firstSpool });
  const recoveredEnvelope = envelope({ knowledgeId: 'knowledge-after-restart', messageId: 'message-after-restart', timestamp: new Date(Date.now() + 1000).toISOString() });
  await failing.accept({ topic: 'acsm/cpslai1/learning', payload: recoveredEnvelope, qos: 1 });
  await failing.drain();
  assert.equal(firstSpool.size(), 1);
  const secondSpool = new PersistentSpool(recoverySpoolPath, recoveryDeadLetterPath);
  const recovered = new CognitiveIngestion({ repository: consumer.repository, spool: secondSpool });
  await recovered.drain();
  assert.equal(secondSpool.size(), 0);
  assert.equal(await collection.countDocuments(), 2);
});
