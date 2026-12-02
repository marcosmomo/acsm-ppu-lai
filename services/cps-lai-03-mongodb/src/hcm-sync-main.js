import path from 'node:path';
import { startLocalHcmSync } from '../../cps-lai-mongodb-common/hcmSync.js';
import { loadConfig } from './config.js';
import { createHcmAdapter } from './hcm-adapter.js';

async function main() {
  const adapter = await createHcmAdapter(loadConfig());
  const sync = await startLocalHcmSync({
    cpsId: 'cpslai3',
    adapter,
    storePath: path.resolve(process.env.HCM_STORE_PATH || path.join(process.cwd(), '..', '..', 'data', 'hcm-store.json')),
    statePath: path.resolve(process.env.CPSLAI3_MONGODB_HCM_SYNC_STATE_PATH || './var/cpslai3-hcm-sync-state.json'),
    pollMs: process.env.CPSLAI3_MONGODB_HCM_POLL_INTERVAL_MS || 2000
  });
  const close = async () => { await sync.close(); };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}

main().catch((error) => { console.error('[CPSLAI3_HCM_START_ERROR]', error.message); process.exitCode = 1; });
