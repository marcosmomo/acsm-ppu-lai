import mqtt from 'mqtt';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { PPU_TOPIC } from '../../cps-lai-01-persistence/src/contracts.js';
import { loadConfig, validatePpuIngestionConfig } from './config.js';
import { CpsLai1MongoRepository } from './repository.js';
import { PpuIngestion } from './ppu-ingestion.js';

export async function startPpuConsumer(config = loadConfig(), dependencies = {}) {
  validatePpuIngestionConfig(config);
  const repository = dependencies.repository || new CpsLai1MongoRepository(config);
  const ownsRepository = !dependencies.repository;
  if (ownsRepository) await repository.connect({ initialize: true });
  const spool = dependencies.spool || new PersistentSpool(config.ppuSpoolPath, config.ppuDeadLetterPath);
  await spool.load();
  const ingestion = new PpuIngestion({ repository, spool, onError: dependencies.onError || ((error) => console.error('[cpslai1-ppu-ingestion]', error.message)) });
  await ingestion.drain();
  const connect = dependencies.mqttConnect || mqtt.connect;
  const client = connect(config.mqttUrl, {
    clientId: config.ppuMqttClientId, username: config.mqttUsername, password: config.mqttPassword,
    clean: false, protocolVersion: 5, properties: { sessionExpiryInterval: config.mqttSessionExpirySeconds },
    customHandleAcks(topic, payload, packet, done) {
      ingestion.accept({ topic, payload, receivedAt: new Date(), qos: packet.qos, retain: packet.retain })
        .then(() => done(null, 0)).catch((error) => { dependencies.onError?.(error); done(error, 128); });
    },
  });
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  client.once('error', rejectReady);
  client.on('connect', () => client.subscribe(PPU_TOPIC, { qos: 1 }, (error) => error ? rejectReady(error) : resolveReady()));
  const timer = setInterval(() => void ingestion.drain(), config.retryIntervalMS);
  timer.unref?.();
  return { client, ingestion, spool, repository, ready, async close() {
    clearInterval(timer);
    await new Promise((resolve) => client.end(false, {}, resolve));
    await ingestion.drain();
    if (ownsRepository) await repository.close();
  } };
}
