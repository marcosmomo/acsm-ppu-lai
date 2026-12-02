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
import { loadConfig, validateIngestionConfig } from '../src/config.js';
import { CpsLai1MongoRepository } from '../src/repository.js';
import { OperationalIngestion } from '../src/operational-ingestion.js';
import { startOperationalConsumer } from '../src/consumer.js';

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

async function publish(client, topic, payload) {
  await new Promise((resolve, reject) => client.publish(topic, JSON.stringify(payload), { qos: 1 }, (error) => error ? reject(error) : resolve()));
}

function createMqtt5TestBroker() {
  const clients = new Set();
  let outboundId = 1;
  const server = net.createServer((socket) => {
    const client = { socket, topics: new Set() };
    clients.add(client);
    const parser = mqttPacket.parser({ protocolVersion: 5 });
    socket.on('data', (chunk) => parser.parse(chunk));
    socket.on('close', () => clients.delete(client));
    parser.on('packet', (packet) => {
      if (packet.cmd === 'connect') socket.write(mqttPacket.generate({ cmd: 'connack', reasonCode: 0, sessionPresent: false, properties: {} }, { protocolVersion: 5 }));
      else if (packet.cmd === 'subscribe') {
        for (const subscription of packet.subscriptions) client.topics.add(subscription.topic);
        socket.write(mqttPacket.generate({ cmd: 'suback', messageId: packet.messageId, granted: packet.subscriptions.map(() => 1), properties: {} }, { protocolVersion: 5 }));
      } else if (packet.cmd === 'publish') {
        if (packet.qos === 1) socket.write(mqttPacket.generate({ cmd: 'puback', messageId: packet.messageId, reasonCode: 0 }, { protocolVersion: 5 }));
        for (const target of clients) if (target.topics.has(packet.topic)) {
          target.socket.write(mqttPacket.generate({ cmd: 'publish', topic: packet.topic, payload: packet.payload, qos: 1, dup: false, retain: false, messageId: outboundId++, properties: {} }, { protocolVersion: 5 }));
        }
      } else if (packet.cmd === 'pingreq') socket.write(mqttPacket.generate({ cmd: 'pingresp' }, { protocolVersion: 5 }));
      else if (packet.cmd === 'disconnect') socket.end();
    });
  });
  return server;
}

test('ingestion remains disabled by default before any connector is used', () => {
  const config = loadConfig({ MONGODB_URI: mongoUri });
  assert.equal(config.ingestionEnabled, false);
  assert.throws(() => validateIngestionConfig(config), /disabled/);
});

test('isolated MQTT to MongoDB ingestion is durable, idempotent and restart-safe', async (t) => {
  const database = `cpslai1_db_test_ingestion_${Date.now()}_${process.pid}`;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'cpslai1-mongodb-'));
  const spoolPath = path.join(tempDirectory, 'pending.jsonl');
  const deadLetterPath = path.join(tempDirectory, 'rejected.jsonl');
  const server = createMqtt5TestBroker();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const config = {
    ...loadConfig({ MONGODB_URI: mongoUri, MONGODB_DATABASE: database }),
    ingestionEnabled: true,
    mqttUrl: `mqtt://127.0.0.1:${port}`,
    mqttClientId: `cpslai1-mongodb-test-${process.pid}`,
    mqttProtocolVersion: 5,
    retryIntervalMS: 50,
    spoolPath,
    deadLetterPath,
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

  consumer = await startOperationalConsumer(config);
  await consumer.ready;
  publisher = mqtt.connect(config.mqttUrl, { protocolVersion: 5 });
  await once(publisher, 'connect');
  const timestamp = new Date().toISOString();
  const messages = [
    ['cpslai1/data', { cpsId: 'cpslai1', schemaVersion: '1.0', timestamp, source: 'OPC_UA', evidence: { Speed: { value: 10, timestamp, tag: 'Speed', statusCode: 'Good', evidenceStatus: 'FIELD_VALIDATED' } } }],
    ['cpslai1/status', { cpsId: 'cpslai1', schemaVersion: '1.0', timestamp, operationalState: 'RUNNING', operationalStateEvidence: { reason: 'test', evidenceStatus: 'FIELD_VALIDATED' } }],
    ['cpslai1/oee', { cpsId: 'cpslai1', schemaVersion: '1.0', timestamp, calculationState: 'CALCULATED', evidenceStatus: 'FIELD_VALIDATED', oee: { current: 0.684, availability: 0.9, performance: 0.8, quality: 0.95 } }],
    ['cpslai1/health', { cpsId: 'cpslai1', schemaVersion: '1.0', timestamp, healthType: 'OPERATIONAL', healthState: 'HEALTHY', health: 1 }],
  ];
  for (const [topic, payload] of messages) await publish(publisher, topic, payload);

  const collection = consumer.repository.collection('operational_records');
  await eventually(async () => assert.equal(await collection.countDocuments(), 4));
  await publish(publisher, messages[1][0], messages[1][1]);
  await eventually(async () => assert.equal(await collection.countDocuments(), 4));
  await publish(publisher, 'cpslai1/status', { ...messages[1][1], timestamp: new Date(Date.now() + 1000).toISOString() });
  await eventually(async () => assert.equal(await collection.countDocuments(), 5));
  assert.equal((await collection.distinct('recordType')).length, 4);
  assert.equal((await collection.findOne({ recordType: 'telemetry' })).provenance.contract, 'cps-lai-01-persistence/contracts.js');
  await eventually(() => assert.equal(consumer.spool.size(), 0));

  // Preserve while MongoDB is unavailable, then recreate the ingestion object as after a restart.
  const recoverySpoolPath = path.join(tempDirectory, 'recovery.jsonl');
  const recoveryDeadLetterPath = path.join(tempDirectory, 'recovery-rejected.jsonl');
  const failingRepository = { async insertOperational() { throw new Error('synthetic MongoDB outage'); } };
  const firstSpool = new PersistentSpool(recoverySpoolPath, recoveryDeadLetterPath);
  const beforeRestart = new OperationalIngestion({ repository: failingRepository, spool: firstSpool });
  const recoveryMessage = { ...messages[3][1], timestamp: new Date(Date.now() + 2000).toISOString(), healthState: 'DEGRADED' };
  await beforeRestart.accept({ topic: 'cpslai1/health', payload: recoveryMessage, qos: 1 });
  await beforeRestart.drain();
  assert.equal(firstSpool.size(), 1);
  const secondSpool = new PersistentSpool(recoverySpoolPath, recoveryDeadLetterPath);
  const afterRestart = new OperationalIngestion({ repository: consumer.repository, spool: secondSpool });
  await afterRestart.drain();
  assert.equal(secondSpool.size(), 0);
  assert.equal(await collection.countDocuments(), 6);
});
