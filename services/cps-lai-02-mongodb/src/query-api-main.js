import mongodb from '../../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js';
import { startQueryApi } from '../../cps-lai-mongodb-common/query-main.js';
import { loadConfig, validateConfig } from './config.js';
import { createCpsLai2SidecarRoutes } from './sidecar-facade.js';

const config = validateConfig(loadConfig());
if (config.database !== 'cpslai2_db') throw new Error('CPS-LAI-02 query API must use cpslai2_db.');
startQueryApi({
  MongoClient: mongodb.MongoClient,
  prefix: 'CPSLAI2',
  cpsId: 'cpslai2',
  database: config.database,
  uri: config.uri,
  appName: config.appName,
  defaultPort: 3102,
  additionalRoutes: createCpsLai2SidecarRoutes(),
})
  .catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
