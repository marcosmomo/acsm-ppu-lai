import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const lockContext = new AsyncLocalStorage();
const ownerPath = (lockPath) => path.join(lockPath, 'owner.json');
const lockPathFor = (filePath) => `${path.resolve(filePath)}.lock`;
const ownerInfo = (lockPath) => {
  try { return JSON.parse(fs.readFileSync(ownerPath(lockPath), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; return { unverifiable: true }; }
};
const lockError = (code, message, owner) => Object.assign(new Error(message), { code, details: { owner } });

function acquireSync(lockPath, { timeoutMs, retryMs }) {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      fs.mkdirSync(lockPath);
      const descriptor = fs.openSync(ownerPath(lockPath), 'wx');
      try {
        fs.writeFileSync(descriptor, JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString(), lockPath }), 'utf8');
        fs.fsyncSync(descriptor);
      } finally { fs.closeSync(descriptor); }
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw lockError('GOVERNANCE_LOCK_ACQUIRE_FAILED', 'Could not acquire governance file lock; partial locks are retained for inspection.', ownerInfo(lockPath));
      if (Date.now() >= deadline) throw lockError('GOVERNANCE_REPOSITORY_BUSY', 'Governance file is locked; the lock was not removed automatically.', ownerInfo(lockPath));
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, retryMs);
    }
  }
}

function release(lockPath) {
  try { fs.rmSync(lockPath, { recursive: true, force: false }); }
  catch (error) { throw lockError('GOVERNANCE_LOCK_RELEASE_FAILED', 'Governance file lock could not be safely released.', ownerInfo(lockPath) || { code: error.code }); }
}

/** Shared `.lock` convention used by GovernanceRepository; stale locks fail closed. */
export function withGovernanceFileLockSync(filePath, task, options = {}) {
  const key = path.resolve(filePath);
  if (lockContext.getStore()?.key === key) return task();
  const lockPath = lockPathFor(key);
  acquireSync(lockPath, { timeoutMs: options.timeoutMs ?? 5000, retryMs: options.retryMs ?? 10 });
  try { return task(); } finally { release(lockPath); }
}

export async function withGovernanceFileLock(filePath, task, options = {}) {
  const key = path.resolve(filePath);
  if (lockContext.getStore()?.key === key) return task();
  const lockPath = lockPathFor(key);
  const timeoutMs = options.timeoutMs ?? 5000;
  const retryMs = options.retryMs ?? 10;
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try { acquireSync(lockPath, { timeoutMs: 0, retryMs }); break; }
    catch (error) {
      if (error.code !== 'GOVERNANCE_REPOSITORY_BUSY') throw error;
      if (Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
  try { return await lockContext.run({ key }, task); }
  finally { release(lockPath); }
}
