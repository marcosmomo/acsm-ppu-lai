import fs from 'node:fs';
import path from 'node:path';

import { AasArchive } from './aasArchive.mjs';
import { coordinateAcceptedPlugEvolution } from './evolutionCoordinator.mjs';
import { createEvolutionCycleQuery } from './evolutionCycleQuery.mjs';
import { EvolutionStore } from './evolutionStore.mjs';
import { createConfinedAasFileReader, createVerifiableAasDocumentSource } from './verifiableAasDocumentSource.mjs';
import { createExperimentalReturnEvolutionAdapter } from './experimentalReturnEvolution.mjs';
import { createEvolutionReconfirmationStore } from './evolutionReconfirmationStore.mjs';

export const LOCAL_EVOLUTION_DEMO_ENABLED_ENV = 'ACSM_EVOLUTION_LOCAL_DEMO_ENABLED';
const VERSIONS = ['v1', 'v2', 'v3'];
const cpsIds = new Set(['cpslai1', 'cpslai2', 'cpslai3']);
const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
const normalizedCpsId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([123])$/, 'cpslai$1');

function demoError(code, message, status = 400) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

function exactDemoIdentity(cpsId) {
  return {
    cpsId,
    plugEventId: `evolution-demo:${cpsId}:plug-v1`,
    plugCycleId: `evolution-demo:${cpsId}:cycle-1`,
    profileId: `evolution-demo:${cpsId}:profile-1`,
  };
}

function isInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function assessLocalEvolutionDemoAccess({ enabled, nodeEnv, observerEnabled, requestUrl, origin = null, write = false } = {}) {
  if (nodeEnv === 'production') return { allowed: false, status: 403, code: 'LOCAL_EVOLUTION_DEMO_FORBIDDEN_IN_PRODUCTION' };
  if (enabled !== 'true') return { allowed: false, status: 404, code: 'LOCAL_EVOLUTION_DEMO_DISABLED' };
  if (observerEnabled === 'true') return { allowed: false, status: 503, code: 'OPERATIONAL_EVOLUTION_OBSERVER_MUST_REMAIN_DISABLED' };
  let request;
  try { request = new URL(requestUrl); }
  catch { return { allowed: false, status: 403, code: 'LOCAL_EVOLUTION_DEMO_REQUEST_INVALID' }; }
  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (!localHosts.has(request.hostname.toLowerCase())) return { allowed: false, status: 403, code: 'LOCAL_EVOLUTION_DEMO_LOOPBACK_ONLY' };
  if (write) {
    let requestOrigin;
    try { requestOrigin = new URL(origin); }
    catch { return { allowed: false, status: 403, code: 'LOCAL_EVOLUTION_DEMO_SAME_ORIGIN_REQUIRED' }; }
    if (requestOrigin.origin !== request.origin || !localHosts.has(requestOrigin.hostname.toLowerCase())) {
      return { allowed: false, status: 403, code: 'LOCAL_EVOLUTION_DEMO_SAME_ORIGIN_REQUIRED' };
    }
  }
  return { allowed: true, status: 200, code: null };
}

