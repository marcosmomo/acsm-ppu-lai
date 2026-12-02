import { buildEvolutionCycleReadModel } from './evolutionCycleReadModel.mjs';
import { buildAasFunctionalCardPresentation } from './aasFunctionalCardPresentation.mjs';

export const EVOLUTION_CYCLE_QUERY_VERSION = 'evolution-cycle-query/1.0.0';
const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
const clone = (value) => value == null ? value : structuredClone(value);
const identityFields = ['cpsId', 'plugEventId', 'plugCycleId', 'profileId'];
const aasIdentityFields = ['aasReferenceId', 'aasId', 'assetId', 'contentHash', 'sourceId', 'sourceType', 'functionalHash'];
const optionalAasIdentityFields = ['aasVersion', 'aasRevision'];
const conflictCodes = new Set(['AAS_CONTENT_HASH_MISMATCH', 'AAS_EXPECTED_HASH_MISMATCH', 'AAS_IDENTITY_MISMATCH', 'AAS_REFERENCE_NOT_AUTHORIZED']);

function emptyProjection(cpsId, status, reason) {
  const readModel = buildEvolutionCycleReadModel();
  return {
    schemaVersion: EVOLUTION_CYCLE_QUERY_VERSION,
    status,
    correlationStatus: status === 'CONFLICT' ? 'CONFLICT' : status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'UNCORRELATED',
    bindingStatus: status === 'UNBOUND' ? 'UNBOUND' : status === 'CONFLICT' ? 'CONFLICT' : 'UNAVAILABLE',
    evolutionStatus: 'EVOLUTION_NOT_PROCESSED',
    identity: Object.fromEntries(identityFields.map((field) => [field, null])),
    aas: null,
    evolution: { status: 'EVOLUTION_NOT_PROCESSED', differences: [], evidenceLevel: 'NOT_AVAILABLE' },
    evidenceLevel: 'NOT_AVAILABLE',
    issues: reason ? [{ code: reason }] : [],
    readModel,
    card: buildAasFunctionalCardPresentation({ cpsId }),
  };
}

function fail(cpsId, status, reason) {
  return emptyProjection(cpsId, status, reason);
}

function cycleFailure(cpsId, identity, cycle, status, reason, correlationOverride = null, counterpartIdentity = null, evolution = null) {
  const base = emptyProjection(cpsId, status, reason);
  const correlationStatus = correlationOverride || (status === 'CONFLICT' ? 'CONFLICT' : 'CORRELATED');
  const cycleProjection = cycle ? {
    state: cycle.state || 'UNAVAILABLE',
    lifecyclePhase: cycle.state === 'CLOSED' ? 'unplug' : 'plug',
    governanceStatus: null,
  } : null;
  const readModel = buildEvolutionCycleReadModel({
    cycleAuthority: { identity, lifecyclePhase: cycleProjection?.lifecyclePhase, cycleState: cycleProjection?.state, sourceType: 'TRANSACTIONAL_CYCLE_AUTHORITY' },
    ...(counterpartIdentity ? { governance: { identity: counterpartIdentity } } : {}),
    ...(evolution ? { evolution } : {}),
  });
  return {
    ...base,
    ...(evolution ? { evolutionStatus: evolution.status, evolution: clone(evolution) } : {}),
    correlationStatus,
    bindingStatus: status === 'CONFLICT' ? 'CONFLICT' : status === 'UNBOUND' ? 'UNBOUND' : 'UNAVAILABLE',
    identity: clone(identity),
    cycle: cycleProjection,
    readModel,
    card: status === 'CONFLICT'
      ? { state: 'CONFLICT', reason, cpsId, aas: null, binding: null, evolution: clone(evolution || { status: 'NOT_AVAILABLE' }) }
      : { state: 'UNAVAILABLE', reason, cpsId, aas: null, binding: null, evolution: clone(evolution || { status: 'NOT_AVAILABLE' }) },
  };
}

