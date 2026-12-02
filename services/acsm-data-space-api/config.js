const enabled = (value) => String(value ?? '').trim().toLowerCase() === 'true';

export function loadConfig(env = process.env) {
  return Object.freeze({
    enabled: enabled(env.ACSM_SYSTEM_QUERY_API_ENABLED),
    host: String(env.ACSM_SYSTEM_QUERY_API_HOST || '127.0.0.1').trim(),
    port: Number.parseInt(env.ACSM_SYSTEM_QUERY_API_PORT || '3110', 10),
    token: String(env.ACSM_SYSTEM_QUERY_API_TOKEN || ''),
    mongoUri: String(env.ACSM_MONGODB_URI || 'mongodb://127.0.0.1:27017').trim(),
    database: String(env.ACSM_MONGODB_DATABASE || 'acsm_ppu_lai_db').trim(),
  });
}

export function validateConfig(config) {
  if (!config.enabled) throw new Error('ACSM_SYSTEM_QUERY_API_ENABLED is false.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(config.host.toLowerCase())) throw new Error('ACSM system query API must bind to loopback.');
  if (!Number.isInteger(config.port) || config.port !== 3110) throw new Error('ACSM system query API must use port 3110.');
  if (!config.token || config.token.length < 32 || config.token === 'demo') throw new Error('ACSM_SYSTEM_QUERY_API_TOKEN must be a strong non-demo token.');
  if (config.database !== 'acsm_ppu_lai_db') throw new Error('ACSM system query API must use acsm_ppu_lai_db.');
  let mongo;
  try { mongo = new URL(config.mongoUri); } catch { throw new Error('ACSM_MONGODB_URI is invalid.'); }
  if (mongo.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(mongo.hostname.toLowerCase()) || (mongo.port && mongo.port !== '27017')) {
    throw new Error('ACSM MongoDB must use loopback port 27017.');
  }
  return config;
}
