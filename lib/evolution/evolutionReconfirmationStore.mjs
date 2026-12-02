import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const EVOLUTION_RECONFIRMATION_SCHEMA_VERSION = '1.0';
const QUEUES = Symbol.for('acsm.evolution.reconfirmation-store-queues');
globalThis[QUEUES] ||= new Map();

const clone = (value) => value == null ? value : structuredClone(value);
const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
const iso = (value) => (value instanceof Date ? value : new Date(value)).toISOString();
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalizeCpsId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([123])$/, 'cpslai$1');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Pure fail-closed gate used by the local demonstration API. */
export function assessEvolutionReconfirmationDemoAccess({ enabled, nodeEnv, requestUrl, origin = null, write = false } = {}) {
  if (nodeEnv === 'production') return { allowed: false, status: 'FORBIDDEN', code: 'DEMO_WRITES_FORBIDDEN_IN_PRODUCTION' };
  if (enabled !== 'true') return { allowed: false, status: 'DISABLED', code: 'DEMO_WRITES_DISABLED' };
  let url;
  try { url = new URL(requestUrl); }
  catch { return { allowed: false, status: 'FORBIDDEN', code: 'LOCAL_DEMO_REQUEST_INVALID' }; }
  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    return { allowed: false, status: 'FORBIDDEN', code: 'LOCAL_DEMO_LOOPBACK_REQUIRED' };
  }
  if (write) {
    let originUrl;
    try { originUrl = new URL(origin); }
    catch { return { allowed: false, status: 'FORBIDDEN', code: 'LOCAL_DEMO_SAME_ORIGIN_REQUIRED' }; }
    if (originUrl.origin !== url.origin || !LOCAL_HOSTS.has(originUrl.hostname.toLowerCase())) {
      return { allowed: false, status: 'FORBIDDEN', code: 'LOCAL_DEMO_SAME_ORIGIN_REQUIRED' };
    }
  }
  return { allowed: true, status: 'DEMO_ENABLED', code: null };
}

function reconfirmationError(code, message, details = undefined) {
  const error = new Error(message);
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

function emptyStore() {
  return { schemaVersion: EVOLUTION_RECONFIRMATION_SCHEMA_VERSION, revision: 0, reconfirmations: {} };
}

function validateStore(document) {
  if (!document || document.schemaVersion !== EVOLUTION_RECONFIRMATION_SCHEMA_VERSION ||
      !Number.isSafeInteger(document.revision) || document.revision < 0 ||
      !document.reconfirmations || typeof document.reconfirmations !== 'object' || Array.isArray(document.reconfirmations)) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_STORE_CORRUPT', 'Evolution reconfirmation Store has an invalid schema.');
  }
  return document;
}

function withPathQueue(filePath, task) {
  const queues = globalThis[QUEUES];
  const previous = queues.get(filePath) || Promise.resolve();
  const result = previous.then(task, task);
  let barrier;
  const cleanup = () => { if (queues.get(filePath) === barrier) queues.delete(filePath); };
  barrier = result.then(cleanup, cleanup);
  queues.set(filePath, barrier);
  return result;
}

function validateIdentity(input = {}) {
  const identity = {
    cpsId: normalizeCpsId(input.cpsId),
    plugCycleId: text(input.plugCycleId),
    profileId: text(input.profileId),
    originatingPlugEventId: text(input.originatingPlugEventId),
    evolutionEventId: text(input.evolutionEventId),
    aasDocumentHash: text(input.aasDocumentHash)?.toLowerCase(),
  };
  if (!['cpslai1', 'cpslai2', 'cpslai3'].includes(identity.cpsId) ||
      ['plugCycleId', 'profileId', 'originatingPlugEventId', 'evolutionEventId', 'aasDocumentHash'].some((field) => !identity[field])) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_IDENTITY_REQUIRED', 'A supported CPS, exact cycle/profile, Evolution event and AAS document hash are required.');
  }
  if (!/^[a-f0-9]{64}$/.test(identity.aasDocumentHash)) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_HASH_INVALID', 'AAS document hash must be a SHA-256 hexadecimal digest.');
  }
  return identity;
}

