import mqtt from 'mqtt';
import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { TOPICS } from '../../cps-lai-01-persistence/src/contracts.js';
import { loadConfig, validateIngestionConfig } from './config.js';
import { CpsLai1MongoRepository } from './repository.js';
import { OperationalIngestion } from './operational-ingestion.js';

export async function startOperationalConsumer(config = loadConfig(), dependencies = {}) {
  validateIngestionConfig(config); // Happens before repository or broker connection.
  const repository = dependencies.repository || new CpsLai1MongoRepository(config);
  const spool = dependencies.spool || new PersistentSpool(config.spoolPath, config.deadLetterPath);
  const mqttConnect = dependencies.mqttConnect || mqtt.connect;
  let ownsRepository = !dependencies.repository;

  if (ownsRepository) await repository.connect({ initialize: true });
  await spool.load();
  const ingestion = new OperationalIngestion({
    repository, spool, maxEvidenceAgeMS: config.maxEvidenceAgeMS,
    onError: dependencies.onError || ((error) => console.error('[cpslai1-mongodb-ingestion]', error.message)),
  });
  await ingestion.drain();

  const mqttOptions = {
    clientId: config.mqttClientId,
    username: config.mqttUsername,
    password: config.mqttPassword,
    clean: false,
    protocolVersion: config.mqttProtocolVersion,
    customHandleAcks(topic, payload, packet, done) {
      ingestion.accept({ topic, payload, receivedAt: new Date(), qos: packet.qos, retain: packet.retain })
        .then(() => done(null, 0))
        .catch((error) => { dependencies.onError?.(error); done(error, 128); });
    },
  };
  mqttOptions.properties = { sessionExpiryInterval: config.mqttSessionExpirySeconds };
  //const client = mqttConnect(config.mqttUrl, mqttOptions);



  const client = mqttConnect(config.mqttUrl, mqttOptions);

  // Ingestao de mensagens MQTT com QoS 0.
  // QoS 1 e 2 continuam tratados por customHandleAcks.
  client.on('message', (topic, payload, packet) => {
    if (packet.qos !== 0) return;

    ingestion.accept({
      topic,
      payload,
      receivedAt: new Date(),
      qos: packet.qos,
      retain: packet.retain
    }).catch((error) => {
      console.error(
        '[cpslai1-mongodb-ingestion]',
        error.message
      );
    });
  });


  

  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  client.once('error', rejectReady);
  client.on('connect', () => client.subscribe(TOPICS, { qos: 1 }, (error) => {
    if (error) rejectReady(error);
    else resolveReady();
  }));
  const timer = setInterval(() => void ingestion.drain(), config.retryIntervalMS);
  timer.unref?.();

  return {
    client, ingestion, spool, repository, ready,
    async close() {
      clearInterval(timer);
      await new Promise((resolve) => client.end(false, {}, resolve));
      await ingestion.drain();
      if (ownsRepository) await repository.close();
    },
  };
}
