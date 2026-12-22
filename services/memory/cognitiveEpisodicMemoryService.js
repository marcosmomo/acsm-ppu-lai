import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { retrieveLevel1Experiences as evaluateLevel1Experiences } from '../../lib/hcm/experienceRetrieval.mjs';
import { isAssociatableCognitiveKnowledgeSource } from '../../lib/hcm/systemicKnowledge.mjs';
import {
  buildHumanProvenance,
  isLocalHcmCpsId,
  resolveHumanContributor,
} from '../../lib/hcm/cognitiveProvenance.mjs';
import { assertSynchronousHcmJsonMode } from '../../lib/acsm/hcmMongoPersistence.mjs';

const DEFAULT_TIMEOUT_MS = 60 * 60 * 1000;
const DEFAULT_PARTIAL_GAIN_THRESHOLD = 0.01;
const VALID_EPISODE_STATUS = new Set(['open', 'closed', 'timeout']);
const VALID_EVENT_SOURCES = new Set(['acsm1', 'cps', 'hcm', 'system', 'node-red']);
const VALID_EVENT_TYPES = new Set([
  'learning',
  'reasoning',
  'prediction',
  'recommendation',
  'decision',
  'action',
  'feedback',
  'human_observation',
  'effectiveness',
  'experience_learned',
  'ppu_event',
  'state_update',
  'governance_profile_created',
  'governance_profile_approved',
  'governance_profile_rejected',
  'governance_check',
  'governance_human_decision',
  'governed_action_executed',
  'knowledge_curated',
]);
const VALID_EFFECTIVENESS = new Set(['effective', 'partially_effective', 'ineffective', 'unknown']);
const VALID_CURATION_STATUS = new Set(['CONFIRMED', 'REJECTED', 'ANNOTATED']);
const IMMUTABLE_KNOWLEDGE_FIELDS = new Set([
  'knowledgeId',
  'cpsId',
  'source',
  'createdAt',
  'originalKnowledge',
]);

const inMemoryStore = { episodes: [], events: [], decisions: [], effectiveness: [], knowledgeItems: [] };
const HCM_READ_CACHE_KEY = '__acsmHcmReadCache';
const ownedWriterLeases = new Map();
const mongoHcmContext = new AsyncLocalStorage();
const repositoryPathContext = new AsyncLocalStorage();

const dataFilePath = () =>
  repositoryPathContext.getStore() || process.env.HCM_STORE_PATH || path.join(process.cwd(), 'data', 'hcm-store.json');

/** Reuse the HCM repository implementation with an explicitly isolated store. */
export const runWithHcmRepositoryPath = (repositoryPath, operation) => {
  if (!path.isAbsolute(repositoryPath) || typeof operation !== 'function') {
    throw new Error('HCM_REPOSITORY_SCOPE_INVALID');
  }
  return repositoryPathContext.run(repositoryPath, operation);
};

export const getHcmRepositoryDiagnostics = () => {
  const file = dataFilePath();
  const exists = fs.existsSync(file);
  const stat = exists ? fs.statSync(file) : null;
  return {
    repositoryId: crypto.createHash('sha256').update(path.resolve(file)).digest('hex').slice(0, 12),
    pathMode: process.env.HCM_STORE_PATH ? 'configured' : 'project-default',
    exists,
    sizeBytes: stat?.size ?? 0,
    updatedAt: stat?.mtime?.toISOString?.() || null,
  };
};

const nowIso = () => new Date().toISOString();
const clone = (value) => {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
};
const toObject = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const toArray = (value) => (Array.isArray(value) ? value : []);
const safeText = (value, fallback = '') => {
  const text = String(value ?? '').trim();
  return text || fallback;
};
const toFiniteNumber = (value, fallback = null) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};
const applyLimit = (items, limit) => {
  const numeric = Number(limit);
  if (!Number.isFinite(numeric) || numeric <= 0) return items;
  return items.slice(0, Math.floor(numeric));
};
const round = (value, digits = 4) =>
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const makeId = (prefix) =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

const normalizeStore = (store = {}) => ({
  episodes: toArray(store.episodes),
  events: toArray(store.events),
  decisions: toArray(store.decisions),
  effectiveness: toArray(store.effectiveness),
  knowledgeItems: toArray(store.knowledgeItems),
});

const repositoryError = (message, cause, code = 'HCM_REPOSITORY_UNAVAILABLE') => {
  const error = new Error(message, cause ? { cause } : undefined);
  error.status = 503;
  error.code = code;
  return error;
};

const processIsAlive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const acquireWriterLease = (file) => {
  const lockPath = `${file}.writer.lock`;
  if (ownedWriterLeases.get(file) === lockPath && fs.existsSync(lockPath)) return;

  const claim = () => {
    fs.mkdirSync(lockPath);
    fs.writeFileSync(
      path.join(lockPath, 'owner.json'),
      `${JSON.stringify({ pid: process.pid, acquiredAt: nowIso(), repository: path.resolve(file) }, null, 2)}\n`,
      { encoding: 'utf8', flag: 'wx' }
    );
    ownedWriterLeases.set(file, lockPath);
  };

  try {
    claim();
    return;
  } catch (error) {
    if (error?.code !== 'EEXIST') {
      throw repositoryError('Unable to acquire the HCM repository writer lease.', error, 'HCM_WRITER_LEASE_FAILED');
    }
  }

  let owner = {};
  try {
    owner = JSON.parse(fs.readFileSync(path.join(lockPath, 'owner.json'), 'utf8'));
  } catch (error) {
    throw repositoryError('The HCM writer lease exists but its owner cannot be verified.', error, 'HCM_WRITER_LEASE_UNVERIFIED');
  }

  if (owner.pid === process.pid) {
    ownedWriterLeases.set(file, lockPath);
    return;
  }
  if (processIsAlive(Number(owner.pid))) {
    throw repositoryError(
      `HCM repository writes are owned by process ${owner.pid}; this process is read-only.`,
      null,
      'HCM_WRITER_ALREADY_ACTIVE'
    );
  }

  const stalePath = `${lockPath}.stale-${Date.now()}-${owner.pid || 'unknown'}`;
  try {
    fs.renameSync(lockPath, stalePath);
    claim();
  } catch (error) {
    throw repositoryError('Unable to replace a stale HCM writer lease safely.', error, 'HCM_WRITER_LEASE_FAILED');
  }
};