function identityConflict(cpsId, identity, expectedIdentity) {
  const base = emptyProjection(cpsId, 'CONFLICT', 'REQUESTED_CYCLE_IDENTITY_CONFLICT');
  const requested = Object.fromEntries(identityFields.map((field) => [field, text(expectedIdentity?.[field]) || identity[field]]));
  const readModel = buildEvolutionCycleReadModel({
    cycleAuthority: { identity, lifecyclePhase: 'plug', cycleState: 'ACTIVE', governanceStatus: 'UNAVAILABLE' },
    governance: { identity: requested, governanceStatus: 'UNAVAILABLE' },
  });
  return {
    ...base,
    identity: clone(identity),
    readModel,
    card: { state: 'CONFLICT', reason: 'CYCLE_IDENTITY_CONFLICT', cpsId, aas: null, binding: null, evolution: { status: 'NOT_AVAILABLE' } },
  };
}

function findEvolution(document, identity, requestedEvolutionEventId = null) {
  const sameCycle = (item) => item.cpsId === identity.cpsId && item.plugEventId === identity.plugEventId &&
    item.plugCycleId === identity.plugCycleId;
  const records = [
    ...Object.values(document?.identityIndex || {}),
    ...Object.values(document?.snapshots || {}),
    ...Object.values(document?.comparisons || {}),
    ...Object.values(document?.processing || {}),
    ...Object.values(document?.observerFailures || {}),
  ];
  const related = records.filter((item) => item.cpsId === identity.cpsId &&
    (item.plugEventId === identity.plugEventId || item.plugCycleId === identity.plugCycleId));
  if (related.some((item) => !text(item.plugCycleId) || !text(item.profileId))) {
    return { conflict: 'EVOLUTION_RECORD_IDENTITY_INCOMPLETE', value: null };
  }
  if (related.some((item) => item.plugEventId !== identity.plugEventId || item.plugCycleId !== identity.plugCycleId ||
      item.profileId !== identity.profileId)) {
    return { conflict: related.some((item) => item.profileId !== identity.profileId)
      ? 'EVOLUTION_PROFILE_IDENTITY_CONFLICT' : 'EVOLUTION_CYCLE_IDENTITY_CONFLICT', value: null };
  }
  const snapshots = Object.values(document?.snapshots || {}).filter((item) => sameCycle(item) && item.profileId === identity.profileId);
  const comparisons = Object.values(document?.comparisons || {}).filter((item) => sameCycle(item) && item.profileId === identity.profileId);
  const failureFor = (item) => sameCycle(item) && item.profileId === identity.profileId && item.state === 'FAILED' &&
    (!requestedEvolutionEventId || (item.evolutionEventId || item.plugEventId) === requestedEvolutionEventId);
  const processingFailures = Object.values(document?.processing || {}).filter(failureFor);
  const observerFailures = Object.values(document?.observerFailures || {}).filter(failureFor);
  const failedRecord = processingFailures.at(-1) || observerFailures.at(-1) || null;
  const failedProjection = (failure) => ({
    status: 'FAILED',
    evolutionEventId: failure.evolutionEventId || failure.plugEventId,
    observationType: failure.observationType || 'PLUG',
    triggerEventId: failure.triggerEventId || null,
    snapshotId: null,
    comparisonId: null,
    previousSnapshotId: null,
    functionalHash: null,
    functionalVersion: null,
    differences: [],
    observations: [],
    evidenceLevel: 'NOT_AVAILABLE',
    failure: {
      failureId: failure.failureId || null,
      code: failure.lastError?.code || 'EVOLUTION_PROCESSING_FAILED',
      message: failure.lastError?.message || 'Evolution processing failed.',
    },
  });
  if (!snapshots.length) {
    if (failedRecord) return { conflict: null, value: failedProjection(failedRecord) };
    return { conflict: null, value: null };
  }
  const observations = snapshots.map((snapshot) => {
    const matching = comparisons.filter((item) => item.currentSnapshotId === snapshot.snapshotId);
    if (matching.length !== 1 || snapshot.plugCycleId !== identity.plugCycleId ||
        matching[0].plugCycleId !== identity.plugCycleId || matching[0].profileId !== identity.profileId ||
        matching[0].plugEventId !== identity.plugEventId) return null;
    const comparison = matching[0];
    if (snapshot.aasReference?.contentHash !== comparison.aasReference?.contentHash) return null;
    if (snapshot.observationType === 'RETURN' && (!snapshot.evolutionEventId ||
        snapshot.originatingPlugEventId !== identity.plugEventId ||
        snapshot.trigger?.operation !== 'RETURN' || snapshot.trigger?.result !== 'COMPLETED' ||
        snapshot.trigger?.cpsId !== identity.cpsId || snapshot.trigger?.plugCycleId !== identity.plugCycleId ||
        snapshot.trigger?.profileId !== identity.profileId || !text(snapshot.trigger?.eventId) || !text(snapshot.trigger?.transitionId))) return null;
    return {
      evolutionEventId: snapshot.evolutionEventId || snapshot.plugEventId,
      observationType: snapshot.observationType || 'PLUG',
      cpsId: snapshot.cpsId,
      plugCycleId: snapshot.plugCycleId,
      profileId: snapshot.profileId,
      originatingPlugEventId: snapshot.originatingPlugEventId || snapshot.plugEventId,
      triggerEventId: snapshot.triggerEventId || null,
      observationSequence: Number(snapshot.observationSequence || 1),
      snapshotId: snapshot.snapshotId,
      comparisonId: comparison.comparisonId,
      previousSnapshotId: comparison.previousSnapshotId || null,
      functionalHash: snapshot.functionalHash,
      functionalVersion: snapshot.functionalVersion,
      status: comparison.status,
      differences: clone(comparison.differences || []),
      evidenceLevel: 'DECLARED_ONLY',
      aasReference: clone(snapshot.aasReference || null),
      provenance: clone(snapshot.provenance || snapshot.aasReference?.provenance || null),
    };
  });
  if (observations.some((item) => !item) || comparisons.length !== snapshots.length) {
    return { conflict: 'EVOLUTION_RECORD_NOT_UNIQUE', value: null };
  }
  observations.sort((left, right) => left.observationSequence - right.observationSequence ||
    left.evolutionEventId.localeCompare(right.evolutionEventId));
  const selected = requestedEvolutionEventId
    ? observations.find((item) => item.evolutionEventId === requestedEvolutionEventId)
    : observations.at(-1);
  if (!selected) {
    if (failedRecord) return { conflict: null, value: failedProjection(failedRecord) };
    return { conflict: 'EVOLUTION_OBSERVATION_NOT_FOUND', value: null };
  }
  return {
    conflict: null,
    value: {
      ...clone(selected),
      observations: clone(observations),
    },
  };
}

