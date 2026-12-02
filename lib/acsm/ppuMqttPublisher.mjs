import { isPpuOutboxEntryDue } from './ppuOutbox.mjs';
import mqtt from 'mqtt';

export const PPU_MQTT_PUBLISH_FLAG = 'PPU_MQTT_PUBLISH_ENABLED';

export const isPpuMqttPublishingEnabled = (env = process.env) =>
  String(env?.[PPU_MQTT_PUBLISH_FLAG] || '').trim().toLowerCase() === 'true';

const publish = (client, topic, payload) => new Promise((resolve, reject) => {
  client.publish(topic, payload, { qos: 1, retain: false }, (error) => error ? reject(error) : resolve());
});

export async function publishPendingPpuEvents({
  client,
  repository,
  enabled = isPpuMqttPublishingEnabled(),
  now = new Date(),
  maxAttempts = 5,
  retryDelayMs = 30_000,
  eventFilter = null,
} = {}) {
  if (!enabled) return { enabled: false, attempted: 0, published: 0, failed: 0 };
  if (!client?.publish) throw new Error('An injected MQTT client is required.');
  if (!repository?.list || !repository?.markPublished || !repository?.markFailed) {
    throw new Error('A PPU outbox repository is required.');
  }

  const due = (await repository.list()).filter((entry) =>
    (!eventFilter || eventFilter(entry)) && isPpuOutboxEntryDue(entry, { now, maxAttempts })
  );
  const result = { enabled: true, attempted: 0, published: 0, failed: 0 };
  for (const entry of due) {
    result.attempted += 1;
    try {
      await publish(client, entry.topic, JSON.stringify(entry.payload));
      await repository.markPublished(entry.eventId, { now });
      result.published += 1;
    } catch (error) {
      await repository.markFailed(entry.eventId, error, { now, retryDelayMs });
      result.failed += 1;
      // A lifecycle cycle is ordered evidence. If an earlier fact is not delivered,
      // don't publish a later fact from that same scoped batch out of sequence.
      if (eventFilter) break;
    }
  }
  return result;
}

export async function publishPendingPpuEventsWithLocalClient({
  repository,
  env = process.env,
  eventFilter = null,
} = {}) {
  const mqttUrl = String(env.CPSLAI1_MQTT_URL || env.MQTT_URL || 'mqtt://127.0.0.1:1883').trim();
  const client = mqtt.connect(mqttUrl, {
    protocolVersion: 5,
    clean: true,
    clientId: `acsm-ppu-outbox-${process.pid}-${Date.now()}`,
    username: String(env.CPSLAI1_MQTT_USERNAME || env.MQTT_USERNAME || '').trim() || undefined,
    password: String(env.CPSLAI1_MQTT_PASSWORD || env.MQTT_PASSWORD || '').trim() || undefined,
    connectTimeout: 5000,
    reconnectPeriod: 0,
  });
  try {
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('error', reject);
    });
    return await publishPendingPpuEvents({ client, repository, enabled: true, eventFilter });
  } finally {
    await new Promise((resolve) => client.end(false, {}, resolve));
  }
}
