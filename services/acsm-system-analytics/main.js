import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { startSystemAnalyticsConsumer } from './consumer.js';
import { startAnalyticsReadServer } from './http.js';

export const startSystemAnalyticsRuntime = async (config = loadConfig()) => {
  const runtime = await startSystemAnalyticsConsumer(config);
  const server = await startAnalyticsReadServer({
    service: runtime.service, host: config.httpHost, port: config.httpPort, apiToken: config.apiToken,
  });
  return { ...runtime, server, async close() { server.close(); await runtime.close(); } };
};

const executedDirectly = process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (executedDirectly) {
  const runtime = await startSystemAnalyticsRuntime();
  process.once('SIGINT', () => void runtime.close());
  process.once('SIGTERM', () => void runtime.close());
}
