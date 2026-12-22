const enabled = (v) => String(v || 'false').toLowerCase() === 'true';
export function loadConfig(env = process.env) {
  return Object.freeze({
    uri: String(env.MONGODB_URI || '').trim(), database: String(env.MONGODB_DATABASE || 'cpslai2_db').trim(),
    appName: 'cpslai2-mongodb-persistence', mqttUrl: String(env.CPSLAI2_MQTT_URL || '').trim(),
    operationalEnabled: enabled(env.CPSLAI2_MONGODB_OPERATIONAL_ENABLED), physicalEnabled: enabled(env.CPSLAI2_MONGODB_PHYSICAL_ENABLED), cognitiveEnabled: enabled(env.CPSLAI2_MONGODB_COGNITIVE_ENABLED),
    ppuEnabled: enabled(env.CPSLAI2_MONGODB_PPU_ENABLED), hcmEnabled: enabled(env.CPSLAI2_MONGODB_HCM_ENABLED),
    clientIds: { operational: 'cpslai2-mongodb-operational', physical:'cpslai2-mongodb-physical', cognitive: 'cpslai2-mongodb-cognitive', ppu: 'cpslai2-mongodb-ppu' },
    spool: { operational: './var/cpslai2-operational-pending.jsonl', physical:'./var/cpslai2-physical-pending.jsonl', cognitive: './var/cpslai2-cognitive-pending.jsonl', ppu: './var/cpslai2-ppu-pending.jsonl', hcm: './var/cpslai2-hcm-pending.jsonl' },
    deadLetter: { operational: './var/cpslai2-operational-rejected.jsonl', physical:'./var/cpslai2-physical-rejected.jsonl', cognitive: './var/cpslai2-cognitive-rejected.jsonl', ppu: './var/cpslai2-ppu-rejected.jsonl', hcm: './var/cpslai2-hcm-rejected.jsonl' },
  });
}
export function validateConfig(c, { test = false } = {}) {
  if (!c.uri) throw new Error('MONGODB_URI is required.');
  if (test && !/^cpslai2_db_test_[A-Za-z0-9_-]+$/.test(c.database)) throw new Error('Tests require cpslai2_db_test_*.');
  return c;
}
