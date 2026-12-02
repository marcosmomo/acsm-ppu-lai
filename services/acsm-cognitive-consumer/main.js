import { loadConfig } from './config.js';
import { startConsumer } from './consumer.js';

const consumer = await startConsumer(loadConfig());
const shutdown = async () => { await consumer.close(); };
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
