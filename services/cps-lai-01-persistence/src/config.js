const positiveInt = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
};

export function loadConfig(env = process.env) {
  return Object.freeze({
    cpsId: env.CPS_ID || 'cpslai1',
    mqttUrl: env.MQTT_URL || env.CPSLAI1_MQTT_URL || 'mqtt://127.0.0.1:1885',
    mqttClientId: env.MQTT_CLIENT_ID || 'cpslai1-persistence',
    mqttUsername: env.MQTT_USERNAME || undefined,
    mqttPassword: env.MQTT_PASSWORD || undefined,
    mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    mongoDatabase: env.MONGODB_DATABASE || 'cpslai1_db',
    mongoAppName: env.MONGODB_APP_NAME || 'cpslai1-persistence',
    spoolPath: env.PERSISTENCE_SPOOL_PATH || './var/pending.jsonl',
    deadLetterPath: env.PERSISTENCE_DEAD_LETTER_PATH || './var/rejected.jsonl',
    sessionExpirySeconds: positiveInt(env.MQTT_SESSION_EXPIRY_SECONDS, 86400),
    reconnectPeriodMs: positiveInt(env.MQTT_RECONNECT_PERIOD_MS, 2000),
    retryPeriodMs: positiveInt(env.PERSISTENCE_RETRY_PERIOD_MS, 3000),
    maxEvidenceAgeMs: positiveInt(env.PERSISTENCE_MAX_EVIDENCE_AGE_MS, 15000),
    httpPort: positiveInt(env.PORT, 3011),
    enableMqtt: env.PERSISTENCE_ENABLE_MQTT === 'true',
    enablePpuEvents: env.PERSISTENCE_ENABLE_PPU_EVENTS === 'true',
  });
}

export function validateRuntimeConfig(config) {
  const missing = ['mqttUrl', 'mongoUri', 'mongoDatabase'].filter((key) => !config[key]);
  if (missing.length) throw new Error(`Missing required configuration: ${missing.join(', ')}`);
  if (config.cpsId !== 'cpslai1') throw new Error('This service may only own cpslai1 data.');
  let mongo;
  try { mongo = new URL(config.mongoUri); } catch { throw new Error('MONGODB_URI must be a valid MongoDB URL.'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(mongo.protocol)) throw new Error('MONGODB_URI must use mongodb or mongodb+srv.');
  if (config.mongoDatabase !== 'cpslai1_db') throw new Error('This service may only write to cpslai1_db.');
  return config;
}
