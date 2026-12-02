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
import { loadConfig, validatePpuIngestionConfig } from '../src/config.js';
import { PpuIngestion } from '../src/ppu-ingestion.js';
import { startPpuConsumer } from '../src/ppu-consumer.js';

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
        for (const target of clients) if (target.topics.has(packet.topic)) target.socket.write(mqttPacket.generate({ cmd: 'publish', topic: packet.topic, payload: packet.payload, qos: 1, dup: false, retain: packet.retain, messageId: outboundId++, properties: {} }, { protocolVersion: 5 }));
      } else if (packet.cmd === 'pingreq') socket.write(mqttPacket.generate({ cmd: 'pingresp' }, { protocolVersion: 5 }));
      else if (packet.cmd === 'disconnect') socket.end();
    });
  });
}

function event(operation, result, index, extra = {}) {
  return {
    schemaVersion: '1.0', eventId: `ppu-test-${index}`, correlationId: 'cycle-test-001', commandId: `command-${index}`,
    cpsId: 'cpslai1', operation, result, previousState: 'STOPPED', newState: result === 'COMPLETED' ? 'RUNNING' : null,
    occurredAt: new Date(Date.UTC(2026, 0, 15, 12, 0, index)).toISOString(), actor: { id: result === 'GOVERNANCE_DECIDED' ? 'operator-1' : 'test-producer', type: result === 'GOVERNANCE_DECIDED' ? 'HUMAN' : 'SYSTEM' },
    humanDecision: result === 'GOVERNANCE_DECIDED' ? { decision: operation === 'GOVERNANCE_REJECTION' ? 'REJECTED' : 'APPROVED', decidedBy: 'operator-1' } : null,
    source: result === 'GOVERNANCE_DECIDED' ? 'ACSM_GOVERNANCE' : 'SYNTHETIC_TEST_PRODUCER', evidence: { synthetic: true, sequence: index }, episodeId: 'episode-test-001', ...extra,
  };
}

async function publish(client, payload, options = {}) {
  await new Promise((resolve, reject) => client.publish('cpslai1/ppu/events', JSON.stringify(payload), { qos: 1, ...options }, (error) => error ? reject(error) : resolve()));
}

test('PPU ingestion is disabled by default', () => {
  const config = loadConfig({ MONGODB_URI: mongoUri });
  assert.equal(config.ppuIngestionEnabled, false);
  assert.throws(() => validatePpuIngestionConfig(config), /disabled/);
});

test('PPU facts are append-only, idempotent and restart-safe', async (t) => {
  const database = `cpslai1_db_test_ppu_${Date.now()}_${process.pid}`;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'cpslai1-ppu-'));
  const server = createMqtt5TestBroker();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const config = {
    ...loadConfig({ MONGODB_URI: mongoUri, MONGODB_DATABASE: database }), ppuIngestionEnabled: true,
    mqttUrl: `mqtt://127.0.0.1:${server.address().port}`, ppuMqttClientId: `cpslai1-ppu-test-${process.pid}`, retryIntervalMS: 50,
    ppuSpoolPath: path.join(tempDirectory, 'pending.jsonl'), ppuDeadLetterPath: path.join(tempDirectory, 'rejected.jsonl'),
  };
  const cleanupClient = new MongoClient(mongoUri);
  let consumer;
  let publisher;
  t.after(async () => {
    if (publisher) await new Promise((resolve) => publisher.end(true, {}, resolve));
    if (consumer) await consumer.close();
    await cleanupClient.connect(); await cleanupClient.db(database).dropDatabase(); await cleanupClient.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });

  consumer = await startPpuConsumer(config);
  await consumer.ready;
  publisher = mqtt.connect(config.mqttUrl, { protocolVersion: 5 });
  await once(publisher, 'connect');
  const events = [
    event('PLUG', 'REQUESTED', 1), event('PLAY', 'ACKNOWLEDGED', 2), event('STOP', 'COMPLETED', 3),
    event('MAINTENANCE', 'FAILED', 4), event('RETURN', 'REQUESTED', 5), event('UNPLUG', 'COMPLETED', 6),
    event('GOVERNANCE_APPROVAL', 'GOVERNANCE_DECIDED', 7), event('GOVERNANCE_REJECTION', 'GOVERNANCE_DECIDED', 8),
  ];
  for (const item of events) await publish(publisher, item);
  const collection = consumer.repository.collection('ppu_events');
  await eventually(async () => assert.equal(await collection.countDocuments(), events.length));
  await publish(publisher, events[0]);
  await eventually(async () => assert.equal(await collection.countDocuments(), events.length));
  assert.deepEqual(new Set(await collection.distinct('operation')), new Set(events.map(({ operation }) => operation)));
  assert.equal((await collection.findOne({ eventId: 'ppu-test-1' })).lifecycleStage, 'request');
  assert.equal((await collection.findOne({ eventId: 'ppu-test-2' })).lifecycleStage, 'confirmation');
  assert.equal((await collection.findOne({ eventId: 'ppu-test-3' })).lifecycleStage, 'conclusion');
  assert.equal((await collection.findOne({ eventId: 'ppu-test-4' })).lifecycleStage, 'failure');
  assert.equal((await collection.findOne({ eventId: 'ppu-test-7' })).lifecycleStage, 'governance_decision');

  const conflictSpool = new PersistentSpool(path.join(tempDirectory, 'conflict.jsonl'), path.join(tempDirectory, 'conflict-rejected.jsonl'));
  const errors = [];
  const conflictIngestion = new PpuIngestion({ repository: consumer.repository, spool: conflictSpool, onError: (error) => errors.push(error) });
  await conflictIngestion.accept({ topic: 'cpslai1/ppu/events', payload: { ...events[0], evidence: { changed: true } }, qos: 1 });
  await conflictIngestion.drain();
  assert.equal(conflictSpool.size(), 1);
  assert.equal(errors.at(-1).code, 'MONGODB_IDEMPOTENCY_CONFLICT');
  assert.equal(await collection.countDocuments(), events.length);

  const recoverySpool = new PersistentSpool(path.join(tempDirectory, 'recovery.jsonl'), path.join(tempDirectory, 'recovery-rejected.jsonl'));
  const recoveryEvent = event('PLAY', 'COMPLETED', 9);
  const failing = new PpuIngestion({ repository: { async insertPpuEvent() { throw new Error('synthetic MongoDB outage'); } }, spool: recoverySpool });
  await failing.accept({ topic: 'cpslai1/ppu/events', payload: recoveryEvent, qos: 1 });
  await failing.drain();
  assert.equal(recoverySpool.size(), 1);
  const reloadedSpool = new PersistentSpool(path.join(tempDirectory, 'recovery.jsonl'), path.join(tempDirectory, 'recovery-rejected.jsonl'));
  await new PpuIngestion({ repository: consumer.repository, spool: reloadedSpool }).drain();
  assert.equal(reloadedSpool.size(), 0);
  assert.equal(await collection.countDocuments(), events.length + 1);

  const retained = await new PpuIngestion({ repository: consumer.repository, spool: new PersistentSpool(path.join(tempDirectory, 'retained.jsonl'), path.join(tempDirectory, 'retained-rejected.jsonl')) })
    .accept({ topic: 'cpslai1/ppu/events', payload: event('PLAY', 'REQUESTED', 10), qos: 1, retain: true });
  assert.equal(retained.accepted, false);
  assert.ok(retained.errors.includes('retained_ppu_event_forbidden'));
});
