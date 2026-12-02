import { flushPendingGovernanceHcmEvents, getGovernanceStorePath } from '../governance/governanceStore.js';
import { withGovernanceFileLock } from '../../lib/governance/governanceFileLock.mjs';
import { loadConfig, validateConfig } from './config.mjs';

export async function startService(config = loadConfig(), dependencies = {}) {
  validateConfig(config);
  const flush = dependencies.flush || flushPendingGovernanceHcmEvents;
  const lock = dependencies.withLock || withGovernanceFileLock;
  const getStorePath = dependencies.getStorePath || getGovernanceStorePath;
  const logger = dependencies.logger || console;
  if (config.governanceStorePath !== getStorePath()) {
    throw new Error('GOVERNANCE_HCM_RECOVERY_STORE_PATH_MISMATCH: lock path must match the governance store used by the HCM outbox.');
  }
  let closed = false;
  let running = null;

  const runOnce = () => {
    if (closed) return Promise.resolve([]);
    if (running) return running;
    running = Promise.resolve()
      .then(() => lock(config.governanceStorePath, () => flush(), { timeoutMs: config.lockTimeoutMs }))
      .then((results) => {
        const pending = results.filter((result) => result.status === 'pending');
        if (pending.length) logger.warn?.('[GOVERNANCE_HCM_RECOVERY_PENDING]', {
          count: pending.length,
          failures: pending.map(({ eventId, error }) => ({ eventId, code: error?.code, message: error?.message })),
        });
        return results;
      })
      .catch((error) => {
        logger.error?.('[GOVERNANCE_HCM_RECOVERY_FAILED]', {
          code: error?.code || 'GOVERNANCE_HCM_RECOVERY_FAILED',
          message: String(error?.message || error).slice(0, 300),
          details: error?.details || null,
        });
        return [];
      })
      .finally(() => { running = null; });
    return running;
  };

  await runOnce();
  const timer = setInterval(() => { void runOnce(); }, config.intervalMs);
  timer.unref?.();

  return {
    runOnce,
    async close() {
      closed = true;
      clearInterval(timer);
      await running;
    },
  };
}
