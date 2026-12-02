import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { startService } from './service.mjs';

export { startService } from './service.mjs';
export { loadConfig, validateConfig } from './config.mjs';

const executedDirectly = process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (executedDirectly) {
  const config = loadConfig();
  if (!config.enabled) {
    console.info('[GOVERNANCE_HCM_RECOVERY_DISABLED] Set ACSM_GOVERNANCE_HCM_RECOVERY_ENABLED=true to opt in.');
  } else {
    const service = await startService(config);
    const shutdown = () => { void service.close(); };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }
}
