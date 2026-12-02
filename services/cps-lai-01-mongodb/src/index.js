import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { CpsLai1MongoRepository } from './repository.js';

export async function initializeMongoPersistence(config = loadConfig()) {
  const repository = new CpsLai1MongoRepository(config);
  await repository.connect({ initialize: true });
  return repository;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  initializeMongoPersistence()
    .then(async (repository) => {
      process.stdout.write(`Initialized ${repository.config.database} MongoDB schema; no ingestion was started.\n`);
      await repository.close();
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
}