process.once('exit', () => {
  for (const [file, lockPath] of ownedWriterLeases) {
    try {
      const owner = JSON.parse(fs.readFileSync(path.join(lockPath, 'owner.json'), 'utf8'));
      if (owner.pid === process.pid) fs.rmSync(lockPath, { recursive: true, force: true });
    } catch {
      // Preserve an unverifiable lock for manual inspection rather than removing another writer's lease.
    }
    ownedWriterLeases.delete(file);
  }
});

const getReadCache = () => {
  if (!globalThis[HCM_READ_CACHE_KEY]) {
    globalThis[HCM_READ_CACHE_KEY] = { file: '', mtimeMs: -1, size: -1, store: null };
  }
  return globalThis[HCM_READ_CACHE_KEY];
};

const readStore = ({ cached = false } = {}) => {
  const mongoContext = mongoHcmContext.getStore();
  if (mongoContext) return normalizeStore(clone(mongoContext.store));
  assertSynchronousHcmJsonMode();
  try {
    const file = dataFilePath();
    if (!fs.existsSync(file)) return normalizeStore(inMemoryStore);
    const stat = fs.statSync(file);
    const cache = getReadCache();
    if (
      cached &&
      cache.store &&
      cache.file === file &&
      cache.mtimeMs === stat.mtimeMs &&
      cache.size === stat.size
    ) {
      return cache.store;
    }

    const store = normalizeStore(JSON.parse(fs.readFileSync(file, 'utf-8')));
    if (cached) {
      cache.file = file;
      cache.mtimeMs = stat.mtimeMs;
      cache.size = stat.size;
      cache.store = store;
    }
    return store;
  } catch (error) {
    throw repositoryError(
      'The HCM repository could not be read or parsed; it was not treated as an empty writable store.',
      error,
      'HCM_REPOSITORY_PARSE_FAILED'
    );
  }
};

const writeStore = (store) => {
  const normalized = normalizeStore(store);
  const mongoContext = mongoHcmContext.getStore();
  if (mongoContext) {
    Object.assign(mongoContext.store, normalized);
    mongoContext.written = true;
    return clone(normalized);
  }
  const file = dataFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  acquireWriterLease(file);
  const temporaryFile = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    const descriptor = fs.openSync(temporaryFile, 'wx');
    try {
      fs.writeFileSync(descriptor, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    fs.renameSync(temporaryFile, file);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryFile);
    } catch {
      // The temporary file may not have been created or may already have been renamed.
    }
    throw repositoryError('The HCM repository atomic write failed.', error, 'HCM_ATOMIC_WRITE_FAILED');
  }
  inMemoryStore.episodes = normalized.episodes;
  inMemoryStore.events = normalized.events;
  inMemoryStore.decisions = normalized.decisions;
  inMemoryStore.effectiveness = normalized.effectiveness;
  inMemoryStore.knowledgeItems = normalized.knowledgeItems;
  const stat = fs.statSync(file);
  const cache = getReadCache();
  cache.file = file;
  cache.mtimeMs = stat.mtimeMs;
  cache.size = stat.size;
  cache.store = normalized;
  return clone(normalized);
};

/** Execute one unchanged synchronous HCM business operation over an async Mongo snapshot. */
export const runWithMongoHcmSnapshot = async (store, operation, persist) => {
  if (typeof operation !== 'function' || typeof persist !== 'function') throw new Error('HCM_MONGODB_OPERATION_CONTRACT_INVALID');
  const context = { store, written: false };
  const result = mongoHcmContext.run(context, operation);
  if (result && typeof result.then === 'function') throw new Error('HCM_MONGODB_OPERATION_MUST_BE_SYNCHRONOUS');
  if (context.written) await persist(context.store);
  return result;
};

