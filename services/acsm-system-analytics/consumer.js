import mqtt from 'mqtt';
import { getActiveAcsmConfig } from '../../lib/acsm/config.js';
import { AcsmOperationalReadModel, JsonReadModelStore } from '../../lib/acsm/operationalReadModel.mjs';
import { ALL_SYSTEM_ANALYTICS_TOPICS, MANAGED_CPS_IDS } from './contracts.js';
import { loadConfig, validateConfig } from './config.js';
import { SystemAnalyticsService } from './service.js';
import { AtomicAnalyticsStore } from './store.js';
import { connectSystemAnalyticsMongo } from './mongodbStore.mjs';
import { listPpuOutboxEvents } from '../../services/governance/governanceStore.js';

export async function startSystemAnalyticsConsumer(config = loadConfig(), dependencies = {}) {
  validateConfig(config);
  const activeAcsm = dependencies.activeAcsm || getActiveAcsmConfig();
  const mongo = config.storage === 'mongodb'
    ? (dependencies.mongoConnection || await connectSystemAnalyticsMongo(config.mongo, dependencies.mongoOptions))
    : null;
  const readModel = dependencies.readModel || new AcsmOperationalReadModel({
    activeAcsm,
    persistence: config.storage === 'mongodb'
      ? (dependencies.persistence || mongo.readModelStore)
      : new JsonReadModelStore(config.readModelPath),
  });
  const service = dependencies.service || new SystemAnalyticsService({
    readModel,
    resultStore: dependencies.resultStore || (config.storage === 'mongodb'
      ? mongo.analyticsStore
      : new AtomicAnalyticsStore(config.resultPath)),
  });
  try {
    await service.recover();
    const ppuEvents = (dependencies.listPpuOutboxEvents || listPpuOutboxEvents)();
    await readModel.recoverPpuTransitions?.(ppuEvents);
    for (const cpsId of MANAGED_CPS_IDS) await readModel.registerCps({ cpsId, sourceMetadata: { source: 'activeAcsm', acsmId: activeAcsm.id } });
    await service.refresh?.();
  } catch (error) {
    await mongo?.close().catch(() => {});
    throw error;
  }

  const connect = dependencies.mqttConnect || mqtt.connect;
  const client = connect(config.mqttUrl, {
    clientId: config.mqttClientId, username: config.mqttUsername, password: config.mqttPassword,
    clean: false, protocolVersion: 5, reconnectPeriod: config.reconnectPeriodMs,
    properties: { sessionExpiryInterval: config.sessionExpirySeconds },
    customHandleAcks(topic, payload, packet, done) {
      service.accept({ topic, payload, qos: packet.qos, retain: packet.retain })
        .then(() => done(null, 0), (error) => done(error, 128));
    },
  });
  client.on('connect', () => client.subscribe(ALL_SYSTEM_ANALYTICS_TOPICS, { qos: 1 }, dependencies.onError));
  client.on('error', (error) => dependencies.onError?.(error));
  return { client, service, readModel, async close() {
    await new Promise((resolve) => client.end(false, {}, resolve));
    await mongo?.close();
  } };
}
