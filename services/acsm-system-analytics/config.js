import { loadAcsmMongoConfig } from '../../lib/acsm/mongodbPersistence.mjs';

const enabled = (value) => String(value || '').trim().toLowerCase() === 'true';
const positive = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const loadAnalyticsStorageSelection = (env = process.env) => {
  const mode = String(env.ACSM_SYSTEM_ANALYTICS_STORAGE || 'json').trim().toLowerCase();
  if (!['json', 'mongodb'].includes(mode)) throw new Error('ACSM_SYSTEM_ANALYTICS_STORAGE_INVALID');
  return Object.freeze({ mode });
};

export const validateAnalyticsMongoConfig = (mongo) => {
  if (!mongo || mongo.enabled !== true) throw new Error('ACSM_SYSTEM_ANALYTICS_MONGODB_DISABLED');
  if (String(mongo.database || '').toLowerCase() !== 'acsm_ppu_lai_db') {
    throw new Error('ACSM_SYSTEM_ANALYTICS_MONGODB_DATABASE_MUST_BE_ACSM_PPU_LAI_DB');
  }
  let uri;
  try { uri = new URL(mongo.uri); } catch { throw new Error('ACSM_SYSTEM_ANALYTICS_MONGODB_URI_INVALID'); }
  const uriDatabase = decodeURIComponent(uri.pathname.replace(/^\/+/, ''));
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname.toLowerCase()) || (uri.port && uri.port !== '27017')) {
    throw new Error('ACSM_SYSTEM_ANALYTICS_MONGODB_LOOPBACK_REQUIRED');
  }
  if (uriDatabase && uriDatabase !== mongo.database) throw new Error('ACSM_SYSTEM_ANALYTICS_MONGODB_DATABASE_MISMATCH');
  return mongo;
};

export const loadConfig = (env = process.env) => Object.freeze({
  storage: loadAnalyticsStorageSelection(env).mode,
  mongo: loadAnalyticsStorageSelection(env).mode === 'mongodb'
    ? loadAcsmMongoConfig({ ...env, ACSM_MONGODB_DATABASE: env.ACSM_MONGODB_DATABASE || 'acsm_ppu_lai_db' })
    : null,
  enabled: enabled(env.ACSM_SYSTEM_ANALYTICS_ENABLED),
  mqttUrl: String(env.ACSM_SYSTEM_ANALYTICS_MQTT_URL || env.MQTT_URL || '').trim(),
  mqttUsername: String(env.ACSM_SYSTEM_ANALYTICS_MQTT_USERNAME || env.MQTT_USERNAME || '').trim() || undefined,
  mqttPassword: String(env.ACSM_SYSTEM_ANALYTICS_MQTT_PASSWORD || env.MQTT_PASSWORD || '').trim() || undefined,
  mqttClientId: String(env.ACSM_SYSTEM_ANALYTICS_MQTT_CLIENT_ID || 'acsm-system-analytics').trim(),
  reconnectPeriodMs: positive(env.ACSM_SYSTEM_ANALYTICS_RECONNECT_MS, 2000),
  sessionExpirySeconds: positive(env.ACSM_SYSTEM_ANALYTICS_SESSION_EXPIRY_SECONDS, 86400),
  readModelPath: String(env.ACSM_SYSTEM_ANALYTICS_READ_MODEL_PATH || './var/acsm-system-read-model.json').trim(),
  resultPath: String(env.ACSM_SYSTEM_ANALYTICS_RESULT_PATH || './var/acsm-system-analytics.json').trim(),
  httpHost: String(env.ACSM_SYSTEM_ANALYTICS_HTTP_HOST || '127.0.0.1').trim(),
  httpPort: positive(env.ACSM_SYSTEM_ANALYTICS_HTTP_PORT, 3091),
  apiToken: String(env.ACSM_SYSTEM_ANALYTICS_API_TOKEN || '').trim() || undefined,
});

export const validateConfig = (config) => {
  if (!config.enabled) throw new Error('ACSM system analytics is disabled. Set ACSM_SYSTEM_ANALYTICS_ENABLED=true to opt in.');
  if (!config.mqttUrl) throw new Error('ACSM_SYSTEM_ANALYTICS_MQTT_URL or MQTT_URL is required.');
  if (!config.readModelPath || !config.resultPath) throw new Error('Read model and result persistence paths are required.');
  if (!['json', 'mongodb'].includes(config.storage || 'json')) throw new Error('ACSM_SYSTEM_ANALYTICS_STORAGE_INVALID');
  if (config.storage === 'mongodb') validateAnalyticsMongoConfig(config.mongo);
  return config;
};
