import { createServer } from 'node:http';
import mongodb from '../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js';
import { loadConfig, validateConfig } from './config.js';
import { createAcsmSystemHandler } from './facade.js';

const config = validateConfig(loadConfig());
const client = new mongodb.MongoClient(config.mongoUri, {
  appName: 'acsm-system-data-space-api',
  readPreference: 'secondaryPreferred',
  retryWrites: false,
});

await client.connect();
const db = client.db(config.database);
await db.command({ ping: 1 });
const server = createServer(createAcsmSystemHandler({ db, token: config.token }));
server.on('close', () => void client.close());
server.listen(config.port, config.host, () => process.stdout.write(`acsm-ppu-lai read-only API listening on http://${config.host}:${config.port}\n`));
