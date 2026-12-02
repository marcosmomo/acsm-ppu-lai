import mongodb from '../../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js';
import { startQueryApi } from '../../cps-lai-mongodb-common/query-main.js';
import { loadConfig, validateConfig } from './config.js';
import { createCpsLai3SidecarRoutes } from './sidecar-facade.js';

const config = validateConfig(loadConfig());
if (config.database !== 'cpslai3_db') throw new Error('CPS-LAI-03 query API must use cpslai3_db.');
startQueryApi({
  MongoClient: mongodb.MongoClient,
  prefix: 'CPSLAI3',
  cpsId: 'cpslai3',
  database: config.database,
  uri: config.uri,
  appName: config.appName,
  defaultPort: 3103,
  additionalRoutes: createCpsLai3SidecarRoutes(),
})
  .catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