const pickPath = (source, paths) => {
  for (const pathExpression of paths) {
    const value = pathExpression
      .split('.')
      .reduce((current, key) => (current && current[key] !== undefined ? current[key] : undefined), source);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};

const extractMetrics = (payload = {}) => {
  const source = toObject(
    firstPresent(
      payload.metrics,
      payload.oee,
      payload.globalOEE,
      payload.globalOee,
      payload.contextSnapshot?.metrics,
      payload.contextSnapshot?.globalOEE,
      payload.contextSnapshot?.systemAnalytics?.globalOEE,
      payload.contextSnapshot?.analytics?.globalOEE
    )
  );

  return {
    availability: toFiniteNumber(firstPresent(payload.availability, source.availability)),
    performance: toFiniteNumber(firstPresent(payload.performance, source.performance)),
    quality: toFiniteNumber(firstPresent(payload.quality, source.quality)),
    oee: toFiniteNumber(firstPresent(payload.oee, payload.globalOEE, payload.globalOee, source.oee, source.current)),
  };
};

const inferEpisodeTriggers = (payload = {}) => {
  const metrics = extractMetrics(payload);
  const targetOEE = toFiniteNumber(firstPresent(payload.targetOEE, payload.targetOee), 0.85);
  const context = toObject(payload.contextSnapshot ?? payload);
  const risk = safeText(
    firstPresent(payload.risk, payload.riskLevel, context.risk, context.riskLevel, context.analytics?.riskLevel)
  ).toLowerCase();
  const recommendation = firstPresent(
    payload.recommendation,
    context.recommendation,
    context.systemReasoning?.recommendation,
    context.analytics?.recommendation
  );
  const targetCps = safeText(
    firstPresent(
      payload.targetCps,
      payload.cpsId,
      context.targetCps,
      context.criticalCpsId,
      context.analytics?.criticalCPS?.cpsId,
      context.analytics?.criticalCps?.cpsId
    )
  ).toLowerCase();
  const triggers = [];

  if (metrics.oee !== null && targetOEE !== null && metrics.oee < targetOEE) triggers.push('oee_below_target');
  if (risk === 'high') triggers.push('high_risk');
  if (recommendation) triggers.push('local_recommendation');
  if (targetCps) triggers.push('target_cps_identified');

  return {
    trigger: safeText(payload.trigger, triggers[0] || ''),
    triggerReasons: triggers,
    metrics,
    targetOEE,
    risk,
    recommendation,
    targetCps,
  };
};

const markTimedOutEpisodes = (store, options = {}) => {
  const timeoutMs = toFiniteNumber(options.timeoutMs ?? process.env.HCM_EPISODE_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const now = Date.now();
  let changed = false;
  const feedbackEpisodeIds = new Set(
    store.events.filter((event) => event.eventType === 'feedback').map((event) => event.episodeId)
  );
  const effectivenessEpisodeIds = new Set(store.effectiveness.map((item) => item.episodeId));

  store.episodes = store.episodes.map((episode) => {
    if (episode.status !== 'open') return episode;
    const isExpired = now - Date.parse(episode.startedAt) > timeoutMs;
    if (isExpired && !feedbackEpisodeIds.has(episode.episodeId) && !effectivenessEpisodeIds.has(episode.episodeId)) {
      changed = true;
      return { ...episode, status: 'timeout', closedAt: nowIso() };
    }
    return episode;
  });
  return changed;
};

const getEpisodeParts = (store, episodeId) => ({
  episode: store.episodes.find((episode) => episode.episodeId === episodeId) || null,
  events: store.events.filter((event) => event.episodeId === episodeId),
  decisions: store.decisions.filter((decision) => decision.episodeId === episodeId),
  effectiveness: store.effectiveness.filter((item) => item.episodeId === episodeId),
});

const getCompleteEpisode = (store, episodeId) => {
  const parts = getEpisodeParts(store, episodeId);
  if (!parts.episode) return null;
  return {
    ...parts.episode,
    chain: {
      initialContext: parts.episode.contextSnapshot,
      events: parts.events,
      decisions: parts.decisions,
      feedback: parts.events.filter((event) => event.eventType === 'feedback'),
      effectiveness: parts.effectiveness,
    },
    events: parts.events,
    decisions: parts.decisions,
    effectiveness: parts.effectiveness,
    knowledgeItems: store.knowledgeItems.filter((item) => item.episodeId === episodeId),
  };
};

const normalizeCpsId = (value) =>
  safeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/(cps)0+/, '$1');

const stripVolatileFields = (value) => {
  if (Array.isArray(value)) return value.map(stripVolatileFields);
  if (!value || typeof value !== 'object') return value;

  return Object.keys(value)
    .sort()
    .reduce((acc, key) => {
      if (['ts', 'timestamp', 'generatedAt', 'lastUpdate', 'updatedAt'].includes(key)) return acc;
      acc[key] = stripVolatileFields(value[key]);
      return acc;
    }, {});
};

const stableStringify = (value) => JSON.stringify(stripVolatileFields(value ?? {}));

const makeKnowledgeSignature = ({ cpsId, source, originalKnowledge }) =>
  crypto
    .createHash('sha256')
    .update(`${normalizeCpsId(cpsId)}|${safeText(source, 'cps')}|${stableStringify(originalKnowledge)}`)
    .digest('hex');

const buildOriginalKnowledge = (payload = {}) => {
  const original = toObject(payload.originalKnowledge);
  if (Object.keys(original).length) return clone(original);

  return clone({
    learning: payload.learning,
    reasoning: payload.reasoning,
    evidence: payload.evidence,
    recommendation: payload.recommendation,
    pattern: payload.pattern ?? payload.learning?.pattern ?? payload.learning?.learned,
    dominantLoss: payload.dominantLoss ?? payload.reasoning?.dominantLoss,
    probableCause: payload.probableCause ?? payload.reasoning?.probableCause,
    forecast: payload.forecast ?? payload.prediction,
    anomaly: payload.anomaly,
    drift: payload.drift ?? payload.learning?.driftScore,
    governableAction: payload.governableAction ?? payload.reasoning?.governableAction ?? payload.learning?.governableAction,
    variation: payload.variation ?? payload.reasoning?.variation ?? payload.learning?.variation,
    requestedValue: payload.requestedValue ?? payload.reasoning?.requestedValue ?? payload.learning?.requestedValue,
    unit: payload.unit ?? payload.reasoning?.unit ?? payload.learning?.unit,
  });
};

const getKnowledgeItem = (store, knowledgeId) =>
  store.knowledgeItems.find((item) => item.knowledgeId === knowledgeId) || null;

const validateKnowledgeAssociation = (store, knowledgeItem, episodeId) => {
  const id = safeText(episodeId);
  const episode = store.episodes.find((item) => item.episodeId === id);
  if (!episode) {
    const error = new Error('A valid episodeId is required to associate HCM knowledge.');
    error.status = 404;
    throw error;
  }
  if (episode.status !== 'open') {
    const error = new Error('Knowledge can only be associated with an open HCM episode.');
    error.status = 409;
    throw error;
  }
  if (normalizeCpsId(episode.targetCps) !== normalizeCpsId(knowledgeItem.cpsId)) {
    const error = new Error('Knowledge and episode must belong to the same CPS.');
    error.status = 409;
    throw error;
  }
  if (!isAssociatableCognitiveKnowledgeSource(knowledgeItem.source)) {
    const error = new Error('Only Level 1, learning or reasoning knowledge can be associated with an HCM episode.');
    error.status = 422;
    throw error;
  }
  if (knowledgeItem.episodeId && knowledgeItem.episodeId !== id) {
    const error = new Error('Knowledge is already associated with another HCM episode.');
    error.status = 409;
    throw error;
  }
  return episode;
};

export const associateKnowledgeItem = (knowledgeId, payload = {}) => {
  const store = readStore();
  const item = getKnowledgeItem(store, safeText(knowledgeId));
  if (!item) {
    const error = new Error('Knowledge item not found.');
    error.status = 404;
    throw error;
  }

  const episodeId = safeText(payload.episodeId);
  validateKnowledgeAssociation(store, item, episodeId);
  if (item.episodeId === episodeId) {
    return { knowledgeItem: clone(item), episode: getCompleteEpisode(store, episodeId), reused: true };
  }

  const associated = { ...item, episodeId, associatedAt: nowIso() };
  store.knowledgeItems = store.knowledgeItems.map((candidate) =>
    candidate.knowledgeId === associated.knowledgeId ? associated : candidate
  );
  writeStore(store);
  return {
    knowledgeItem: clone(associated),
    episode: getCompleteEpisode(store, episodeId),
    reused: false,
  };
};

export const openEpisode = (payload = {}, options = {}) => {
  const store = readStore();
  if (markTimedOutEpisodes(store, options)) writeStore(store);
  const inferred = inferEpisodeTriggers(payload);

  if (!inferred.trigger) {
    const error = new Error('Episode was not opened because no local HCM trigger was detected.');
    error.status = 422;
    error.details = { expectedTriggers: ['oee_below_target', 'high_risk', 'local_recommendation', 'target_cps_identified'] };
    throw error;
  }

  const requestedEpisodeId = safeText(payload.episodeId);
  const existingById = requestedEpisodeId
    ? store.episodes.find((episode) => episode.episodeId === requestedEpisodeId)
    : null;
  if (existingById) return { episode: getCompleteEpisode(store, existingById.episodeId), reused: true };

  const existing = store.episodes.find(
    (episode) => episode.status === 'open' && episode.targetCps === inferred.targetCps && episode.trigger === inferred.trigger
  );

  if (existing) {
    const updated = {
      ...existing,
      metrics: inferred.metrics,
      oee: inferred.metrics.oee ?? existing.oee,
      targetOEE: inferred.targetOEE ?? existing.targetOEE,
      ...(toObject(payload.health).value !== undefined || toObject(payload.health).state !== undefined
        ? { health: clone(payload.health) }
        : {}),
      contextSnapshot: { ...toObject(existing.contextSnapshot), ...toObject(payload.contextSnapshot ?? payload) },
      updatedAt: nowIso(),
    };
    store.episodes = store.episodes.map((episode) => (episode.episodeId === existing.episodeId ? updated : episode));
    writeStore(store);
    return { episode: getCompleteEpisode(store, updated.episodeId), reused: true };
  }

  const episode = {
    episodeId: requestedEpisodeId || makeId('hcm_episode'),
    status: 'open',
    startedAt: safeText(payload.startedAt || payload.timestamp, nowIso()),
    closedAt: null,
    trigger: inferred.trigger,
    triggerReasons: inferred.triggerReasons,
    source: safeText(payload.source, 'acsm1'),
    targetCps: inferred.targetCps,
    asset: safeText(payload.asset || payload.assetName || payload.contextSnapshot?.asset),
    metrics: inferred.metrics,
    oee: inferred.metrics.oee,
    targetOEE: inferred.targetOEE,
    risk: inferred.risk,
    recommendation: safeText(inferred.recommendation),
    displayName: safeText(payload.displayName),
    modality: safeText(payload.modality),
    knowledgeOrigin: safeText(payload.knowledgeOrigin),
    ...(toObject(payload.health).value !== undefined || toObject(payload.health).state !== undefined
      ? { health: clone(payload.health) }
      : {}),
    contextSnapshot: clone(payload.contextSnapshot ?? payload),
  };

  store.episodes.push(episode);
  writeStore(store);
  return { episode: getCompleteEpisode(store, episode.episodeId), reused: false };
};

export const finalizeEpisodeWithoutEffectiveness = (episodeId, payload = {}) => {
  const store = readStore();
  const id = safeText(episodeId);
  const episode = store.episodes.find((item) => item.episodeId === id);
  if (!episode) {
    const error = new Error('HCM episode not found.');
    error.status = 404;
    throw error;
  }
  if (store.effectiveness.some((item) => item.episodeId === id)) {
    const error = new Error('An episode with effectiveness cannot be finalized as not evaluated.');
    error.status = 409;
    throw error;
  }
  const closedAt = safeText(payload.closedAt || payload.timestamp, episode.startedAt);
  const updated = {
    ...episode,
    status: 'closed',
    closedAt,
    authorizationStatus: safeText(payload.authorizationStatus, 'NOT_AUTHORIZED'),
    executionStatus: safeText(payload.executionStatus, 'NOT_EXECUTED'),
    effectivenessStatus: safeText(payload.effectivenessStatus, 'NOT_EVALUATED'),
  };
  store.episodes = store.episodes.map((item) => item.episodeId === id ? updated : item);
  writeStore(store);
  return { episode: getCompleteEpisode(store, id), reused: episode.status === 'closed' };
};

export const registerEvent = (payload = {}, options = {}) => {
  const store = readStore();
  const episodeId = safeText(payload.episodeId);
  const rawSource = safeText(payload.source, 'acsm1').toLowerCase();
  const source = VALID_EVENT_SOURCES.has(rawSource) ? rawSource : 'acsm1';
  const eventType = safeText(payload.eventType).toLowerCase();
  const requestedEventId = safeText(payload.eventId);

  if (requestedEventId) {
    const existingById = store.events.find((event) => event.eventId === requestedEventId);
    if (existingById) {
      if (existingById.episodeId !== episodeId || existingById.eventType !== eventType || existingById.source !== source) {
        const error = new Error('The supplied HCM eventId is already used by a different event.');
        error.status = 409;
        error.details = { code: 'HCM_EVENT_ID_CONFLICT', eventId: requestedEventId };
        throw error;
      }
      return { event: clone(existingById), episode: getCompleteEpisode(store, existingById.episodeId), reused: true };
    }
  }

  if (!episodeId || !store.episodes.some((episode) => episode.episodeId === episodeId)) {
    const error = new Error('A valid episodeId is required to register an HCM event.');
    error.status = 404;
    throw error;
  }
  if (!VALID_EVENT_TYPES.has(eventType)) {
    const error = new Error('Invalid local HCM eventType.');
    error.status = 400;
    throw error;
  }

  const timestamp = safeText(payload.timestamp, nowIso());
  let content = clone(payload.content ?? {});
  const humanContribution = eventType === 'human_observation' ||
    eventType === 'feedback' && safeText(payload.contributionType ?? content.contributionType).toLowerCase() === 'human';
  if (humanContribution && isLocalHcmCpsId(store.episodes.find((episode) => episode.episodeId === episodeId)?.targetCps)) {
    const contributor = resolveHumanContributor({
      authenticatedIdentity: options.authenticatedIdentity,
      declaredIdentity: payload.observedBy ?? content.observedBy ?? payload.contributedBy ?? content.contributedBy,
    });
    content = {
      ...content,
      contributionType: 'human',
      contributor,
      provenance: buildHumanProvenance({
        origin: contributor.subject,
        timestamp,
        reference: contributor.authenticationId,
      }),
    };
  }
  const contentSignature = eventType === 'prediction'
    ? crypto.createHash('sha256').update(stableStringify(content)).digest('hex')
    : null;
  if (contentSignature) {
    const existing = store.events.find(
      (event) => event.episodeId === episodeId &&
        event.eventType === eventType &&
        (event.contentSignature ||
          crypto.createHash('sha256').update(stableStringify(event.content)).digest('hex')) === contentSignature
    );
    if (existing) {
      return { event: clone(existing), episode: getCompleteEpisode(store, episodeId), reused: true };
    }
  }

  const event = {
    eventId: requestedEventId || makeId('hcm_event'),
    episodeId,
    timestamp,
    source,
    eventType,
    content,
    ...(contentSignature ? { contentSignature } : {}),
  };

  store.events.push(event);
  writeStore(store);
  return { event, episode: getCompleteEpisode(store, episodeId) };
};

export const registerDecision = (payload = {}, options = {}) => {
  const store = readStore();
  const episodeId = safeText(payload.episodeId);
  const episode = store.episodes.find((item) => item.episodeId === episodeId);
  if (!episode) {
    const error = new Error('A valid episodeId is required to register an HCM decision.');
    error.status = 404;
    throw error;
  }

  const contributor = resolveHumanContributor({
    authenticatedIdentity: options.authenticatedIdentity,
    declaredIdentity: payload.decidedBy,
  });
  const decidedBy = safeText(contributor.subject);
  const forbiddenIdentities = new Set(['anonymous', 'unknown', 'human-operator', 'operator']);
  if (!decidedBy || forbiddenIdentities.has(decidedBy.toLowerCase())) {
    const error = new Error('An explicit, non-placeholder operator identity is required for a human HCM decision.');
    error.status = 400;
    throw error;
  }
  if (safeText(payload.decisionType, 'human').toLowerCase() !== 'human') {
    const error = new Error('This HCM decision endpoint accepts only explicit human decisions.');
    error.status = 422;
    throw error;
  }

  const targetCps = normalizeCpsId(payload.targetCps ?? payload.cpsId ?? episode.targetCps);
  if (!targetCps || targetCps !== normalizeCpsId(episode.targetCps)) {
    const error = new Error('Decision targetCps must match the HCM episode targetCps.');
    error.status = 409;
    throw error;
  }
  const action = safeText(payload.action ?? payload.strategy);
  const rationale = safeText(payload.rationale);
  if (!action || !rationale) {
    const error = new Error('Human HCM decisions require both action and rationale.');
    error.status = 400;
    throw error;
  }

  const decidedAt = safeText(payload.decidedAt || payload.timestamp, nowIso());

  const decision = {
    decisionId: makeId('hcm_decision'),
    episodeId,
    timestamp: decidedAt,
    decisionType: 'human',
    decidedBy,
    decidedAt,
    authenticationId: contributor.authenticationId || null,
    identitySource: contributor.authenticated ? 'SERVER_SESSION' : 'EXPLICIT_OPERATOR',
    contributor,
    decisionSource: safeText(payload.decisionSource || payload.source, 'acsm1'),
    targetCps,
    action,
    recommendation: safeText(payload.recommendation),
    rationale,
    expectedGain: toFiniteNumber(payload.expectedGain, null),
    ...(isLocalHcmCpsId(targetCps)
      ? {
          provenance: buildHumanProvenance({
            origin: decidedBy,
            timestamp: decidedAt,
            reference: contributor.authenticationId,
          }),
        }
      : {}),
  };

  store.decisions.push(decision);
  store.events.push({ eventId: makeId('hcm_event'), episodeId, timestamp: decision.timestamp, source: 'acsm1', eventType: 'decision', content: clone(decision) });
  writeStore(store);
  return { decision, episode: getCompleteEpisode(store, episodeId) };
};

const classifyEffectiveness = (gain, threshold = DEFAULT_PARTIAL_GAIN_THRESHOLD) => {
  if (gain === null) return 'unknown';
  if (gain >= threshold) return 'effective';
  if (gain > 0) return 'partially_effective';
  return 'ineffective';
};

const buildExperienceLearned = ({ result, oeeGain, availabilityGain, targetCps }) => {
  if (result === 'effective') return `This intervention improved availability and increased the local OEE by ${((oeeGain ?? 0) * 100).toFixed(1)}%.`;
  if (result === 'partially_effective') return `This recommendation produced limited measurable improvement for ${safeText(targetCps, 'the target CPS')}.`;
  if (result === 'ineffective') return 'This recommendation did not produce measurable improvement.';
  if (availabilityGain !== null) return `Availability changed by ${(availabilityGain * 100).toFixed(1)}%; more feedback is required before reusing this strategy.`;
  return 'No operational feedback has been recorded yet for this episode.';
};

export const registerEffectiveness = (payload = {}) => {
  const store = readStore();
  const episodeId = safeText(payload.episodeId);
  const episode = store.episodes.find((item) => item.episodeId === episodeId);
  if (!episode) {
    const error = new Error('A valid episodeId is required to register effectiveness.');
    error.status = 404;
    throw error;
  }
  const feedbackEvents = store.events.filter(
    (event) => event.episodeId === episodeId && event.eventType === 'feedback'
  );
  if (!feedbackEvents.length) {
    const error = new Error('A persisted feedback event is required before registering HCM effectiveness.');
    error.status = 409;
    throw error;
  }

  const before = extractMetrics({
    metrics: payload.beforeMetrics,
    globalOEE: payload.beforeGlobalOEE,
    availability: payload.beforeAvailability,
    performance: payload.beforePerformance,
    quality: payload.beforeQuality,
  });
  const after = extractMetrics({
    metrics: payload.afterMetrics,
    globalOEE: payload.afterGlobalOEE,
    availability: payload.afterAvailability,
    performance: payload.afterPerformance,
    quality: payload.afterQuality,
  });
  before.oee = before.oee ?? toFiniteNumber(payload.beforeGlobalOEE, episode.oee);
  after.oee = after.oee ?? toFiniteNumber(payload.afterGlobalOEE);

  if (before.oee === null || after.oee === null) {
    const error = new Error('Comparable before and after OEE metrics are required to register HCM effectiveness.');
    error.status = 400;
    throw error;
  }
  for (const [windowLabel, metrics] of [['before', before], ['after', after]]) {
    for (const metric of ['availability', 'performance', 'quality', 'oee']) {
      if (metrics[metric] !== null && (metrics[metric] < 0 || metrics[metric] > 1)) {
        const error = new Error(`${windowLabel} ${metric} must be an absolute value between 0 and 1.`);
        error.status = 400;
        throw error;
      }
    }
  }
  for (const metric of ['availability', 'performance', 'quality']) {
    if ((before[metric] === null) !== (after[metric] === null)) {
      const error = new Error(`Metric ${metric} must be present in both beforeMetrics and afterMetrics.`);
      error.status = 400;
      throw error;
    }
  }

  const gains = {
    availabilityGain: before.availability !== null && after.availability !== null ? round(after.availability - before.availability) : null,
    performanceGain: before.performance !== null && after.performance !== null ? round(after.performance - before.performance) : null,
    qualityGain: before.quality !== null && after.quality !== null ? round(after.quality - before.quality) : null,
    oeeGain: before.oee !== null && after.oee !== null ? round(after.oee - before.oee) : null,
    healthChange: toFiniteNumber(payload.healthChange, null),
  };
  const threshold = toFiniteNumber(payload.partialGainThreshold, DEFAULT_PARTIAL_GAIN_THRESHOLD);
  const requestedProvenance = toObject(payload.evidenceProvenance);
  const genericEvidence = /^(?:evidence|physical evidence|evidence physical|source|reference|test|demo|synthetic|n\/?a|unknown|none|t\d+|\d+)$/i;
  const descriptiveEvidenceText = (value) => {
    const text = safeText(value);
    return text.length >= 5 && /[a-z]/i.test(text) && !genericEvidence.test(text);
  };
  const normalizeEvidenceProvenance = (windowName) => {
    const evidence = toObject(requestedProvenance[windowName]);
    const requestedClassification = safeText(evidence.classification, 'UNKNOWN').toUpperCase();
    const classification = ['PHYSICAL', 'SYNTHETIC', 'UNKNOWN'].includes(requestedClassification)
      ? requestedClassification
      : 'UNKNOWN';
    const source = safeText(evidence.source);
    const reference = safeText(evidence.reference);
    const interval = toObject(evidence.interval);
    const from = Date.parse(interval.from);
    const to = Date.parse(interval.to);
    if (!descriptiveEvidenceText(source) || !descriptiveEvidenceText(reference)) {
      const error = new Error(`${windowName} evidence requires descriptive source and reference values.`);
      error.status = 400;
      throw error;
    }
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      const error = new Error(`${windowName} evidence interval must contain valid from/to timestamps with to after from.`);
      error.status = 400;
      throw error;
    }
    const normalized = {
      classification,
      source,
      reference,
      interval: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
    };
    if (classification === 'SYNTHETIC') {
      if (!descriptiveEvidenceText(evidence.scenario)) {
        const error = new Error(`${windowName} synthetic evidence requires a descriptive scenario identifier.`);
        error.status = 400;
        throw error;
      }
      normalized.scenario = safeText(evidence.scenario);
    }
    if (classification === 'PHYSICAL') {
      const verification = toObject(evidence.physicalVerification);
      const verifiedStatus = ['PHYSICALLY_VALIDATED', 'PHYSICAL_EVIDENCE_VERIFIED'].includes(
        safeText(verification.evidenceStatus).toUpperCase()
      );
      if (verification.physicalValidated !== true || !verifiedStatus || !descriptiveEvidenceText(verification.acquisitionReference)) {
        const error = new Error(`${windowName} physical evidence requires verified acquisition metadata; a selected classification and free-text reference are insufficient.`);
        error.status = 400;
        throw error;
      }
      normalized.physicalVerification = clone(verification);
    }
    return normalized;
  };
  const evidenceProvenance = {
    before: normalizeEvidenceProvenance('before'),
    after: normalizeEvidenceProvenance('after'),
  };
  const result = VALID_EFFECTIVENESS.has(payload.result) ? payload.result : classifyEffectiveness(gains.oeeGain, threshold);
  const experienceLearned = safeText(payload.experienceLearned, buildExperienceLearned({ result, oeeGain: gains.oeeGain, availabilityGain: gains.availabilityGain, targetCps: episode.targetCps }));
  const timestamp = safeText(payload.timestamp, nowIso());
  const contentSignature = crypto
    .createHash('sha256')
    .update(stableStringify({ episodeId, before, after, threshold, evidenceProvenance }))
    .digest('hex');
  const existingEffectiveness = store.effectiveness.find((item) => item.episodeId === episodeId);
  if (existingEffectiveness) {
    if (existingEffectiveness.contentSignature === contentSignature) {
      return {
        effectiveness: clone(existingEffectiveness),
        episode: getCompleteEpisode(store, episodeId),
        reused: true,
      };
    }
    const error = new Error('Effectiveness has already been registered for this HCM episode.');
    error.status = 409;
    throw error;
  }
  const effectiveness = {
    effectivenessId: makeId('hcm_effectiveness'),
    episodeId,
    timestamp,
    beforeMetrics: before,
    afterMetrics: after,
    beforeGlobalOEE: before.oee,
    afterGlobalOEE: after.oee,
    globalOEEGain: gains.oeeGain,
    ...gains,
    evidenceProvenance,
    result,
    experienceLearned,
    notes: safeText(payload.notes),
    feedbackEventId: feedbackEvents.at(-1).eventId,
    contentSignature,
  };

  store.events.push({ eventId: makeId('hcm_event'), episodeId, timestamp, source: 'hcm', eventType: 'effectiveness', content: clone(effectiveness) });
  store.events.push({ eventId: makeId('hcm_event'), episodeId, timestamp, source: 'hcm', eventType: 'experience_learned', content: { experienceLearned, result } });

  store.effectiveness.push(effectiveness);
  store.episodes = store.episodes.map((item) =>
    item.episodeId === episodeId ? { ...item, status: VALID_EPISODE_STATUS.has(payload.status) ? payload.status : 'closed', closedAt: nowIso() } : item
  );
  writeStore(store);
  return { effectiveness, episode: getCompleteEpisode(store, episodeId) };
};

