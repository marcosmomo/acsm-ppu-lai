import fs from 'node:fs';
import path from 'node:path';

import { createEvolutionCycleQuery } from './evolutionCycleQuery.mjs';
import { EvolutionStore } from './evolutionStore.mjs';
import {
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  createOfficialAasDocumentSource,
  OFFICIAL_AAS_CATALOG,
} from './officialAasCatalog.mjs';

const normalizeCpsId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([123])$/, 'cpslai$1');
const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

function unavailable(status, code) {
  return { status, correlationStatus: 'UNAVAILABLE', bindingStatus: 'UNAVAILABLE', evolutionStatus: status, issues: [{ code }] };
}

function readJson(filePath, fileSystem) {
  return JSON.parse(fileSystem.readFileSync(filePath, 'utf8'));
}

function exactProfile(document, identity) {
  const versions = document?.profileVersions?.[identity.cpsId] || [];
  return versions.find((profile) =>
    normalizeCpsId(profile?.cpsId) === identity.cpsId &&
    profile?.profileId === identity.profileId &&
    profile?.plugCycleId === identity.plugCycleId &&
    profile?.plugEventId === identity.plugEventId) || null;
}

function officialReferenceFor(cpsId, catalog, frozenAas = null) {
  if (frozenAas) {
    const matches = Object.values(catalog).filter((reference) => reference.cpsId === cpsId &&
      reference.contentHash === frozenAas.contentHash && reference.aasId === frozenAas.aasId &&
      reference.assetId === frozenAas.assetId && (!frozenAas.referenceId || reference.referenceId === frozenAas.referenceId));
    return matches.length === 1 ? matches[0] : null;
  }
  const active = ACTIVE_OFFICIAL_AAS_REFERENCES[cpsId];
  return active && catalog[active.referenceId] ? catalog[active.referenceId] : null;
}

/**
 * Read-only operational adapter. It never initializes a Store unless both files
 * already exist, and EvolutionStore.inspect() performs no writes.
 */
