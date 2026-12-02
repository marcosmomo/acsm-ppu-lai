import { ACSM_MONGODB_SCHEMA_MODES, connectAcsmMongo, loadAcsmMongoConfig } from './mongodbPersistence.mjs';
import { loadInstalledAcsmMongoClientFactory } from './hcmMongoPersistence.mjs';
import { ACSM_DATA_SPACE_COLLECTIONS } from './dataSpaceQuery.mjs';

let connectionPromise;

export async function connectAcsmDataSpaceMongo(env = process.env, { clientFactory } = {}) {
  const config = loadAcsmMongoConfig(env);
  if (config.database !== 'acsm_ppu_lai_db') throw new Error('ACSM_DATA_SPACE_DATABASE_MUST_BE_ACSM_PPU_LAI_DB');
  let replicaSet;
  try { replicaSet = new URL(config.uri).searchParams.get('replicaSet'); } catch { throw new Error('ACSM_MONGODB_REPLICA_SET_URI_REQUIRED'); }
  if (!replicaSet) throw new Error('ACSM_MONGODB_REPLICA_SET_URI_REQUIRED');
  return connectAcsmMongo({ ...config, enabled: true, appName: 'acsm-data-space-query' }, {
    clientFactory: clientFactory || await loadInstalledAcsmMongoClientFactory(),
    collections: ACSM_DATA_SPACE_COLLECTIONS,
    requiredReplicaSet: replicaSet,
    schemaMode: ACSM_MONGODB_SCHEMA_MODES.RUNTIME,
  });
}

export function getAcsmDataSpaceMongo(env = process.env) {
  connectionPromise ||= connectAcsmDataSpaceMongo(env);
  return connectionPromise;
}

export function resetAcsmDataSpaceMongoForTests() { connectionPromise = undefined; }