export const registerKnowledgeItem = (payload = {}) => {
  const store = readStore();
  const originalKnowledge = buildOriginalKnowledge(payload);
  const cpsId = normalizeCpsId(payload.cpsId || originalKnowledge.cpsId);
  const source = safeText(payload.source, 'cps');

  if (!cpsId) {
    const error = new Error('cpsId is required to register a knowledge item.');
    error.status = 400;
    throw error;
  }
  if (!Object.keys(toObject(originalKnowledge)).length) {
    const error = new Error('originalKnowledge is required to register a knowledge item.');
    error.status = 400;
    throw error;
  }

  const contentSignature = makeKnowledgeSignature({ cpsId, source, originalKnowledge });
  const existing = store.knowledgeItems.find(
    (item) => item.cpsId === cpsId && item.source === source && item.contentSignature === contentSignature
  );
  const requestedEpisodeId = safeText(payload.episodeId);

  if (existing) {
    if (requestedEpisodeId) validateKnowledgeAssociation(store, existing, requestedEpisodeId);
    const updated = {
      ...existing,
      episodeId: existing.episodeId || requestedEpisodeId,
      lastSeenAt: nowIso(),
      seenCount: (existing.seenCount || 1) + 1,
    };
    store.knowledgeItems = store.knowledgeItems.map((item) =>
      item.knowledgeId === existing.knowledgeId ? updated : item
    );
    writeStore(store);
    return { knowledgeItem: clone(updated), reused: true };
  }

  const createdAt = safeText(payload.createdAt || payload.timestamp, nowIso());
  const knowledgeItem = {
    knowledgeId: `knowledge_${crypto.randomUUID()}`,
    cpsId,
    source,
    timestamp: safeText(payload.timestamp, createdAt),
    createdAt,
    originalKnowledge,
    contentSignature,
    episodeId: safeText(payload.episodeId),
    humanCuration: null,
    curationHistory: [],
    seenCount: 1,
    lastSeenAt: createdAt,
  };

  if (requestedEpisodeId) validateKnowledgeAssociation(store, knowledgeItem, requestedEpisodeId);

  store.knowledgeItems.push(knowledgeItem);
  writeStore(store);
  return { knowledgeItem: clone(knowledgeItem), reused: false };
};

