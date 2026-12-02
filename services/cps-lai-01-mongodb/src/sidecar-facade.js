import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getActiveOfficialAasReference } from '../../../lib/evolution/officialAasCatalog.mjs';
import { QueryApiError, queryResource, RESOURCES } from '../../cps-lai-mongodb-common/query-api.js';

export const CPSLAI1_EQUIPMENT_TYPE = 'cpslai1';
export const DEFAULT_DATA_MAX_AGE_SECONDS = 60;
export const DEFAULT_DATA_MAX_FUTURE_SKEW_SECONDS = 5;
export const SNAPSHOT_CANDIDATE_LIMIT = 10;

const COLLECTION_ROUTES = Object.freeze({
  operational_records: '/api/v1/operational',
  cognitive_knowledge: '/api/v1/cognitive',
  ppu_events: '/api/v1/ppu/events',
  hcm_episodes: '/api/v1/hcm/episodes',
  hcm_knowledge: '/api/v1/hcm/knowledge',
});

const SUBMODEL_ALIASES = Object.freeze({
  Nameplate: 'DigitalNameplate',
  TechnicalData: 'TechnicalData',
  OperationalData: 'OperationalData',
});

const defaultAasRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../cps-defs');

function integerSetting(env, name, fallback, { minimum = 0 } = {}) {
  const raw = String(env[name] ?? '').trim();
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) < minimum) throw new Error(`${name} must be an integer greater than or equal to ${minimum}.`);
  return Number(raw);
}

function booleanSetting(env, name, fallback) {
  const raw = String(env[name] ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  if (!['true', 'false'].includes(raw)) throw new Error(`${name} must be true or false.`);
  return raw === 'true';
}

export function loadSnapshotPolicy(env = process.env, prefix = 'CPSLAI1') {
  return Object.freeze({
    // Experimental integration guard, not a normative CPS or Data Space requirement.
    maxAgeSeconds: integerSetting(env, `${prefix}_DATA_MAX_AGE_SECONDS`, DEFAULT_DATA_MAX_AGE_SECONDS, { minimum: 1 }),
    maxFutureSkewSeconds: integerSetting(env, `${prefix}_DATA_MAX_FUTURE_SKEW_SECONDS`, DEFAULT_DATA_MAX_FUTURE_SKEW_SECONDS),
    requirePhysicalValidation: booleanSetting(env, `${prefix}_DATA_REQUIRE_PHYSICAL_VALIDATION`, true),
    candidateLimit: SNAPSHOT_CANDIDATE_LIMIT,
  });
}

function facadeError(status, code, message, details) {
  return new QueryApiError(status, code, message, details);
}

function singleParameter(url, name) {
  const values = url.searchParams.getAll(name);
  if (values.length > 1) throw facadeError(400, 'INVALID_PARAMETER', `${name} must be provided once.`);
  return values[0]?.trim() || null;
}

function validateOnlyParameters(url, allowed) {
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key)) throw facadeError(400, 'UNSUPPORTED_PARAMETER', `${key} is not supported for this resource.`);
  }
}

export function loadOfficialCpsLaiAas(equipmentType, { aasRoot = defaultAasRoot, fileSystem = fs } = {}) {
  if (!/^cpslai[123]$/.test(equipmentType)) throw facadeError(500, 'CPS_IDENTITY_INVALID', 'A supported CPS identity is required.');
  const reference = getActiveOfficialAasReference(equipmentType);
  const resolvedRoot = path.resolve(aasRoot);
  const resolvedFile = path.resolve(resolvedRoot, reference.locator);
  const relative = path.relative(resolvedRoot, resolvedFile);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw facadeError(500, 'AAS_SOURCE_PATH_INVALID', 'The official AAS locator is outside the configured root.');
  }

  let bytes;
  try {
    bytes = fileSystem.readFileSync(resolvedFile);
  } catch {
    throw facadeError(503, 'AAS_UNAVAILABLE', 'The official AAS document is unavailable.');
  }
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== reference.contentHash) {
    throw facadeError(503, 'AAS_HASH_MISMATCH', 'The official AAS document failed SHA-256 verification.');
  }

  let document;
  try {
    document = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw facadeError(503, 'AAS_INVALID', 'The official AAS document is not valid JSON.');
  }
  const shells = document.assetAdministrationShells;
  const submodels = document.submodels;
  if (!Array.isArray(shells) || shells.length !== 1 || !Array.isArray(submodels)) {
    throw facadeError(503, 'AAS_ENVIRONMENT_INVALID', 'The official document is not a supported AAS Environment.');
  }
  const shell = shells[0];
  if (shell.id !== reference.aasId || shell.assetInformation?.globalAssetId !== reference.assetId) {
    throw facadeError(503, 'AAS_IDENTITY_MISMATCH', 'The official AAS identity does not match its authorized catalog reference.');
  }
  return { document, hash, reference };
}

