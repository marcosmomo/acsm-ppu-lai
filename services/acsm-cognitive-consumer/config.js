import { resolveCognitiveHcmIngestionOwner } from '../../lib/acsm/cognitiveHcmIngestionOwner.mjs';

const enabled = (value) => String(value || '').trim().toLowerCase() === 'true';
const positiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const loadConfig = (env = process.env) => Object.freeze({
  enabled: enabled(env.ACSM_COGNITIVE_CONSUMER_ENABLED),
  ingestionOwner: resolveCognitiveHcmIngestionOwner(env),
  mqttUrl: String(env.ACSM_COGNITIVE_MQTT_URL || env.MQTT_URL || '').trim(),
  mqttUsername: String(env.ACSM_COGNITIVE_MQTT_USERNAME || env.MQTT_USERNAME || '').trim() || undefined,
  mqttPassword: String(env.ACSM_COGNITIVE_MQTT_PASSWORD || env.MQTT_PASSWORD || '').trim() || undefined,
  mqttClientId: String(env.ACSM_COGNITIVE_MQTT_CLIENT_ID || 'acsm-cognitive-hcm-consumer').trim(),
  mqttSessionExpirySeconds: positiveInteger(env.ACSM_COGNITIVE_MQTT_SESSION_EXPIRY_SECONDS, 86400),
  mqttReconnectPeriodMs: positiveInteger(env.ACSM_COGNITIVE_MQTT_RECONNECT_PERIOD_MS, 2000),
  hcmApiBaseUrl: String(env.ACSM_HCM_API_BASE_URL || '').trim().replace(/\/$/, ''),
  spoolPath: String(env.ACSM_COGNITIVE_SPOOL_PATH || './var/acsm-cognitive-pending.jsonl').trim(),
  deadLetterPath: String(env.ACSM_COGNITIVE_DEAD_LETTER_PATH || './var/acsm-cognitive-rejected.jsonl').trim(),
  retryIntervalMs: positiveInteger(env.ACSM_COGNITIVE_RETRY_INTERVAL_MS, 5000),
});

export const validateConfig = (config) => {
  if (!config.enabled) throw new Error('ACSM cognitive consumer is disabled. Set ACSM_COGNITIVE_CONSUMER_ENABLED=true to opt in.');
  if (config.ingestionOwner !== 'backend') {
    throw new Error('ACSM cognitive consumer requires ACSM_COGNITIVE_HCM_INGESTION_OWNER=backend.');
  }
  if (!config.mqttUrl) throw new Error('ACSM_COGNITIVE_MQTT_URL or MQTT_URL is required.');
  if (!config.hcmApiBaseUrl) throw new Error('ACSM_HCM_API_BASE_URL is required.');
  if (!config.mqttClientId) throw new Error('ACSM_COGNITIVE_MQTT_CLIENT_ID is required.');
  if (!config.spoolPath || !config.deadLetterPath) throw new Error('Durable spool and dead-letter paths are required.');
  return config;
};