export const listKnowledgeItems = (filters = {}) => {
  const store = readStore({ cached: true });
  const cpsId = normalizeCpsId(filters.cpsId);
  const source = safeText(filters.source);
  const items = applyLimit(store.knowledgeItems
    .filter((item) => (!cpsId || item.cpsId === cpsId) && (!source || item.source === source))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), filters.limit)
    .map(clone);
  return items;
};

export const getKnowledgeItemById = (knowledgeId) => {
  const store = readStore({ cached: true });
  return clone(getKnowledgeItem(store, safeText(knowledgeId)));
};

export const curateKnowledgeItem = (knowledgeId, payload = {}, options = {}) => {
  const immutableAttempt = Object.keys(toObject(payload)).filter((key) => IMMUTABLE_KNOWLEDGE_FIELDS.has(key));
  if (immutableAttempt.length) {
    const error = new Error('Curation cannot modify immutable knowledge fields.');
    error.status = 400;
    error.details = { immutableFields: immutableAttempt };
    throw error;
  }

  const store = readStore();
  const id = safeText(knowledgeId);
  const existing = getKnowledgeItem(store, id);
  if (!existing) {
    const error = new Error('Knowledge item not found.');
    error.status = 404;
    throw error;
  }

  const status = safeText(payload.status).toUpperCase();
  const comment = safeText(payload.comment);
  if (!VALID_CURATION_STATUS.has(status)) {
    const error = new Error('Invalid curation status.');
    error.status = 400;
    error.details = { allowed: [...VALID_CURATION_STATUS] };
    throw error;
  }
  if (['ANNOTATED', 'REJECTED'].includes(status) && !comment) {
    const error = new Error('A comment is required for ANNOTATED or REJECTED curation.');
    error.status = 400;
    throw error;
  }

  const curatedAt = nowIso();
  const contributor = resolveHumanContributor({
    authenticatedIdentity: options.authenticatedIdentity,
    declaredIdentity: payload.curatedBy,
  });
  const curation = {
    status,
    comment,
    curatedBy: contributor.subject || null,
    curatedAt,
    contributor,
    ...(isLocalHcmCpsId(existing.cpsId)
      ? {
          provenance: buildHumanProvenance({
            origin: contributor.subject,
            timestamp: curatedAt,
            reference: contributor.authenticationId,
          }),
        }
      : {}),
  };
  const updated = {
    ...existing,
    humanCuration: curation,
    curationHistory: [...toArray(existing.curationHistory), curation],
  };

  store.knowledgeItems = store.knowledgeItems.map((item) => (item.knowledgeId === id ? updated : item));

  if (updated.episodeId && store.episodes.some((episode) => episode.episodeId === updated.episodeId)) {
    store.events.push({
      eventId: makeId('hcm_event'),
      episodeId: updated.episodeId,
      timestamp: curation.curatedAt,
      source: 'hcm',
      eventType: 'knowledge_curated',
      content: {
        knowledgeId: updated.knowledgeId,
        cpsId: updated.cpsId,
        curationStatus: curation.status,
        comment: curation.comment,
        curatedBy: curation.curatedBy,
        curatedAt: curation.curatedAt,
        contributor: curation.contributor,
        provenance: curation.provenance,
        episodeId: updated.episodeId,
      },
    });
  }

  writeStore(store);
  return { knowledgeItem: clone(updated), curation };
};