export function loadOfficialCpsLai1Aas(options = {}) {
  return loadOfficialCpsLaiAas(CPSLAI1_EQUIPMENT_TYPE, options);
}

function filterAasEnvironment(document, requestedSubmodel) {
  if (!requestedSubmodel) return document;
  const idShort = SUBMODEL_ALIASES[requestedSubmodel];
  if (!idShort) {
    throw facadeError(400, 'INVALID_SUBMODEL', 'submodel must be Nameplate, TechnicalData, or OperationalData.');
  }
  const selected = document.submodels.find((submodel) => submodel.idShort === idShort);
  if (!selected) throw facadeError(503, 'AAS_SUBMODEL_UNAVAILABLE', 'The requested official AAS submodel is unavailable.');
  const shell = structuredClone(document.assetAdministrationShells[0]);
  shell.submodels = (shell.submodels || []).filter((reference) =>
    reference?.keys?.some((key) => key.type === 'Submodel' && key.value === selected.id));
  return { assetAdministrationShells: [shell], submodels: [structuredClone(selected)] };
}

function queryUrl(url, { collection, snapshot = false }) {
  const translated = new URL(url);
  translated.searchParams.delete('collection');
  if (snapshot) {
    translated.searchParams.set('limit', String(SNAPSHOT_CANDIDATE_LIMIT));
    translated.searchParams.set('order', 'desc');
    translated.searchParams.delete('cursor');
  }
  translated.pathname = COLLECTION_ROUTES[collection];
  return translated;
}

function stateFromOperational(record) {
  const candidates = [
    record?.projection?.operationalState,
    record?.operationalState,
    record?.payload?.operationalState,
    record?.payload?.state,
    record?.payload?.data?.operationalState,
  ];
  return candidates.find((value) => typeof value === 'string' && value.trim())?.trim().toLowerCase() || 'unavailable';
}

function evidenceValues(record, field) {
  return [
    record?.[field],
    record?.provenance?.[field],
    record?.sourceMetadata?.[field],
    record?.payload?.[field],
    record?.payload?.provenance?.[field],
    record?.payload?.evidence?.[field],
  ].filter((value) => value !== undefined && value !== null);
}

function inspectSnapshotCandidate(record, policy, currentTime) {
  const parsedTimestamp = new Date(record?.sourceTimestamp);
  if (!record?.sourceTimestamp || !Number.isFinite(parsedTimestamp.getTime())) {
    return { eligible: false, reason: 'INVALID_SOURCE_TIMESTAMP', timestamp: null };
  }
  const ageMs = currentTime.getTime() - parsedTimestamp.getTime();
  const timestamp = parsedTimestamp.toISOString();
  if (ageMs < -(policy.maxFutureSkewSeconds * 1000)) {
    return { eligible: false, reason: 'FUTURE_SOURCE_TIMESTAMP', timestamp };
  }
  const origins = evidenceValues(record, 'evidenceOrigin').map((value) => String(value).trim().toUpperCase());
  const producers = evidenceValues(record, 'producerComponent').map((value) => String(value).trim().toUpperCase());
  if (origins.some((value) => value.includes('SYNTHETIC')) || producers.some((value) => value.includes('TEMP_DEMO'))) {
    return { eligible: false, reason: 'SYNTHETIC_EVIDENCE', timestamp };
  }
  if (ageMs > policy.maxAgeSeconds * 1000) {
    return { eligible: false, reason: 'STALE_OPERATIONAL_DATA', timestamp };
  }

  const physicalValidation = evidenceValues(record, 'physicalValidation').some((value) => value === true);
  if (policy.requirePhysicalValidation && !physicalValidation) {
    return { eligible: false, reason: 'PHYSICAL_VALIDATION_REQUIRED', timestamp };
  }
  const state = stateFromOperational(record);
  if (state === 'unavailable') return { eligible: false, reason: 'OPERATIONAL_STATE_UNAVAILABLE', timestamp };
  return {
    eligible: true,
    record,
    state,
    timestamp,
    ageSeconds: Math.max(0, ageMs / 1000),
    physicalValidation,
    evidenceOrigin: origins[0] || null,
  };
}

function selectSnapshot(records, policy, currentTime) {
  if (!records.length) return { eligible: false, reason: 'NO_PERSISTED_OPERATIONAL_DATA', timestamp: null, evaluatedRecords: 0 };
  let firstFailure = null;
  for (const record of records.slice(0, policy.candidateLimit)) {
    const inspected = inspectSnapshotCandidate(record, policy, currentTime);
    if (inspected.eligible) return { ...inspected, evaluatedRecords: records.indexOf(record) + 1 };
    firstFailure ||= inspected;
  }
  return { ...firstFailure, evaluatedRecords: Math.min(records.length, policy.candidateLimit) };
}

