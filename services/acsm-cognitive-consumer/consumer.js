import mqtt from 'mqtt';
import { PersistentSpool } from '../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateConfig } from './config.js';
import { CognitiveConsumerIngestion, createHcmApiClient } from './ingestion.js';

export const COGNITIVE_TOPIC = 'acsm/+/learning';

export async function startConsumer(config = loadConfig(), dependencies = {}) {
  validateConfig(config);
  const spool = dependencies.spool || new PersistentSpool(
    config.spoolPath,
    config.deadLetterPath,
    `${config.spoolPath}.completed.jsonl`,
  );
  await spool.load();
  const postKnowledge = dependencies.postKnowledge || createHcmApiClient({
    baseUrl: config.hcmApiBaseUrl,
    fetchImpl: dependencies.fetchImpl || fetch,
  });
  const ingestion = dependencies.ingestion || new CognitiveConsumerIngestion({
    spool, postKnowledge, onError: dependencies.onError || ((error) => console.error('[acsm-cognitive-consumer]', error.message)),
  });
  await ingestion.drain();

  const connect = dependencies.mqttConnect || mqtt.connect;
  const client = connect(config.mqttUrl, {
    clientId: config.mqttClientId,
    username: config.mqttUsername,
    password: config.mqttPassword,
    clean: false,
    protocolVersion: 5,
    reconnectPeriod: config.mqttReconnectPeriodMs,
    properties: { sessionExpiryInterval: config.mqttSessionExpirySeconds },
    customHandleAcks(topic, payload, packet, done) {
      ingestion.accept({ topic, payload, qos: packet.qos, retain: packet.retain })
        .then(() => done(null, 0))
        .catch((error) => done(error, 128));
    },
  });
  client.on('connect', () => client.subscribe(COGNITIVE_TOPIC, { qos: 1 }, (error) => {
    if (error) dependencies.onError?.(error);
  }));
  client.on('error', (error) => dependencies.onError?.(error));
  const retryTimer = setInterval(() => void ingestion.drain(), config.retryIntervalMs);
  retryTimer.unref?.();

  return {
    client, ingestion, spool,
    async close() {
      clearInterval(retryTimer);
      await new Promise((resolve) => client.end(false, {}, resolve));
      await ingestion.drain();
    },
  };
}