function validateInput(input = {}, { demoMode = false } = {}) {
  const identity = validateIdentity(input);
  const idempotencyKey = text(input.idempotencyKey);
  if (!idempotencyKey) throw reconfirmationError('EVOLUTION_RECONFIRMATION_IDEMPOTENCY_KEY_REQUIRED', 'An idempotency key is required.');
  let author;
  let authorizationMetadata;
  if (demoMode) {
    if (process.env.NODE_ENV === 'production') {
      throw reconfirmationError('EVOLUTION_RECONFIRMATION_DEMO_FORBIDDEN_IN_PRODUCTION', 'Unauthenticated demonstration reconfirmation is forbidden in production.');
    }
    if (input.author != null || input.authorization != null) {
      throw reconfirmationError('EVOLUTION_RECONFIRMATION_DEMO_IDENTITY_MUST_BE_FIXED', 'Demo identity is fixed server-side and cannot be supplied by a caller.');
    }
    author = { type: 'HUMAN', id: 'human-operator', identityKind: 'DEMO_FIXED_UNAUTHENTICATED', authenticated: false };
    authorizationMetadata = { provenance: 'LOCAL_DEMO_UNAUTHENTICATED', permission: 'EVOLUTION_RECONFIRMATION_DEMO' };
  } else {
    const authorization = input.authorization;
    if (authorization?.authenticated !== true || authorization?.authorized !== true || authorization?.trusted !== true ||
        authorization?.provenance !== 'SERVER_AUTHENTICATION' || !text(authorization?.subject) ||
        !text(authorization?.authenticationId) || !text(authorization?.authenticatedAt) ||
        authorization?.permission !== 'EVOLUTION_RECONFIRMATION' || !Array.isArray(authorization?.roles) ||
        !authorization.roles.includes('EVOLUTION_RECONFIRMATION_OPERATOR')) {
      throw reconfirmationError('EVOLUTION_RECONFIRMATION_HUMAN_AUTHORIZATION_REQUIRED',
        'A trusted server-authenticated Evolution Reconfirmation operator is required.');
    }
    author = { type: 'HUMAN', id: text(authorization.subject), identityKind: 'AUTHENTICATED' };
    authorizationMetadata = {
      authenticationId: text(authorization.authenticationId),
      authenticatedAt: text(authorization.authenticatedAt),
      provenance: authorization.provenance,
      permission: authorization.permission,
      roles: ['EVOLUTION_RECONFIRMATION_OPERATOR'],
    };
  }
  const decision = text(input.decision)?.toUpperCase();
  if (!['RECONFIRMED', 'NOT_RECONFIRMED'].includes(decision)) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_DECISION_INVALID', 'Decision must be RECONFIRMED or NOT_RECONFIRMED.');
  }
  if (!input.provenance || typeof input.provenance !== 'object' || Array.isArray(input.provenance) ||
      !text(input.provenance.source) || !text(input.provenance.reference)) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_PROVENANCE_REQUIRED', 'Reconfirmation provenance source and reference are required.');
  }
  const note = input.note == null ? null : String(input.note).trim();
  if (note && note.length > 2000) throw reconfirmationError('EVOLUTION_RECONFIRMATION_NOTE_TOO_LONG', 'Optional observation must not exceed 2000 characters.');
  return {
    ...identity,
    idempotencyKey,
    author,
    authorization: authorizationMetadata,
    decision,
    note: note || null,
    provenance: clone(input.provenance),
  };
}

function assertVerifiedObservation(projection, input) {
  const identity = projection?.identity || {};
  const selected = projection?.evolution;
  const exactIdentity = identity.cpsId === input.cpsId && identity.plugCycleId === input.plugCycleId &&
    identity.profileId === input.profileId && identity.plugEventId === input.originatingPlugEventId;
  const persistedObservation = (selected?.observations || []).find((item) => item.evolutionEventId === input.evolutionEventId);
  if (projection?.correlationStatus !== 'CORRELATED' || projection?.bindingStatus !== 'BOUND' || !exactIdentity ||
      selected?.evolutionEventId !== input.evolutionEventId || selected?.status === 'FAILED' ||
      selected?.aasReference?.contentHash?.toLowerCase() !== input.aasDocumentHash ||
      !persistedObservation || persistedObservation.profileId !== input.profileId ||
      persistedObservation.plugCycleId !== input.plugCycleId ||
      persistedObservation.originatingPlugEventId !== (input.originatingPlugEventId || identity.plugEventId) ||
      persistedObservation.aasReference?.contentHash?.toLowerCase() !== input.aasDocumentHash) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_OBSERVATION_NOT_VERIFIED',
      'Only a persisted Evolution observation verified for the exact cycle, profile, event and AAS hash can be reconfirmed.');
  }
  return {
    originatingPlugEventId: persistedObservation.originatingPlugEventId,
    observationType: persistedObservation.observationType,
    triggerEventId: persistedObservation.triggerEventId || null,
    evolutionStatus: selected.status,
    aasReferenceId: persistedObservation.aasReference?.referenceId || null,
  };
}

/**
 * Append-only human Evolution Reconfirmation journal. It has a dedicated file
 * and never imports, opens or mutates governance or operational PPU Stores.
 * A read-only verifier must be injected to bind writes to persisted Evolution.
 */