export function createOperationalEvolutionReadService({
  governanceStorePath,
  evolutionStorePath,
  aasRoot = path.join(process.cwd(), 'cps-defs'),
  fileSystem = fs,
  aasSource = null,
  referenceCatalog = OFFICIAL_AAS_CATALOG,
  allowExperimentalSources = false,
} = {}) {
  return Object.freeze({
    async query(request = {}) {
      const identity = {
        cpsId: normalizeCpsId(request.cpsId),
        plugCycleId: text(request.plugCycleId),
        profileId: text(request.profileId),
        plugEventId: text(request.plugEventId),
        evolutionEventId: text(request.evolutionEventId),
      };
      if (['cpsId', 'plugCycleId', 'profileId', 'plugEventId'].some((field) => !identity[field])) {
        return unavailable('UNAVAILABLE', 'EXACT_CYCLE_IDENTITY_REQUIRED');
      }
      if (!governanceStorePath || !evolutionStorePath) return unavailable('DISABLED', 'EVOLUTION_STORE_NOT_CONFIGURED');
      const governancePath = path.resolve(governanceStorePath);
      const evolutionPath = path.resolve(evolutionStorePath);
      if (!fileSystem.existsSync(governancePath)) return unavailable('UNAVAILABLE', 'GOVERNANCE_IDENTITY_SOURCE_UNAVAILABLE');
      if (!fileSystem.existsSync(evolutionPath)) return unavailable('DISABLED', 'EVOLUTION_STORE_NOT_AVAILABLE');

      let governance;
      try { governance = readJson(governancePath, fileSystem); }
      catch { return unavailable('UNAVAILABLE', 'GOVERNANCE_IDENTITY_SOURCE_INVALID'); }
      const profile = exactProfile(governance, identity);
      if (!profile) return unavailable('CONFLICT', 'CYCLE_GOVERNANCE_PROFILE_MISMATCH');

      const evolutionStore = new EvolutionStore({ filePath: evolutionPath, fileSystem });
      let evolutionDocument;
      try { evolutionDocument = await evolutionStore.inspect(); }
      catch { return unavailable('UNAVAILABLE', 'EVOLUTION_SOURCE_UNAVAILABLE'); }
      const sameCycle = (record) => normalizeCpsId(record?.cpsId) === identity.cpsId &&
        record?.plugCycleId === identity.plugCycleId && record?.plugEventId === identity.plugEventId;
      const records = [
        ...Object.values(evolutionDocument.identityIndex || {}),
        ...Object.values(evolutionDocument.snapshots || {}),
        ...Object.values(evolutionDocument.comparisons || {}),
        ...Object.values(evolutionDocument.processing || {}),
        ...Object.values(evolutionDocument.observerFailures || {}),
      ];
      const related = records.filter((record) => normalizeCpsId(record?.cpsId) === identity.cpsId &&
        (record?.plugEventId === identity.plugEventId || record?.plugCycleId === identity.plugCycleId));
      if (related.some((record) => !text(record.profileId) || !text(record.plugCycleId))) {
        return unavailable('CONFLICT', 'EVOLUTION_RECORD_IDENTITY_INCOMPLETE');
      }
      if (related.some((record) => record.plugEventId !== identity.plugEventId || record.plugCycleId !== identity.plugCycleId ||
          record.profileId !== identity.profileId)) {
        const profileConflict = related.some((record) => record.profileId !== identity.profileId);
        return unavailable('CONFLICT', profileConflict ? 'EVOLUTION_PROFILE_IDENTITY_CONFLICT' : 'EVOLUTION_CYCLE_IDENTITY_CONFLICT');
      }
      const snapshots = Object.values(evolutionDocument.snapshots || {}).filter((snapshot) =>
        sameCycle(snapshot) && snapshot.profileId === identity.profileId);
      const failed = [
        ...Object.values(evolutionDocument.processing || {}).filter((item) => sameCycle(item) && item.profileId === identity.profileId && item.state === 'FAILED'),
        ...Object.values(evolutionDocument.observerFailures || {}).filter((item) => sameCycle(item) && item.profileId === identity.profileId && item.state === 'FAILED'),
      ];
      if (!snapshots.length && !failed.length) {
        return unavailable('NOT_AVAILABLE', 'EVOLUTION_RECORD_NOT_FOUND');
      }

      // Verify each persisted observation independently against the catalog. The
      // Plug observation freezes the cycle's original AAS; Return observations
      // are resolved by the read query only when explicitly selected.
      const verifiedSnapshots = snapshots.map((snapshot) => {
        const reference = officialReferenceFor(identity.cpsId, referenceCatalog, {
          referenceId: snapshot.aasReference?.referenceId || null,
          contentHash: snapshot.aasReference?.contentHash,
          aasId: snapshot.aasReference?.aasId,
          assetId: snapshot.aasReference?.assetId,
        });
        if (!reference || snapshot.aasReference?.contentHash !== reference.contentHash ||
            snapshot.aasReference?.aasId !== reference.aasId || snapshot.aasReference?.assetId !== reference.assetId) return null;
        return { snapshot, reference };
      });
      if (verifiedSnapshots.some((item) => !item)) {
        return unavailable('CONFLICT', 'EVOLUTION_AAS_IDENTITY_NOT_VERIFIED');
      }
      const plugObservation = verifiedSnapshots.find(({ snapshot }) => snapshot.observationType !== 'RETURN') || verifiedSnapshots[0];
      const reference = plugObservation?.reference || officialReferenceFor(identity.cpsId, referenceCatalog);
      if (!reference) return unavailable('CONFLICT', 'EVOLUTION_AAS_IDENTITY_NOT_VERIFIED');
      const snapshot = verifiedSnapshots.find(({ snapshot: item }) => item.evolutionEventId === identity.evolutionEventId)?.snapshot ||
        plugObservation?.snapshot || null;
      const cycle = {
        cpsId: identity.cpsId,
        plugEventId: identity.plugEventId,
        plugCycleId: identity.plugCycleId,
        governanceProfileId: identity.profileId,
        state: profile.plugCycleStatus === 'CLOSED' ? 'CLOSED' : 'ACTIVE',
        checkpoints: { lifecycleTransitioned: true },
        activationEvidence: { source: 'EXACT_PERSISTED_GOVERNANCE_PROFILE' },
        aasReference: { ...reference },
        identity: { functionalHash: snapshot?.functionalHash || null },
      };
      const source = aasSource || createOfficialAasDocumentSource({ rootDir: path.resolve(aasRoot), fileSystem });
      const query = createEvolutionCycleQuery({
        cycleProvider: { readCycle: async ({ cpsId, plugCycleId }) =>
          cpsId === identity.cpsId && plugCycleId === identity.plugCycleId ? { cycle, profile } : null },
        aasSource: source,
        evolutionProvider: evolutionStore,
        allowExperimentalSources,
      });
      return query.query({ cpsId: identity.cpsId, plugCycleId: identity.plugCycleId, expectedIdentity: identity, evolutionEventId: identity.evolutionEventId });
    },
  });
}
