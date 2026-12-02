import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, validateRuntimeConfig } from './config.js';
import { startOperationalConsumer } from '../../cps-lai-01-mongodb/src/consumer.js';
import { loadConfig as loadMongoConfig } from '../../cps-lai-01-mongodb/src/config.js';

const parseDate = (value, field) => {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw Object.assign(new Error(`${field}_invalid`), { statusCode: 400 });
  return date;
};

function buildMongoConfig(config) {
  return loadMongoConfig({
    MONGODB_URI: config.mongoUri,
    MONGODB_DATABASE: config.mongoDatabase,
    MONGODB_APP_NAME: config.mongoAppName,
    CPSLAI1_MONGODB_INGESTION_ENABLED: String(config.enableMqtt),
    CPSLAI1_MQTT_URL: config.mqttUrl,
    CPSLAI1_MONGODB_MQTT_CLIENT_ID: config.mqttClientId,
    CPSLAI1_MQTT_USERNAME: config.mqttUsername,
    CPSLAI1_MQTT_PASSWORD: config.mqttPassword,
    CPSLAI1_MONGODB_SPOOL_PATH: config.spoolPath,
    CPSLAI1_MONGODB_DEAD_LETTER_PATH: config.deadLetterPath,
    CPSLAI1_MAX_EVIDENCE_AGE_MS: String(config.maxEvidenceAgeMs),
    CPSLAI1_MONGODB_RETRY_INTERVAL_MS: String(config.retryPeriodMs),
    CPSLAI1_MQTT_SESSION_EXPIRY_SECONDS: String(config.sessionExpirySeconds),
  });
}

export async function startService(config = loadConfig(), dependencies = {}) {
  validateRuntimeConfig(config);
  if (!config.enableMqtt) throw new Error('MQTT ingestion is disabled. Set PERSISTENCE_ENABLE_MQTT=true only for the native MongoDB service.');

  const consumer = await (dependencies.startConsumer || startOperationalConsumer)(buildMongoConfig(config), dependencies);
  try {
    await consumer.ready;
    const server = http.createServer(async (request, response) => {
      const url = new URL(request.url, 'http://127.0.0.1');
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      if (request.method === 'GET' && url.pathname === '/health') {
        let databaseReady = false;
        try { await consumer.repository.db.command({ ping: 1 }); databaseReady = true; } catch { /* report unavailable */ }
        const mqttConnected = Boolean(consumer.client.connected);
        const ok = databaseReady && mqttConnected;
        response.writeHead(ok ? 200 : 503);
        response.end(JSON.stringify({
          service: 'cpslai1-persistence', cpsId: 'cpslai1', persistence: 'mongodb',
          database: config.mongoDatabase, mqttConnected, databaseReady,
          pending: consumer.spool.size(),
        }));
        return;
      }
      if (request.method === 'GET' && url.pathname.startsWith('/v1/history/')) {
        try {
          const kind = url.pathname.slice('/v1/history/'.length);
          const recordType = ({ telemetry: 'telemetry', status: 'operational_state', oee: 'oee', health: 'health' })[kind];
          if (!recordType) throw Object.assign(new Error('history_kind_unsupported'), { statusCode: 400 });
          const from = parseDate(url.searchParams.get('from'), 'from');
          const to = parseDate(url.searchParams.get('to'), 'to');
          if (from && to && from >= to) throw Object.assign(new Error('history_range_invalid'), { statusCode: 400 });
          const limitValue = Number(url.searchParams.get('limit') || 100);
          const offsetValue = Number(url.searchParams.get('offset') || 0);
          if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 500 || !Number.isInteger(offsetValue) || offsetValue < 0 || offsetValue > 100000) {
            throw Object.assign(new Error('history_pagination_invalid'), { statusCode: 400 });
          }
          const filter = { cpsId: 'cpslai1', recordType };
          if (from || to) filter.sourceTimestamp = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
          if (kind === 'telemetry' && url.searchParams.has('signal')) filter['projection.samples.signalKey'] = url.searchParams.get('signal');
          const items = await consumer.repository.collection('operational_records')
            .find(filter, { projection: { _id: 0 } })
            .sort({ sourceTimestamp: -1, recordId: -1 }).skip(offsetValue).limit(limitValue + 1).toArray();
          const hasMore = items.length > limitValue;
          if (hasMore) items.pop();
          response.writeHead(200);
          response.end(JSON.stringify({ cpsId: 'cpslai1', kind, count: items.length, limit: limitValue, nextCursor: null, hasMore, items, records: items }));
        } catch (error) {
          const status = error.statusCode || 500;
          response.writeHead(status);
          response.end(JSON.stringify({ error: status === 400 ? error.message : 'history_query_failed' }));
        }
        return;
      }
      response.writeHead(404);
      response.end(JSON.stringify({ error: 'not_found' }));
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.httpPort, '127.0.0.1', resolve);
    });
    return async () => {
      await new Promise((resolve) => server.close(resolve));
      await consumer.close();
    };
  } catch (error) {
    await consumer.close().catch(() => {});
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startService().then((shutdown) => {
    const stop = () => { void shutdown().finally(() => process.exit(0)); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }).catch((error) => {
    process.stderr.write(`${error.code || error.message}\n`);
    process.exitCode = 1;
  });
}
