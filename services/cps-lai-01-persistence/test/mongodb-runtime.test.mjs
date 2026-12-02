import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig, validateRuntimeConfig } from '../src/config.js';
import { startService } from '../src/index.js';

test('native persistence defaults to the Windows MongoDB and LAI Mosquitto; MySQL settings are ignored', () => {
  const config = loadConfig({ MYSQL_URL: 'mysql://must-not-be-used' });
  assert.equal(config.mongoUri, 'mongodb://127.0.0.1:27017');
  assert.equal(config.mongoDatabase, 'cpslai1_db');
  assert.equal(config.mqttUrl, 'mqtt://127.0.0.1:1885');
  assert.equal('mysqlUrl' in config, false);
  assert.doesNotThrow(() => validateRuntimeConfig(config));
  assert.throws(() => validateRuntimeConfig({ ...config, mongoDatabase: 'cpslai2_db' }), /only write to cpslai1_db/);
});

test('native persistence remains opt-in and rejects startup without MQTT activation', async () => {
  const config = loadConfig({});
  let attemptedConnect = false;
  await assert.rejects(startService(config, { startConsumer: async () => { attemptedConnect = true; } }), /ingestion is disabled/);
  assert.equal(attemptedConnect, false);
});
