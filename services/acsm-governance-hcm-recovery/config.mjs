import path from 'node:path';

const enabled = (value) => String(value || '').trim().toLowerCase() === 'true';
const positiveInteger = (value, fallback) => {
  const number = Number.parseInt(String(value ?? ''), 10);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
};

export const loadConfig = (env = process.env, cwd = process.cwd()) => Object.freeze({
  enabled: enabled(env.ACSM_GOVERNANCE_HCM_RECOVERY_ENABLED),
  governanceStorePath: path.resolve(cwd, env.GOVERNANCE_STORE_PATH || path.join('data', 'governance-store.json')),
  intervalMs: positiveInteger(env.ACSM_GOVERNANCE_HCM_RECOVERY_INTERVAL_MS, 30000),
  lockTimeoutMs: positiveInteger(env.ACSM_GOVERNANCE_HCM_RECOVERY_LOCK_TIMEOUT_MS, 5000),
});

export const validateConfig = (config) => {
  if (!config.enabled) throw new Error('Governance HCM recovery is disabled. Set ACSM_GOVERNANCE_HCM_RECOVERY_ENABLED=true to opt in.');
  if (!path.isAbsolute(config.governanceStorePath)) throw new Error('GOVERNANCE_STORE_PATH must resolve to an absolute path.');
  if (!Number.isSafeInteger(config.intervalMs) || config.intervalMs < 250) throw new Error('Recovery interval must be at least 250 ms.');
  if (!Number.isSafeInteger(config.lockTimeoutMs) || config.lockTimeoutMs < 1) throw new Error('Lock timeout must be a positive integer.');
  return config;
};
