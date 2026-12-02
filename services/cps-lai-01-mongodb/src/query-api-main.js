import { MongoClient } from 'mongodb';
import { startQueryApi } from '../../cps-lai-mongodb-common/query-main.js';
import { loadConfig, validateConfig } from './config.js';
import { createCpsLai1SidecarRoutes } from './sidecar-facade.js';

const config = validateConfig(loadConfig());
startQueryApi({
  MongoClient,
  prefix: 'CPSLAI1',
  cpsId: 'cpslai1',
  database: config.database,
  uri: config.uri,
  appName: config.appName,
  defaultPort: 3101,
  additionalRoutes: createCpsLai1SidecarRoutes(),
})
  .catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
