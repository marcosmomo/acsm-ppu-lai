import { loadConfig } from './config.js';
import { startPpuConsumer } from './ppu-consumer.js';

const consumer = await startPpuConsumer(loadConfig());
async function shutdown() { await consumer.close(); process.exitCode = 0; }
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