/** Isolated file-backed demo. No operational PPU, governance or Evolution paths are opened. */
export function createLocalEvolutionDemo({
  rootDir = path.join(process.cwd(), 'data', 'evolution-local-demo'),
  projectRoot = process.cwd(),
  governanceStorePath = process.env.GOVERNANCE_STORE_PATH || path.join(process.cwd(), 'data', 'governance-store.json'),
  operationalEvolutionStorePath = process.env.ACSM_EVOLUTION_STORE_PATH || null,
  enabled = process.env.ACSM_EVOLUTION_LOCAL_DEMO_ENABLED,
  nodeEnv = process.env.NODE_ENV,
  observerEnabled = process.env.ACSM_EVOLUTION_OBSERVER_ENABLED,
  fileSystem = fs,
} = {}) {
  if (nodeEnv === 'production') throw demoError('LOCAL_EVOLUTION_DEMO_FORBIDDEN_IN_PRODUCTION', 'Local Evolution demonstration is forbidden in production.', 403);
  if (enabled !== 'true') throw demoError('LOCAL_EVOLUTION_DEMO_DISABLED', 'Local Evolution demonstration requires explicit opt-in.', 404);
  if (observerEnabled === 'true') throw demoError('OPERATIONAL_EVOLUTION_OBSERVER_MUST_REMAIN_DISABLED', 'The operational observer must remain disabled.', 503);
  if (!path.isAbsolute(rootDir)) throw demoError('LOCAL_EVOLUTION_DEMO_ROOT_MUST_BE_ABSOLUTE', 'An absolute isolated demo root is required.', 500);
  const root = path.resolve(rootDir);
  const protectedPaths = [governanceStorePath, operationalEvolutionStorePath,
    process.env.ACSM_EVOLUTION_AAS_ARCHIVE_DIR,
    process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_STORE_PATH]
    .filter(Boolean).map((value) => path.resolve(value));
  if (protectedPaths.some((protectedPath) => isInside(root, protectedPath) || isInside(protectedPath, root))) {
    throw demoError('LOCAL_EVOLUTION_DEMO_STORE_PATH_CONFLICT', 'Demo storage must not overlap governance or operational Evolution storage.', 500);
  }

  const experimentRoot = path.join(projectRoot, 'cps-defs', 'experiments', 'evolution-functional-v1-v3');
  const manifest = JSON.parse(fileSystem.readFileSync(path.join(experimentRoot, 'manifest.json'), 'utf8'));
  if (manifest.operational !== false || manifest.physicalImplementationEvidence !== false ||
      manifest.scenarioType !== 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY' || manifest.matrix?.length !== 3) {
    throw demoError('LOCAL_EVOLUTION_DEMO_MANIFEST_INVALID', 'Only the isolated non-physical V1/V2/V3 manifest is accepted.', 500);
  }
  const catalog = {};
  const lookup = new Map();
  for (const cps of manifest.matrix) {
    if (!cpsIds.has(cps.cpsId)) throw demoError('LOCAL_EVOLUTION_DEMO_CPS_INVALID', 'Manifest contains an unsupported CPS.', 500);
    for (const version of VERSIONS) {
      const metadata = cps.versions?.[version];
      if (!metadata) throw demoError('LOCAL_EVOLUTION_DEMO_VERSION_MISSING', 'Manifest must declare V1, V2 and V3 for each CPS.', 500);
      const referenceId = `local-demo:${cps.cpsId}:${version}`;
      const reference = {
        referenceId, cpsId: cps.cpsId, aasId: metadata.aasId, assetId: metadata.assetId,
        contentHash: metadata.documentHash, version: metadata.version, revision: metadata.revision,
        locator: metadata.filename, sourceId: 'acsm-local-evolution-demo',
        sourceType: 'EXPERIMENTAL_STATIC_DOCUMENT', operational: false,
      };
      catalog[referenceId] = reference;
      lookup.set(`${cps.cpsId}|${version}`, reference);
    }
  }
  const archive = new AasArchive({ rootDir: path.join(root, 'aas-archive'), fileSystem });
  const confinedReader = createConfinedAasFileReader({ rootDir: experimentRoot, fileSystem });
  const baseSource = createVerifiableAasDocumentSource({
    catalog,
    source: confinedReader,
    archive,
    sourceId: 'acsm-local-evolution-demo',
  });
  const resolveExperimentalAas = async ({ cpsId, aasVersion }, { archive: shouldArchive = true } = {}) => {
    const reference = lookup.get(`${cpsId}|${aasVersion}`);
    if (!reference) throw demoError('LOCAL_EVOLUTION_DEMO_AAS_NOT_ALLOWED', 'Requested AAS version is not in the local experiment manifest.');
    const projection = await baseSource.resolve(reference, { archive: shouldArchive });
    const bytes = confinedReader.read({ locator: reference.locator });
    return {
      ...projection,
      document: JSON.parse(bytes.toString('utf8')),
      identity: { cpsId, aasReferenceId: reference.referenceId, aasId: reference.aasId, assetId: reference.assetId,
        version: projection.administration.version, revision: projection.administration.revision },
      integrity: { contentHash: projection.contentHash },
      resolvedReference: { referenceId: reference.referenceId, contentHash: projection.contentHash },
      provenance: { sourceId: projection.sourceId, sourceType: projection.sourceType, operational: false,
        locator: reference.locator, classification: 'LOCAL_EXPERIMENTAL_ONLY' },
      resolverVersion: projection.sourceVersion,
      evidenceScope: 'EXPERIMENTAL_DECLARATION_ONLY',
    };
  };

  const store = new EvolutionStore({ filePath: path.join(root, 'evolution-store.json'), fileSystem });
  const snapshotFor = async (cpsId) => {
    const identity = exactDemoIdentity(cpsId);
    const document = await store.inspect();
    return Object.values(document.snapshots || {}).filter((snapshot) => snapshot.cpsId === cpsId &&
      snapshot.plugEventId === identity.plugEventId && snapshot.plugCycleId === identity.plugCycleId &&
      snapshot.profileId === identity.profileId);
  };
  const queryFor = async (cpsId, evolutionEventId = null) => {
    const identity = exactDemoIdentity(cpsId);
    const snapshots = await snapshotFor(cpsId);
    const baseline = snapshots.find((snapshot) => snapshot.observationType !== 'RETURN');
    const v1 = lookup.get(`${cpsId}|v1`);
    const reference = baseline?.aasReference || v1;
    const source = {
      async resolve(request) {
        const match = Object.values(catalog).find((item) => item.referenceId === request.referenceId);
        if (!match || match.cpsId !== cpsId) throw demoError('LOCAL_EVOLUTION_DEMO_AAS_NOT_ALLOWED', 'AAS reference is not scoped to this demo CPS.', 409);
        const resolved = await resolveExperimentalAas({ cpsId, aasVersion: match.referenceId.slice(-2) }, { archive: false });
        if (request.contentHash && request.contentHash !== resolved.integrity.contentHash) throw demoError('LOCAL_EVOLUTION_DEMO_HASH_CONFLICT', 'Frozen AAS hash mismatch.', 409);
        return resolved;
      },
    };
    const cycle = {
      ...identity, governanceProfileId: identity.profileId, state: 'ACTIVE',
      checkpoints: { lifecycleTransitioned: true },
      activationEvidence: { source: 'LOCAL_SYNTHETIC_DEMO_ONLY', physicalOperation: false },
      aasReference: {
        referenceId: reference.referenceId, aasId: reference.aasId, assetId: reference.assetId,
        contentHash: reference.contentHash, sourceId: reference.sourceId, sourceType: reference.sourceType,
        version: reference.version, revision: reference.revision,
      },
      identity: { functionalHash: baseline?.functionalHash || null },
    };
    const query = createEvolutionCycleQuery({
      cycleProvider: { readCycle: async (request) => request.cpsId === cpsId && request.plugCycleId === identity.plugCycleId
        ? { cycle, profile: { ...identity, status: 'DEMO_SYNTHETIC' } } : null },
      aasSource: source,
      evolutionProvider: store,
      allowExperimentalSources: true,
    });
    return query.query({ ...identity, expectedIdentity: identity, ...(evolutionEventId ? { evolutionEventId } : {}) });
  };
  const reconfirmationStore = () => createEvolutionReconfirmationStore({
    filePath: path.join(root, 'evolution-reconfirmations.json'),
    demoMode: true,
    fileSystem,
    resolveVerifiedObservation: ({ cpsId, evolutionEventId }) => queryFor(cpsId, evolutionEventId),
  });

  return Object.freeze({
    async history(cpsIdInput) {
      const cpsId = normalizedCpsId(cpsIdInput);
      if (!cpsIds.has(cpsId)) throw demoError('LOCAL_EVOLUTION_DEMO_CPS_INVALID', 'Select CPS-LAI-01, CPS-LAI-02 or CPS-LAI-03.');
      const projection = await queryFor(cpsId);
      const snapshots = await snapshotFor(cpsId);
      const returnObservations = snapshots.filter((snapshot) => snapshot.observationType === 'RETURN');
      const versions = returnObservations.map((snapshot) => snapshot.aasReference?.revision);
      const observations = projection.evolution?.observations || [];
      const reconfirmationEnabled = process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED === 'true';
      const reconfirmations = {};
      if (reconfirmationEnabled) {
        const journal = reconfirmationStore();
        const identity = exactDemoIdentity(cpsId);
        for (const observation of observations) {
          const hash = observation.aasReference?.contentHash;
          if (!hash) continue;
          const history = await journal.history({
            ...exactDemoIdentity(cpsId), originatingPlugEventId: identity.plugEventId,
            evolutionEventId: observation.evolutionEventId, aasDocumentHash: hash,
          });
          reconfirmations[observation.evolutionEventId] = history.records;
        }
      }
      return {
        status: 'DEMO_ENABLED',
        demoOnly: true,
        physicalImplementationEvidence: false,
        identity: exactDemoIdentity(cpsId),
        phase: !snapshots.some((snapshot) => snapshot.observationType !== 'RETURN') ? 'V1_REQUIRED'
          : versions.includes('3') ? 'COMPLETE'
            : versions.includes('2') ? 'V3_REQUIRED' : 'V2_REQUIRED',
        projection,
        observations,
        reconfirmationEnabled,
        reconfirmations,
      };
    },

    async act({ cpsId: cpsIdInput, action } = {}) {
      const cpsId = normalizedCpsId(cpsIdInput);
      if (!cpsIds.has(cpsId)) throw demoError('LOCAL_EVOLUTION_DEMO_CPS_INVALID', 'Select CPS-LAI-01, CPS-LAI-02 or CPS-LAI-03.');
      if (!['initialize-v1', 'return-v2', 'return-v3'].includes(action)) throw demoError('LOCAL_EVOLUTION_DEMO_ACTION_INVALID', 'Unknown demo action.');
      const identity = exactDemoIdentity(cpsId);
      const current = await this.history(cpsId);
      const hasV1 = current.observations.some((observation) => observation.observationType !== 'RETURN');
      const hasV2 = current.observations.some((observation) => observation.observationType === 'RETURN' && observation.aasReference?.revision === '2');
      const hasV3 = current.observations.some((observation) => observation.observationType === 'RETURN' && observation.aasReference?.revision === '3');
      if (action === 'return-v2' && !hasV1) throw demoError('LOCAL_EVOLUTION_DEMO_SEQUENCE_CONFLICT', 'Initialize V1 before Return with V2.', 409);
      if (action === 'return-v3' && !hasV2) throw demoError('LOCAL_EVOLUTION_DEMO_SEQUENCE_CONFLICT', 'Return with V2 before Return with V3.', 409);
      if (action === 'return-v3' && hasV3 && !hasV2) throw demoError('LOCAL_EVOLUTION_DEMO_SEQUENCE_CONFLICT', 'V3 exists without the required V2 observation.', 409);

      if (action === 'initialize-v1') {
        const resolvedAas = await resolveExperimentalAas({ cpsId, aasVersion: 'v1' });
        const result = await coordinateAcceptedPlugEvolution({
          ...identity, plugAccepted: true, resolvedAas, store,
          provenance: { sourceClassification: 'EXPERIMENTAL_ONLY', scenarioType: manifest.scenarioType,
            physicalImplementationEvidence: false, aasVersion: 'v1', aasDocumentHash: resolvedAas.integrity.contentHash },
        });
        return { action, result, history: await this.history(cpsId) };
      }

      const version = action === 'return-v2' ? 'v2' : 'v3';
      const returnEvent = {
        eventId: `evolution-demo:${cpsId}:return:${version}:completed`,
        operation: 'RETURN', result: 'COMPLETED',
        transitionId: `evolution-demo:${cpsId}:return:${version}:transition`,
        cpsId, plugCycleId: identity.plugCycleId, profileId: identity.profileId,
        sourceClassification: 'LOCAL_SYNTHETIC_DEMO_ONLY',
      };
      const adapter = createExperimentalReturnEvolutionAdapter({
        manifest, store, localDemoEnabled: true, nodeEnv, observerEnabled,
        resolveExperimentalAas,
        readCompletedReturnEvent: async (request) => request.eventId === returnEvent.eventId &&
          request.cpsId === cpsId && request.plugCycleId === identity.plugCycleId && request.profileId === identity.profileId
          ? returnEvent : null,
        verifyReturnEvent: async (event) => event.sourceClassification === 'LOCAL_SYNTHETIC_DEMO_ONLY' &&
          event.eventId === returnEvent.eventId && event.transitionId === returnEvent.transitionId,
      });
      const result = await adapter.observe({ ...identity, originatingPlugEventId: identity.plugEventId,
        returnEventId: returnEvent.eventId, aasVersion: version });
      return { action, result, history: await this.history(cpsId) };
    },

    async reconfirm({ cpsId: cpsIdInput, evolutionEventId, decision, note = null } = {}) {
      if (process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED !== 'true') {
        throw demoError('LOCAL_EVOLUTION_RECONFIRMATION_DISABLED', 'Demonstration reconfirmation requires its separate explicit opt-in.', 404);
      }
      const cpsId = normalizedCpsId(cpsIdInput);
      if (!cpsIds.has(cpsId) || !text(evolutionEventId)) throw demoError('LOCAL_EVOLUTION_RECONFIRMATION_IDENTITY_REQUIRED', 'An exact persisted observation is required.');
      const identity = exactDemoIdentity(cpsId);
      const projection = await queryFor(cpsId, evolutionEventId);
      const selected = projection.evolution;
      if (projection.correlationStatus !== 'CORRELATED' || projection.bindingStatus !== 'BOUND' ||
          selected?.evolutionEventId !== evolutionEventId || !selected?.aasReference?.contentHash) {
        throw demoError('LOCAL_EVOLUTION_RECONFIRMATION_OBSERVATION_NOT_VERIFIED', 'Only an exact persisted demo observation can be reconfirmed.', 409);
      }
      const journal = reconfirmationStore();
      const recorded = await journal.record({
        ...identity,
        originatingPlugEventId: identity.plugEventId,
        evolutionEventId,
        aasDocumentHash: selected.aasReference.contentHash,
        idempotencyKey: `local-evolution-demo:${identity.profileId}:${evolutionEventId}:${selected.aasReference.contentHash}:${String(decision).toUpperCase()}`,
        decision,
        note,
        provenance: { source: 'LOCAL_EVOLUTION_V1_V2_V3_DEMO', reference: `evolutionEventId:${evolutionEventId}` },
      });
      return { ...recorded, history: await this.history(cpsId) };
    },
  });
}