export function createEvolutionReconfirmationStore({
  filePath,
  resolveVerifiedObservation,
  demoMode = false,
  fileSystem = fs,
  now = () => new Date(),
  beforeRename = null,
} = {}) {
  if (!filePath || !path.isAbsolute(filePath)) {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_STORE_PATH_REQUIRED', 'An absolute dedicated reconfirmation Store path is required.');
  }
  if (typeof resolveVerifiedObservation !== 'function') {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_VERIFIER_REQUIRED', 'A read-only verified Evolution observation resolver is required.');
  }
  if (demoMode && process.env.NODE_ENV === 'production') {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_DEMO_FORBIDDEN_IN_PRODUCTION', 'Unauthenticated demonstration reconfirmation is forbidden in production.');
  }
  if (demoMode && process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED !== 'true') {
    throw reconfirmationError('EVOLUTION_RECONFIRMATION_DEMO_DISABLED', 'Local demonstration reconfirmation requires explicit opt-in.');
  }
  const destination = path.resolve(filePath);

  const read = () => {
    if (!fileSystem.existsSync(destination)) return emptyStore();
    try { return validateStore(JSON.parse(fileSystem.readFileSync(destination, 'utf8'))); }
    catch (error) {
      if (error?.code?.startsWith?.('EVOLUTION_RECONFIRMATION_')) throw error;
      throw reconfirmationError('EVOLUTION_RECONFIRMATION_STORE_CORRUPT', 'Reconfirmation Store could not be parsed; the file was preserved.');
    }
  };
  const write = (document) => {
    const next = clone(document);
    next.revision += 1;
    fileSystem.mkdirSync(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    try {
      const descriptor = fileSystem.openSync(temporary, 'wx');
      try { fileSystem.writeFileSync(descriptor, `${JSON.stringify(next, null, 2)}\n`, 'utf8'); fileSystem.fsyncSync(descriptor); }
      finally { fileSystem.closeSync(descriptor); }
      beforeRename?.({ temporary, destination, document: clone(next) });
      fileSystem.renameSync(temporary, destination);
    } catch (error) {
      try { if (fileSystem.existsSync(temporary)) fileSystem.unlinkSync(temporary); } catch { /* best-effort temp cleanup */ }
      throw error;
    }
    return next;
  };

  return Object.freeze({
    async record(input = {}) {
      const request = validateInput(input, { demoMode });
      const projection = await resolveVerifiedObservation({
        cpsId: request.cpsId, plugCycleId: request.plugCycleId, profileId: request.profileId,
        plugEventId: request.originatingPlugEventId, evolutionEventId: request.evolutionEventId,
        aasDocumentHash: request.aasDocumentHash,
      });
      const verified = assertVerifiedObservation(projection, request);
      const payload = { ...request, ...verified };
      const key = digest({ idempotencyKey: request.idempotencyKey });
      const signature = digest(payload);
      return withPathQueue(destination, async () => {
        const document = read();
        const existing = document.reconfirmations[key];
        if (existing) {
          if (existing.requestSignature !== signature) {
            throw reconfirmationError('EVOLUTION_RECONFIRMATION_IDEMPOTENCY_CONFLICT', 'Idempotency key is already bound to different reconfirmation content.');
          }
          return { record: clone(existing), duplicate: true };
        }
        const observationRecord = Object.values(document.reconfirmations).find((item) =>
          item.cpsId === request.cpsId && item.plugCycleId === request.plugCycleId &&
          item.profileId === request.profileId && item.evolutionEventId === request.evolutionEventId &&
          item.aasDocumentHash === request.aasDocumentHash);
        if (observationRecord) {
          if (observationRecord.decision !== request.decision) {
            throw reconfirmationError('EVOLUTION_RECONFIRMATION_DECISION_CONFLICT',
              'A different decision is already recorded for this exact Evolution observation.');
          }
          return { record: clone(observationRecord), duplicate: true };
        }
        const record = {
          recordId: `evo_reconfirmation_${key.slice(0, 32)}`,
          kind: 'EVOLUTION_RECONFIRMATION',
          ...payload,
          recordedAt: iso(now()),
          requestSignature: signature,
        };
        document.reconfirmations[key] = record;
        return { record: clone(write(document).reconfirmations[key]), duplicate: false };
      });
    },

    async history(query = {}) {
      const identity = validateIdentity(query);
      const projection = await resolveVerifiedObservation({
        cpsId: identity.cpsId, plugCycleId: identity.plugCycleId, profileId: identity.profileId,
        plugEventId: identity.originatingPlugEventId, evolutionEventId: identity.evolutionEventId,
        aasDocumentHash: identity.aasDocumentHash,
      });
      const verified = assertVerifiedObservation(projection, identity);
      const document = await withPathQueue(destination, async () => clone(read()));
      const records = Object.values(document.reconfirmations).filter((record) =>
        record.kind === 'EVOLUTION_RECONFIRMATION' && record.cpsId === identity.cpsId &&
        record.plugCycleId === identity.plugCycleId && record.profileId === identity.profileId &&
        record.evolutionEventId === identity.evolutionEventId && record.aasDocumentHash === identity.aasDocumentHash &&
        record.originatingPlugEventId === verified.originatingPlugEventId);
      return { status: records.length ? 'AVAILABLE' : 'NOT_AVAILABLE', identity: {
        cpsId: identity.cpsId, plugCycleId: identity.plugCycleId, profileId: identity.profileId,
        originatingPlugEventId: verified.originatingPlugEventId, evolutionEventId: identity.evolutionEventId,
        aasDocumentHash: identity.aasDocumentHash,
      }, records: records.map(({ requestSignature, idempotencyKey, ...record }) => clone(record)) };
    },

    async inspect() { return withPathQueue(destination, async () => clone(read())); },
  });
}
