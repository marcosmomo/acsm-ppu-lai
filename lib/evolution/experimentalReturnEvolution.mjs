import { createHash } from 'node:crypto';

import { coordinateCompletedReturnEvolution } from './evolutionCoordinator.mjs';

const text = (value) => typeof value === 'string' ? value.trim() : '';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Local-only adapter for isolated Return experiments. It deliberately accepts
 * an injected event reader/verifier and an experimental AAS resolver; it is not
 * connected to PPU handlers, the operational outbox, or the official catalog.
 */
export function createExperimentalReturnEvolutionAdapter({
  manifest,
  resolveExperimentalAas,
  readCompletedReturnEvent,
  verifyReturnEvent,
  store,
  localDemoEnabled = false,
  nodeEnv = process.env.NODE_ENV,
  observerEnabled = process.env.ACSM_EVOLUTION_OBSERVER_ENABLED,
} = {}) {
  if (typeof resolveExperimentalAas !== 'function' || typeof readCompletedReturnEvent !== 'function' ||
      typeof verifyReturnEvent !== 'function' || !store) {
    throw fail('EXPERIMENTAL_RETURN_DEPENDENCIES_REQUIRED', 'Experimental Return requires injected resolver, event reader/verifier and Store.');
  }

  return Object.freeze({
    async observe({ cpsId, plugCycleId, profileId, originatingPlugEventId, returnEventId, aasVersion } = {}) {
      if (!localDemoEnabled || nodeEnv === 'production') {
        throw fail('EXPERIMENTAL_RETURN_DISABLED', 'Experimental Return observation is disabled outside an explicitly enabled local demo.');
      }
      if (observerEnabled === 'true') {
        throw fail('EXPERIMENTAL_RETURN_OBSERVER_MUST_REMAIN_DISABLED', 'The operational Evolution observer must remain disabled.');
      }
      if (!manifest || manifest.operational !== false || manifest.physicalImplementationEvidence !== false ||
          manifest.scenarioType !== 'EXPERIMENTAL_FUNCTIONAL_DECLARATIONS_ONLY') {
        throw fail('EXPERIMENTAL_RETURN_MANIFEST_INVALID', 'Only the non-operational, non-physical experimental manifest is accepted.');
      }

      const identity = {
        cpsId: text(cpsId).toLowerCase(),
        plugCycleId: text(plugCycleId),
        profileId: text(profileId),
        originatingPlugEventId: text(originatingPlugEventId),
        returnEventId: text(returnEventId),
        aasVersion: text(aasVersion).toLowerCase(),
      };
      const cps = manifest.matrix?.find((entry) => entry.cpsId === identity.cpsId);
      const version = cps?.versions?.[identity.aasVersion];
      if (!cps || !['v2', 'v3'].includes(identity.aasVersion) || !version ||
          [identity.plugCycleId, identity.profileId, identity.originatingPlugEventId, identity.returnEventId].some((value) => !value)) {
        throw fail('EXPERIMENTAL_RETURN_SELECTION_INVALID', 'A permitted CPS, V2/V3 selection and complete cycle identity are required.');
      }

      const returnEvent = await readCompletedReturnEvent({
        cpsId: identity.cpsId,
        plugCycleId: identity.plugCycleId,
        profileId: identity.profileId,
        eventId: identity.returnEventId,
      });
      const exactReturn = returnEvent && returnEvent.eventId === identity.returnEventId &&
        returnEvent.operation === 'RETURN' && returnEvent.result === 'COMPLETED' &&
        returnEvent.cpsId === identity.cpsId && returnEvent.plugCycleId === identity.plugCycleId &&
        returnEvent.profileId === identity.profileId;
      if (!exactReturn || await verifyReturnEvent(returnEvent) !== true) {
        throw fail('EXPERIMENTAL_RETURN_TRIGGER_NOT_VERIFIED', 'A verified, exact RETURN/COMPLETED event is required.');
      }

      const resolvedAas = await resolveExperimentalAas({ cpsId: identity.cpsId, aasVersion: identity.aasVersion });
      const resolvedHash = text(resolvedAas?.integrity?.contentHash || resolvedAas?.resolvedReference?.contentHash).toLowerCase();
      if (resolvedAas?.provenance?.operational !== false ||
          resolvedAas?.provenance?.sourceType !== 'EXPERIMENTAL_STATIC_DOCUMENT' ||
          resolvedAas?.identity?.cpsId !== identity.cpsId ||
          resolvedAas?.identity?.aasId !== version.aasId || resolvedAas?.identity?.assetId !== version.assetId ||
          resolvedHash !== String(version.documentHash).toLowerCase()) {
        throw fail('EXPERIMENTAL_RETURN_AAS_NOT_VERIFIED', 'Experimental AAS identity, source classification or manifest hash did not verify.');
      }

      const evolutionEventId = `evolution:return:${sha256(`${identity.cpsId}|${identity.plugCycleId}|${identity.profileId}|${identity.returnEventId}`).slice(0, 32)}`;
      return coordinateCompletedReturnEvolution({
        cpsId: identity.cpsId,
        plugCycleId: identity.plugCycleId,
        profileId: identity.profileId,
        originatingPlugEventId: identity.originatingPlugEventId,
        evolutionEventId,
        returnEvent,
        verifyReturnEvent,
        resolvedAas,
        store,
        provenance: {
          sourceClassification: 'EXPERIMENTAL_ONLY',
          scenarioType: manifest.scenarioType,
          physicalImplementationEvidence: false,
          aasVersion: identity.aasVersion,
          aasDocumentHash: resolvedHash,
        },
      });
    },
  });
}