function availableMetrics(snapshot) {
  const record = snapshot.record;
  return {
    source: 'operational_records',
    recordId: record.recordId,
    recordType: record.recordType || null,
    sourceTimestamp: snapshot.timestamp,
    ageSeconds: snapshot.ageSeconds,
    evidence: {
      evidenceOrigin: snapshot.evidenceOrigin,
      physicalValidation: snapshot.physicalValidation,
    },
    ...(record.projection && typeof record.projection === 'object' ? { projection: record.projection } : {}),
  };
}

function unavailableMetrics(snapshot, policy) {
  return {
    source: 'operational_records',
    availability: snapshot.reason,
    latestSourceTimestamp: snapshot.timestamp,
    evaluatedRecords: snapshot.evaluatedRecords,
    policy: {
      maxAgeSeconds: policy.maxAgeSeconds,
      maxFutureSkewSeconds: policy.maxFutureSkewSeconds,
      requirePhysicalValidation: policy.requirePhysicalValidation,
    },
  };
}

async function safeQuery(options) {
  try {
    return await queryResource(options);
  } catch (error) {
    if (error instanceof QueryApiError) throw error;
    throw facadeError(503, 'DATABASE_UNAVAILABLE', 'The read database is unavailable.');
  }
}

export function createCpsLaiSidecarRoutes({
  equipmentType,
  envPrefix,
  aasRoot = defaultAasRoot,
  fileSystem = fs,
  now = () => new Date(),
  snapshotPolicy,
} = {}) {
  if (!/^cpslai[123]$/.test(equipmentType)) throw facadeError(500, 'CPS_IDENTITY_INVALID', 'A supported CPS identity is required.');
  const prefix = envPrefix || equipmentType.toUpperCase();
  const effectiveSnapshotPolicy = snapshotPolicy || loadSnapshotPolicy(process.env, prefix);
  const official = () => loadOfficialCpsLaiAas(equipmentType, { aasRoot, fileSystem });
  return Object.freeze({
    '/api/aas': async ({ url }) => {
      validateOnlyParameters(url, new Set(['submodel']));
      const requestedSubmodel = singleParameter(url, 'submodel');
      const { document, hash, reference } = official();
      return {
        body: filterAasEnvironment(document, requestedSubmodel),
        headers: {
          'X-Asset-Id': reference.assetId,
          'X-AAS-Source-SHA256': hash,
        },
      };
    },
    '/api/data': async ({ db, cpsId, url }) => {
      const { reference } = official();
      const collection = singleParameter(url, 'collection');
      if (collection && !COLLECTION_ROUTES[collection]) {
        throw facadeError(400, 'INVALID_COLLECTION', `collection must be one of: ${Object.keys(COLLECTION_ROUTES).join(', ')}.`);
      }
      const selectedCollection = collection || 'operational_records';
      const resource = RESOURCES[COLLECTION_ROUTES[selectedCollection]];
      const queried = await safeQuery({
        db,
        cpsId,
        resource,
        url: queryUrl(url, { collection: selectedCollection, snapshot: !collection }),
        now,
      });
      const generatedAt = now();
      if (!collection) {
        const snapshot = selectSnapshot(queried.data, effectiveSnapshotPolicy, generatedAt);
        return { body: {
          equipmentId: reference.assetId,
          equipmentType,
          eclassIrdi: null,
          eclassClass: null,
          timestamp: snapshot.eligible ? snapshot.timestamp : null,
          state: snapshot.eligible ? snapshot.state : 'unavailable',
          metrics: snapshot.eligible ? availableMetrics(snapshot) : unavailableMetrics(snapshot, effectiveSnapshotPolicy),
        } };
      }
      return { body: {
        equipmentId: reference.assetId,
        equipmentType,
        eclassIrdi: null,
        eclassClass: null,
        timestamp: generatedAt.toISOString(),
        state: 'historical',
        metrics: { dataset: selectedCollection, records: queried.data, page: queried.page, provenance: queried.provenance },
      } };
    },
  });
}

export function createCpsLai1SidecarRoutes(options = {}) {
  return createCpsLaiSidecarRoutes({ ...options, equipmentType: CPSLAI1_EQUIPMENT_TYPE, envPrefix: 'CPSLAI1' });
}

export const CPSLAI1_SIDECAR_COLLECTIONS = Object.freeze(Object.keys(COLLECTION_ROUTES));
