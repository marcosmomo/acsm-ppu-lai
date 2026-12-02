import { PersistentSpool } from '../../cps-lai-01-persistence/src/spool.js';
import { loadConfig, validateHcmIngestionConfig } from './config.js';
import { HcmIngestion } from './hcm-ingestion.js';
import { CpsLai1MongoRepository } from './repository.js';

export async function startHcmPersistence(config = loadConfig(), dependencies = {}) {
  validateHcmIngestionConfig(config);
  const repository = dependencies.repository || new CpsLai1MongoRepository(config);
  const ownsRepository = !dependencies.repository;
  if (ownsRepository) await repository.connect({ initialize: true });
  const spool = dependencies.spool || new PersistentSpool(config.hcmSpoolPath, config.hcmDeadLetterPath);
  await spool.load();
  const ingestion = new HcmIngestion({ repository, spool, onError: dependencies.onError || ((error) => console.error('[cpslai1-hcm-ingestion]', error.message)) });
  await ingestion.drain();
  return { repository, spool, ingestion, persistEpisode: (snapshot) => ingestion.accept('episode', snapshot), persistKnowledge: (snapshot) => ingestion.accept('knowledge', snapshot), reconcile: () => ingestion.reconcile(), async close() { await ingestion.drain(); if (ownsRepository) await repository.close(); } };
}