export const listEpisodes = (filters = {}) => {
  const cachedStore = readStore({ cached: true });
  const store = {
    ...cachedStore,
    episodes: cachedStore.episodes.map((episode) => ({ ...episode })),
  };
  markTimedOutEpisodes(store, filters);
  const status = safeText(filters.status).toLowerCase();
  const episodes = store.episodes
    .filter((episode) => !status || episode.status === status)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  return applyLimit(episodes, filters.limit);
};

export const getEpisode = (episodeId) => {
  const cachedStore = readStore({ cached: true });
  const store = {
    ...cachedStore,
    episodes: cachedStore.episodes.map((episode) => ({ ...episode })),
  };
  markTimedOutEpisodes(store);
  return getCompleteEpisode(store, episodeId);
};

export const listEffectiveness = (filters = {}) => {
  const store = readStore({ cached: true });
  const effectiveness = [...store.effectiveness].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)
  );
  return applyLimit(effectiveness, filters.limit);
};

export const retrieveLevel1Experiences = (query = {}) => {
  const store = readStore({ cached: true });
  return evaluateLevel1Experiences({
    ...store,
    currentContext: toObject(query.currentContext),
    currentEpisodeId: safeText(query.currentEpisodeId),
    before: query.before,
    limit: query.limit,
  });
};

export const cognitiveEpisodicMemoryService = {
  openEpisode,
  registerEvent,
  registerDecision,
  registerEffectiveness,
  registerKnowledgeItem,
  associateKnowledgeItem,
  listKnowledgeItems,
  getKnowledgeItemById,
  curateKnowledgeItem,
  listEpisodes,
  getEpisode,
  listEffectiveness,
  retrieveLevel1Experiences,
  finalizeEpisodeWithoutEffectiveness,
};
