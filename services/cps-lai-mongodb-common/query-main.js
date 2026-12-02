import { createQueryServer, loadQueryApiConfig } from './query-api.js';
import { createOpenApi } from './openapi.js';

export async function startQueryApi({ MongoClient, env = process.env, prefix, cpsId, database, uri, appName, defaultPort, additionalRoutes = {} }) {
  const api = loadQueryApiConfig(env, prefix, defaultPort);
  if (!api.enabled) throw new Error(`${prefix}_QUERY_API_ENABLED is false; the query API was not started.`);
  if (!uri) throw new Error('MONGODB_URI is required.');
  const client = new MongoClient(uri, { appName: `${appName}-query-api`, readPreference: 'secondaryPreferred', retryWrites: false });
  await client.connect();
  const db = client.db(database);
  await db.command({ ping: 1 });
  const server = createQueryServer({ db, cpsId, auth: api.auth, openapi: createOpenApi(cpsId), additionalRoutes });
  server.on('close', () => void client.close());
  server.listen(api.port, api.host, () => process.stdout.write(`${cpsId} read-only query API listening on http://${api.host}:${api.port}\n`));
  return { server, client, db };
}