function toReadModelAas(resolved) {
  return {
    aasId: resolved.aasId, assetId: resolved.assetId, version: resolved.version,
    contentHash: resolved.contentHash, sourceType: resolved.sourceType,
    operational: resolved.operational, evidenceLevel: resolved.evidenceLevel,
    provenance: { sourceId: resolved.sourceId, sourceType: resolved.sourceType, operational: resolved.operational, experimental: resolved.sourceType.includes('EXPERIMENTAL') },
    capabilities: resolved.capabilities, services: resolved.services,
  };
}

/**
 * Query-only projection over injected providers. Providers must expose reads;
 * AAS resolution explicitly disables archive writes and Evolution is inspected,
 * never calculated. No filesystem, Store or operational module is imported.
 */
export function createEvolutionCycleQuery({ cycleProvider, aasSource, evolutionProvider, allowExperimentalSources = false } = {}) {
  if (typeof cycleProvider?.readCycle !== 'function' || typeof aasSource?.resolve !== 'function' ||
      typeof evolutionProvider?.inspect !== 'function') {
    throw new TypeError('Cycle, verified AAS and Evolution read providers are required.');
  }

  return Object.freeze({
    async query({ cpsId, plugCycleId, expectedIdentity = null, evolutionEventId = null } = {}) {
      const key = text(cpsId)?.toLowerCase().replace(/[^a-z0-9]/g, '') || null;
      const cycleId = text(plugCycleId);
      if (!key || !cycleId) return fail(key, 'UNAVAILABLE', 'CYCLE_QUERY_IDENTITY_REQUIRED');

      let record;
      try { record = await cycleProvider.readCycle({ cpsId: key, plugCycleId: cycleId }); }
      catch (error) { return fail(key, 'UNAVAILABLE', error?.code || 'CYCLE_SOURCE_UNAVAILABLE'); }
      const cycle = record?.cycle;
      const profile = record?.profile;
      if (!cycle) return fail(key, 'UNAVAILABLE', 'CYCLE_NOT_FOUND_OR_UNAVAILABLE');
      if (cycle.cpsId !== key || cycle.plugCycleId !== cycleId) return fail(key, 'CONFLICT', 'CYCLE_AUTHORITY_IDENTITY_CONFLICT');
      const cycleIdentity = {
        cpsId: cycle.cpsId, plugEventId: cycle.plugEventId,
        plugCycleId: cycle.plugCycleId, profileId: cycle.governanceProfileId || null,
      };
      if (!profile || cycle.governanceProfileId !== profile.profileId || profile.plugCycleId !== cycle.plugCycleId ||
          profile.plugEventId !== cycle.plugEventId || (profile.cpsId && profile.cpsId !== key) || !text(profile.status)) {
        const profileIdentity = profile ? {
          cpsId: profile.cpsId || key, plugEventId: profile.plugEventId || null,
          plugCycleId: profile.plugCycleId || null, profileId: profile.profileId || null,
        } : null;
        return cycleFailure(key, cycleIdentity, cycle, profile ? 'CONFLICT' : 'UNAVAILABLE', 'CYCLE_GOVERNANCE_PROFILE_MISMATCH', profile ? 'CONFLICT' : 'UNAVAILABLE', profileIdentity);
      }
      if (!['ACTIVE', 'CLOSED'].includes(cycle.state) || cycle.checkpoints?.lifecycleTransitioned !== true || !cycle.activationEvidence) {
        return cycleFailure(key, cycleIdentity, cycle, 'UNBOUND', 'CYCLE_NOT_ACCEPTED_BY_LIFECYCLE_AUTHORITY');
      }

      const identity = { ...cycleIdentity, profileId: profile.profileId };
      if (expectedIdentity && identityFields.some((field) => text(expectedIdentity[field]) && text(expectedIdentity[field]) !== identity[field])) {
        return identityConflict(key, identity, expectedIdentity);
      }
      const cycleFrozenAas = cycle.aasReference ? {
        aasReferenceId: cycle.aasReference.referenceId,
        aasId: cycle.aasReference.aasId,
        assetId: cycle.aasReference.assetId,
        contentHash: cycle.aasReference.contentHash,
        sourceId: cycle.aasReference.sourceId,
        sourceType: cycle.aasReference.sourceType,
        aasVersion: cycle.aasReference.version ?? null,
        aasRevision: cycle.aasReference.revision ?? null,
        functionalHash: cycle.identity?.functionalHash ?? null,
      } : cycle.identity || {};
      let evolutionDocument;
      let evolutionSourceUnavailable = false;
      try { evolutionDocument = await evolutionProvider.inspect(); }
      catch { evolutionDocument = null; evolutionSourceUnavailable = true; }
      const evolutionResult = findEvolution(evolutionDocument, identity, text(evolutionEventId));
      if (evolutionResult.value?.status === 'FAILED') {
        return cycleFailure(key, identity, cycle, 'UNAVAILABLE', 'EVOLUTION_PROCESSING_FAILED', 'CORRELATED', null, evolutionResult.value);
      }
      const observedReference = evolutionResult.value?.aasReference;
      const frozenAas = cycle.aasReference && observedReference ? {
        aasReferenceId: observedReference.referenceId,
        aasId: observedReference.aasId,
        assetId: observedReference.assetId,
        contentHash: observedReference.contentHash,
        sourceId: observedReference.sourceId,
        sourceType: observedReference.sourceType,
        aasVersion: observedReference.version ?? null,
        aasRevision: observedReference.revision ?? null,
        functionalHash: evolutionResult.value.functionalHash,
      } : cycleFrozenAas;
      if (aasIdentityFields.some((field) => !text(frozenAas[field]))) return cycleFailure(key, identity, cycle, 'UNBOUND', 'AAS_REFERENCE_NOT_FROZEN_IN_CYCLE');
      if (evolutionResult.value?.observationType === 'PLUG' && cycle.aasReference?.contentHash &&
          evolutionResult.value.aasReference?.contentHash !== cycle.aasReference.contentHash) {
        return cycleFailure(key, identity, cycle, 'CONFLICT', 'EVOLUTION_AAS_OR_CYCLE_MISMATCH');
      }
      if (!allowExperimentalSources && String(frozenAas.sourceType).toUpperCase().includes('EXPERIMENTAL')) {
        return cycleFailure(key, identity, cycle, 'UNBOUND', 'EXPERIMENTAL_AAS_NOT_OPERATIONAL');
      }

      let resolved;
      try {
        resolved = await aasSource.resolve({
          referenceId: frozenAas.aasReferenceId, cpsId: key, aasId: frozenAas.aasId,
          assetId: frozenAas.assetId, contentHash: frozenAas.contentHash,
        }, { archive: false });
      } catch (error) {
        const status = conflictCodes.has(error?.code) ? 'CONFLICT' : 'UNAVAILABLE';
        return cycleFailure(key, identity, cycle, status, error?.code || 'AAS_SOURCE_UNAVAILABLE');
      }
      const resolvedIdentity = {
        ...resolved,
        aasReferenceId: resolved?.referenceId,
        aasVersion: resolved?.version || null,
        aasRevision: resolved?.administration?.revision || null,
      };
      const mismatch = [...aasIdentityFields, ...optionalAasIdentityFields]
        .some((field) => text(resolvedIdentity[field]) !== text(frozenAas[field]));
      if (!resolved || mismatch || resolved.cpsId !== key || resolved.contentHash !== frozenAas.contentHash) {
        return cycleFailure(key, identity, cycle, 'CONFLICT', 'RESOLVED_AAS_DIFFERS_FROM_FROZEN_CYCLE_IDENTITY');
      }

      const evolution = evolutionResult.value;
      const lifecyclePhase = cycle.state === 'CLOSED' ? 'unplug' : 'plug';
      const readModel = buildEvolutionCycleReadModel({
        cycleAuthority: { identity, lifecyclePhase, cycleState: cycle.state, governanceStatus: profile.status, sourceType: 'TRANSACTIONAL_CYCLE_AUTHORITY' },
        lifecycle: { identity, lifecyclePhase, cycleState: cycle.state },
        governance: { identity, governanceStatus: profile.status },
        aas: toReadModelAas(resolved),
        evolution,
      });
      if (expectedIdentity && readModel.identityCorrelationStatus !== 'CONFLICT' && readModel.identityCorrelationStatus !== 'CORRELATED') {
        return fail(key, 'CONFLICT', 'CYCLE_SOURCES_NOT_CORRELATED');
      }
      const binding = {
        ...identity,
        aasId: resolved.aasId,
        assetId: resolved.assetId,
        contentHash: resolved.contentHash,
        aasVersion: resolved.version || null,
        aasRevision: resolved.administration?.revision || null,
        sourceType: resolved.sourceType,
      };
      const card = buildAasFunctionalCardPresentation({
        cpsId: key,
        document: { ...resolved, verifiedContentHash: resolved.contentHash },
        binding,
        cycleReadModel: readModel,
      });
      const correlationStatus = readModel.identityCorrelationStatus;
      const evolutionStatus = evolutionSourceUnavailable ? 'UNAVAILABLE' : evolutionResult.conflict ? 'CONFLICT' : evolution?.status || 'EVOLUTION_NOT_PROCESSED';
      const aasProjection = {
        referenceId: resolved.referenceId,
        aasId: resolved.aasId, assetId: resolved.assetId, version: resolved.version || null,
        contentHash: resolved.contentHash, sourceId: resolved.sourceId, sourceType: resolved.sourceType,
        operational: resolved.operational === true, capabilities: clone(resolved.capabilities),
        services: clone(resolved.services), evidenceLevel: resolved.evidenceLevel || 'DECLARED_ONLY',
        revision: resolved.administration?.revision || null,
      };
      return {
        schemaVersion: EVOLUTION_CYCLE_QUERY_VERSION,
        status: card.state === 'BOUND' && correlationStatus === 'CORRELATED' ? 'CORRELATED' : correlationStatus,
        correlationStatus,
        bindingStatus: card.state === 'BOUND' ? 'BOUND' : card.state === 'CONFLICT' ? 'CONFLICT' : 'UNBOUND',
        evolutionStatus,
        identity: clone(identity),
        aas: aasProjection,
        evolution: evolution ? clone(evolution) : { status: evolutionStatus, differences: [], evidenceLevel: 'NOT_AVAILABLE' },
        evidenceLevel: aasProjection.evidenceLevel,
        cycle: { state: cycle.state, lifecyclePhase, governanceStatus: profile.status },
        issues: [evolutionResult.conflict, !evolutionDocument ? 'EVOLUTION_SOURCE_UNAVAILABLE' : null].filter(Boolean).map((code) => ({ code })),
        readModel,
        card,
      };
    },
  });
}
