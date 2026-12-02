const DATABASE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

const positiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export function loadConfig(env = process.env) {
  return Object.freeze({
    uri: String(env.MONGODB_URI || '').trim(),
    database: String(env.MONGODB_DATABASE || 'cpslai1_db').trim(),
    appName: String(env.MONGODB_APP_NAME || 'cpslai1-mongodb-persistence').trim(),
    connectTimeoutMS: positiveInteger(env.MONGODB_CONNECT_TIMEOUT_MS, 5000),
    ingestionEnabled: String(env.CPSLAI1_MONGODB_INGESTION_ENABLED || 'false').toLowerCase() === 'true',
    mqttUrl: String(env.CPSLAI1_MQTT_URL || '').trim(),
    mqttClientId: String(env.CPSLAI1_MONGODB_MQTT_CLIENT_ID || 'cpslai1-mongodb-ingestion').trim(),
    mqttUsername: String(env.CPSLAI1_MQTT_USERNAME || '').trim() || undefined,
    mqttPassword: String(env.CPSLAI1_MQTT_PASSWORD || '').trim() || undefined,
    mqttSessionExpirySeconds: positiveInteger(env.CPSLAI1_MQTT_SESSION_EXPIRY_SECONDS, 86400),
    mqttProtocolVersion: 5,
    retryIntervalMS: positiveInteger(env.CPSLAI1_MONGODB_RETRY_INTERVAL_MS, 5000),
    maxEvidenceAgeMS: positiveInteger(env.CPSLAI1_MAX_EVIDENCE_AGE_MS, 15000),
    spoolPath: String(env.CPSLAI1_MONGODB_SPOOL_PATH || './var/operational-pending.jsonl').trim(),
    deadLetterPath: String(env.CPSLAI1_MONGODB_DEAD_LETTER_PATH || './var/operational-rejected.jsonl').trim(),
    cognitiveIngestionEnabled: String(env.CPSLAI1_MONGODB_COGNITIVE_INGESTION_ENABLED || 'false').toLowerCase() === 'true',
    cognitiveMqttClientId: String(env.CPSLAI1_MONGODB_COGNITIVE_MQTT_CLIENT_ID || 'cpslai1-mongodb-cognitive-ingestion').trim(),
    cognitiveSpoolPath: String(env.CPSLAI1_MONGODB_COGNITIVE_SPOOL_PATH || './var/cognitive-pending.jsonl').trim(),
    cognitiveDeadLetterPath: String(env.CPSLAI1_MONGODB_COGNITIVE_DEAD_LETTER_PATH || './var/cognitive-rejected.jsonl').trim(),
    ppuIngestionEnabled: String(env.CPSLAI1_MONGODB_PPU_INGESTION_ENABLED || 'false').toLowerCase() === 'true',
    ppuMqttClientId: String(env.CPSLAI1_MONGODB_PPU_MQTT_CLIENT_ID || 'cpslai1-mongodb-ppu-ingestion').trim(),
    ppuSpoolPath: String(env.CPSLAI1_MONGODB_PPU_SPOOL_PATH || './var/ppu-pending.jsonl').trim(),
    ppuDeadLetterPath: String(env.CPSLAI1_MONGODB_PPU_DEAD_LETTER_PATH || './var/ppu-rejected.jsonl').trim(),
    hcmIngestionEnabled: String(env.CPSLAI1_MONGODB_HCM_INGESTION_ENABLED || 'false').toLowerCase() === 'true',
    hcmSpoolPath: String(env.CPSLAI1_MONGODB_HCM_SPOOL_PATH || './var/hcm-pending.jsonl').trim(),
    hcmDeadLetterPath: String(env.CPSLAI1_MONGODB_HCM_DEAD_LETTER_PATH || './var/hcm-rejected.jsonl').trim(),
  });
}

export function validateConfig(config, { requireTestDatabase = false } = {}) {
  if (!config.uri) throw new Error('MONGODB_URI is required.');
  if (!DATABASE_NAME.test(config.database)) throw new Error('MONGODB_DATABASE is invalid.');
  if (requireTestDatabase && !/^cpslai1_db_test_[A-Za-z0-9_-]+$/.test(config.database)) {
    throw new Error('MongoDB integration tests require an isolated cpslai1_db_test_* database.');
  }
  return config;
}

export function validateIngestionConfig(config) {
  validateConfig(config);
  if (!config.ingestionEnabled) throw new Error('MongoDB operational ingestion is disabled. Set CPSLAI1_MONGODB_INGESTION_ENABLED=true to opt in.');
  if (!config.mqttUrl) throw new Error('CPSLAI1_MQTT_URL is required when ingestion is enabled.');
  if (config.mqttProtocolVersion !== 5) throw new Error('MQTT 5 is required for durable acknowledgement control.');
  if (!config.spoolPath || !config.deadLetterPath) throw new Error('Durable spool paths are required.');
  return config;
}

export function validateCognitiveIngestionConfig(config) {
  validateConfig(config);
  if (!config.cognitiveIngestionEnabled) throw new Error('MongoDB cognitive ingestion is disabled. Set CPSLAI1_MONGODB_COGNITIVE_INGESTION_ENABLED=true to opt in.');
  if (!config.mqttUrl) throw new Error('CPSLAI1_MQTT_URL is required when cognitive ingestion is enabled.');
  if (config.mqttProtocolVersion !== 5) throw new Error('MQTT 5 is required for durable acknowledgement control.');
  if (!config.cognitiveSpoolPath || !config.cognitiveDeadLetterPath) throw new Error('Durable cognitive spool paths are required.');
  return config;
}

export function validatePpuIngestionConfig(config) {
  validateConfig(config);
  if (!config.ppuIngestionEnabled) throw new Error('MongoDB PPU ingestion is disabled. Set CPSLAI1_MONGODB_PPU_INGESTION_ENABLED=true to opt in.');
  if (!config.mqttUrl) throw new Error('CPSLAI1_MQTT_URL is required when PPU ingestion is enabled.');
  if (config.mqttProtocolVersion !== 5) throw new Error('MQTT 5 is required for durable acknowledgement control.');
  if (!config.ppuSpoolPath || !config.ppuDeadLetterPath) throw new Error('Durable PPU spool paths are required.');
  return config;
}

export function validateHcmIngestionConfig(config) {
  validateConfig(config);
  if (!config.hcmIngestionEnabled) throw new Error('MongoDB HCM ingestion is disabled. Set CPSLAI1_MONGODB_HCM_INGESTION_ENABLED=true to opt in.');
  if (!config.hcmSpoolPath || !config.hcmDeadLetterPath) throw new Error('Durable HCM spool paths are required.');
  return config;
}
