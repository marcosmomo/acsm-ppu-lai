import { MongoClient } from 'mongodb';
import { ACSM_MONGODB_COLLECTIONS } from '../../../lib/acsm/mongodbPersistence.mjs';

export const SYSTEM_DATABASE = 'acsm_ppu_lai_db';

export function validateSystemMongoUri(value = 'mongodb://127.0.0.1:27017') {
  let uri;
  try { uri = new URL(value); } catch { throw new Error('SYSTEM_MONGODB_URI_INVALID'); }
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname.toLowerCase()) || (uri.port && uri.port !== '27017')) {
    throw new Error('SYSTEM_MONGODB_LOOPBACK_REQUIRED');
  }
  return value;
}

export async function bootstrapSystemDatabase({
  uri = process.env.ACSM_MONGODB_URI || 'mongodb://127.0.0.1:27017',
  clientFactory = (value, options) => new MongoClient(value, options),
} = {}) {
  validateSystemMongoUri(uri);
  const client = clientFactory(uri, { appName: 'acsm-ppu-lai-system-store-bootstrap' });
  await client.connect();
  try {
    const db = client.db(SYSTEM_DATABASE);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
    const created = [];
    for (const name of ACSM_MONGODB_COLLECTIONS) {
      if (existing.has(name)) continue;
      await db.createCollection(name, {
        validator: { $jsonSchema: { bsonType: 'object', required: ['_id'], properties: { _id: { bsonType: ['string', 'objectId'] } } } },
        validationLevel: 'strict',
        validationAction: 'error',
      });
      created.push(name);
    }
    return { database: SYSTEM_DATABASE, collections: ACSM_MONGODB_COLLECTIONS, created };
  } finally {
    await client.close();
  }
}

if (process.argv[1] && process.argv[1].endsWith('system-db-bootstrap.js')) {
  bootstrapSystemDatabase().then(({ database, collections, created }) => {
    process.stdout.write(JSON.stringify({ database, collectionCount: collections.length, createdCount: created.length }) + '\n');
  }).catch((error) => {
    process.stderr.write(`${error.code || error.message}\n`);
    process.exitCode = 1;
  });
}
