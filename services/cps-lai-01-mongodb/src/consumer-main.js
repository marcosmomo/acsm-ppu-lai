import { loadConfig } from './config.js';
import { startOperationalConsumer } from './consumer.js';

const consumer = await startOperationalConsumer(loadConfig());

async function shutdown() {
  await consumer.close();
  process.exitCode = 0;
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
