import mqtt from 'mqtt';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { OUTPUT_TOPIC } from '../../cps-lai-01-cognitive/contracts.js';
import { loadConfig, validateCognitiveIngestionConfig } from './config.js';
import { CpsLai1MongoRepository } from './repository.js';
import { CognitiveIngestion } from './cognitive-ingestion.js';

export async function startCognitiveConsumer(config = loadConfig(), dependencies = {}) {
  validateCognitiveIngestionConfig(config);
  const repository = dependencies.repository || new CpsLai1MongoRepository(config);
  const ownsRepository = !dependencies.repository;
  if (ownsRepository) await repository.connect({ initialize: true });
  const spool = dependencies.spool || new PersistentSpool(config.cognitiveSpoolPath, config.cognitiveDeadLetterPath);
  await spool.load();
  const ingestion = new CognitiveIngestion({ repository, spool, onError: dependencies.onError || ((error) => console.error('[cpslai1-cognitive-ingestion]', error.message)) });
  await ingestion.drain();

  const connect = dependencies.mqttConnect || mqtt.connect;
  const client = connect(config.mqttUrl, {
    clientId: config.cognitiveMqttClientId, username: config.mqttUsername, password: config.mqttPassword,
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
  client.on('connect', () => client.subscribe(OUTPUT_TOPIC, { qos: 1 }, (error) => error ? rejectReady(error) : resolveReady()));
  const timer = setInterval(() => void ingestion.drain(), config.retryIntervalMS);
  timer.unref?.();

  return { client, ingestion, spool, repository, ready, async close() {
    clearInterval(timer);
    await new Promise((resolve) => client.end(false, {}, resolve));
    await ingestion.drain();
    if (ownsRepository) await repository.close();
  } };
}
