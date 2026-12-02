import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SYSTEMIC_HCM_CPS_IDS } from '../../lib/hcm/systemicKnowledge.mjs';
import { assertSynchronousHcmJsonMode } from '../../lib/acsm/hcmMongoPersistence.mjs';

const DEFAULT_CPS_ID = 'cpslai1';
const MAX_LIMIT = 500;
const nowIso = () => new Date().toISOString();
const asArray = (value) => Array.isArray(value) ? value : [];
const asObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

export const systemicHcmStorePath = () =>
  process.env.HCM_LEVEL2_STORE_PATH || path.join(process.cwd(), 'data', 'hcm-level2-store.json');

const repositoryError = (message, cause, status = 503) => {
  const error = new Error(message, cause ? { cause } : undefined);
  error.status = status;
  return error;
};

const emptyStore = () => ({ schemaVersion: '1.0', records: [] });

const readStore = (file = systemicHcmStorePath()) => {
  assertSynchronousHcmJsonMode();
  const localHcmPath = process.env.HCM_STORE_PATH || path.join(process.cwd(), 'data', 'hcm-store.json');
  if (path.resolve(file) === path.resolve(localHcmPath)) {
    throw repositoryError('Systemic HCM persistence must be separate from the local HCM store.', null, 500);
  }
  if (!fs.existsSync(file)) return emptyStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || parsed.schemaVersion !== '1.0' || !Array.isArray(parsed.records)) {
      throw new Error('Unexpected systemic HCM store schema.');
    }
    return parsed;
  } catch (error) {
    throw repositoryError('The systemic HCM store is unavailable or invalid.', error);
  }
};

const withWriterLease = (file, operation) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lockPath = `${file}.writer.lock`;
  try {
    fs.mkdirSync(lockPath);
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw repositoryError('Systemic HCM store is busy; retry the consolidation request.');
    }
    throw repositoryError('Unable to acquire systemic HCM writer lease.', error);
  }
  const token = crypto.randomUUID();
  try {
    fs.writeFileSync(path.join(lockPath, 'owner.json'), JSON.stringify({ pid: process.pid, token, acquiredAt: nowIso() }), { flag: 'wx' });
    return operation();
  } finally {
    try {
      const owner = JSON.parse(fs.readFileSync(path.join(lockPath, 'owner.json'), 'utf8'));
      if (owner.pid === process.pid && owner.token === token) fs.rmSync(lockPath, { recursive: true, force: true });
    } catch {
      // Keep an unverifiable lease in place rather than risk removing another writer's lock.
    }
  }
};

const writeStore = (store, file = systemicHcmStorePath()) => {
  const temp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let descriptor;
  try {
    descriptor = fs.openSync(temp, 'wx', 0o600);
    fs.writeFileSync(descriptor, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(temp, file);
  } catch (error) {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    try { fs.unlinkSync(temp); } catch {}
    throw repositoryError('Unable to durably write systemic HCM knowledge.', error);
  }
};

const validateProjection = (projection) => {
  const identity = asObject(projection?.identity);
  if (!SYSTEMIC_HCM_CPS_IDS.includes(identity.cpsId) || !identity.episodeId || !identity.knowledgeId) {
    throw repositoryError('Systemic HCM projections require a supported LAI CPS and explicit episodeId/knowledgeId identity.', null, 400);
  }
  return identity;
};

export const upsertSystemicHcmProjection = (projection, options = {}) => {
  const file = options.file || systemicHcmStorePath();
  const identity = validateProjection(projection);
  const key = `${identity.cpsId}:${identity.episodeId}:${identity.knowledgeId}`;
  const signature = crypto.createHash('sha256').update(stableStringify(projection)).digest('hex');

  return withWriterLease(file, () => {
    const store = readStore(file);
    const index = store.records.findIndex((record) => record.recordId === key);
    const timestamp = nowIso();
    if (index < 0) {
      const record = {
        recordId: key,
        identity: { ...identity },
        revision: 1,
        signature,
        firstSeenAt: timestamp,
        lastSeenAt: timestamp,
        projection,
        history: [{ revision: 1, signature, recordedAt: timestamp, projection }],
      };
      store.records.push(record);
      writeStore(store, file);
      return { record, created: true, changed: true };
    }

    const existing = store.records[index];
    if (existing.signature === signature) {
      return { record: existing, created: false, changed: false };
    }

    const revision = existing.revision + 1;
    const record = {
      ...existing,
      revision,
      signature,
      lastSeenAt: timestamp,
      projection,
      history: [...asArray(existing.history), { revision, signature, recordedAt: timestamp, projection }],
    };
    store.records[index] = record;
    writeStore(store, file);
    return { record, created: false, changed: true };
  });
};

export const consolidateSystemicHcmProjections = (projections, options = {}) => {
  const results = [];
  for (const projection of asArray(projections)) results.push(upsertSystemicHcmProjection(projection, options));
  return { processed: results.length, created: results.filter((result) => result.created).length, updated: results.filter((result) => !result.created && result.changed).length };
};

export const listSystemicHcmKnowledge = ({ cpsId = DEFAULT_CPS_ID, limit = 100, file } = {}) => {
  const normalizedCpsId = String(cpsId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const numericLimit = Number(limit);
  const boundedLimit = Number.isFinite(numericLimit) && numericLimit > 0 ? Math.min(Math.floor(numericLimit), MAX_LIMIT) : 100;
  return readStore(file || systemicHcmStorePath()).records
    .filter((record) => normalizedCpsId === 'all' || record.identity?.cpsId === normalizedCpsId)
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))
    .slice(0, boundedLimit);
};

export const readSystemicHcmStore = ({ file } = {}) => readStore(file || systemicHcmStorePath());
