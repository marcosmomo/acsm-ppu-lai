const normalizeCpsId = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');
const PLUG_LOCKS = Symbol.for('acsm.explicit-plug.request-locks');
globalThis[PLUG_LOCKS] ||= new Map();

function withCpsPlugLock(cpsId, task) {
  const locks = globalThis[PLUG_LOCKS];
  const key = normalizeCpsId(cpsId);
  const previous = locks.get(key) || Promise.resolve();
  const current = previous.then(task, task);
  const marker = current.then(() => undefined, () => undefined);
  locks.set(key, marker);
  marker.then(() => { if (locks.get(key) === marker) locks.delete(key); });
  return current;
}

function findAsset(state, cpsId) {
  const key = normalizeCpsId(cpsId);
  return (state?.assets || []).find((item) =>
    [item?.cps?.cpsId, item?.cps?.id, item?.interfaces?.baseTopic]
      .some((value) => normalizeCpsId(value) === key));
}

/** Injectable request handler for isolated route tests; production dependencies are supplied by the Next route. */
export function createPlugPostHandler(dependencies = {}) {
  const {
    jsonResponse,
    getPlugState,
    transitionPlugAssetLifecycle,
    updatePlugSnapshot,
    executeAcsmUnplug,
    closeGovernancePlugCycle,
    createGovernanceProfileForPlug,
    getActiveGovernanceProfile,
    enqueuePpuOutboxEvent,
    buildPlugRequestedPpuEvent,
    sanitizeOutboxError,
    identifyCpsSemantics = async (asset) => asset?.semanticIdentification || null,
    isEvolutionRequested = () => false,
    logger = console,
  } = dependencies;
  const required = [jsonResponse, getPlugState, transitionPlugAssetLifecycle, updatePlugSnapshot,
    executeAcsmUnplug, closeGovernancePlugCycle, createGovernanceProfileForPlug,
    getActiveGovernanceProfile, enqueuePpuOutboxEvent, buildPlugRequestedPpuEvent,
    sanitizeOutboxError];
  if (required.some((dependency) => typeof dependency !== 'function')) {
    throw new TypeError('Plug POST handler dependencies are incomplete.');
  }

  return async function handlePlugPost(request) {
    try {
      const snapshot = await request.json();
      if (snapshot?.lifecycleTransition?.phase) {
        const { cpsId, phase, timestamp, plugEventId } = snapshot.lifecycleTransition;
        const normalizedPhase = String(phase).toLowerCase();
        if (normalizedPhase === 'plug') {
          if (!cpsId || !plugEventId) {
            return jsonResponse({ error: 'cpsId and plugEventId are required for Plug.' }, { status: 400 });
          }

          const processPlug = async () => {
          const effectiveState = getPlugState();
          const effectiveAsset = findAsset(effectiveState, cpsId);
          const activeProfile = getActiveGovernanceProfile(cpsId);
          if (activeProfile?.plugCycleStatus === 'ACTIVE' && activeProfile.plugEventId !== plugEventId) {
            return jsonResponse({
              ok: false,
              cpsId,
              reason: 'ACTIVE_PLUG_CYCLE_CONFLICT',
              activePlugEventId: activeProfile.plugEventId || null,
              activePlugCycleId: activeProfile.plugCycleId || null,
              activeProfileId: activeProfile.profileId || null,
            }, { status: 409 });
          }
          const effectivePhase = String(
            effectiveAsset?.cps?.lifecyclePhase || effectiveAsset?.cps?.lifecycle?.currentPhase || ''
          ).toLowerCase();
          if (effectivePhase === 'plug' && activeProfile?.plugEventId === plugEventId) {
            return jsonResponse({
              ok: true,
              cpsId,
              lifecyclePhase: 'plug',
              authorizationStatus: 'REBUILD_PENDING',
              plugEventId,
              plugCycleId: activeProfile.plugCycleId,
              profileId: activeProfile.profileId,
              activeProfile,
              governanceStatus: activeProfile.status,
              profileCreated: false,
              idempotent: true,
              committed: true,
              ppuEvent: null,
              ppuOutbox: null,
              state: effectiveState,
            }, { headers: { 'Cache-Control': 'no-store' } });
          }

          let current = getPlugState();
          let asset = findAsset(current, cpsId);
          if (!asset && snapshot.asset?.aas?.id) {
            current = updatePlugSnapshot({ assets: [...current.assets, snapshot.asset] });
            asset = findAsset(current, cpsId);
          }
          if (!asset?.aas?.id) {
            return jsonResponse({ ok: false, cpsId, reason: 'CPS_NOT_REGISTERED_OR_AAS_MISSING' }, { status: 404 });
          }
          const semanticIdentification = await identifyCpsSemantics(asset);
          const integrationVerification = {
            checkedAt: new Date().toISOString(),
            registered: true,
            aasAvailable: true,
            semanticIdentificationPerformed: Boolean(semanticIdentification),
            semanticStatus: semanticIdentification?.status || 'NOT_AVAILABLE',
            requirementsSatisfied: true,
          };
          const verifiedAsset = {
            ...asset,
            semanticIdentification,
            integrationVerification,
          };
          current = updatePlugSnapshot({
            ...current,
            assets: (current.assets || []).map((candidate) =>
              normalizeCpsId(candidate?.cps?.cpsId || candidate?.cps?.id || candidate?.interfaces?.baseTopic) === normalizeCpsId(cpsId)
                ? verifiedAsset
                : candidate
            ),
          });
          asset = findAsset(current, cpsId) || verifiedAsset;
          const previousState = asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || null;
          let governance;
          try {
            governance = await createGovernanceProfileForPlug(cpsId, asset.cps || { id: cpsId }, { plugEventId });
          } catch (error) {
            return jsonResponse({
              ok: false,
              cpsId,
              reason: error?.details?.code || error?.code || 'GOVERNANCE_PROFILE_CREATION_FAILED',
              ...(error?.details || {}),
            }, { status: Number(error?.status) || 500 });
          }
          const profile = governance?.activeProfile;
          if (!profile || profile.status !== 'PENDING_APPROVAL' || profile.plugEventId !== plugEventId) {
            return jsonResponse({ ok: false, cpsId, reason: 'ACTIVE_PENDING_PROFILE_NOT_CREATED' }, { status: 409 });
          }
          const transition = transitionPlugAssetLifecycle(cpsId, 'plug', timestamp);
          if (!transition.ok) {
            return jsonResponse({ ok: false, cpsId, reason: transition.reason }, { status: 404 });
          }
          let ppuEvent = null;
          let ppuOutbox = null;
          try {
            ppuEvent = buildPlugRequestedPpuEvent({
              cpsId,
              plugEventId,
              plugCycleId: profile.plugCycleId,
              occurredAt: profile.plugStartedAt,
              previousState,
              profile,
              aasId: asset.aas.id,
            });
            ppuOutbox = enqueuePpuOutboxEvent(ppuEvent);
          } catch (error) {
            const failure = sanitizeOutboxError(error);
            logger.error?.('[PPU_OUTBOX_PREPARATION_FAILED]', failure);
            ppuOutbox = { stored: false, error: failure };
          }
          let observerRequested = false;
          try { observerRequested = isEvolutionRequested() === true; } catch { /* remains disabled */ }
          const evolution = observerRequested ? {
            status: 'SKIPPED', reason: 'GOVERNANCE_G1_EVOLUTION_DISABLED', comparisonCompleted: false,
          } : undefined;

          return jsonResponse({
            ok: true,
            committed: true,
            cpsId,
            lifecyclePhase: 'plug',
            authorizationStatus: 'REBUILD_PENDING',
            plugEventId,
            plugCycleId: profile.plugCycleId,
            profileId: profile.profileId,
            activeProfile: profile,
            governanceStatus: profile.status,
            profileCreated: governance.created === true,
            idempotent: governance.idempotent === true,
            ppuEvent,
            ppuOutbox,
            semanticIdentification,
            integrationVerification,
            ...(evolution ? { evolution } : {}),
            state: transition.state,
          }, { headers: { 'Cache-Control': 'no-store' } });
          };
          return await withCpsPlugLock(cpsId, processPlug);
        }

        if (!['unplug', 'unplugged'].includes(normalizedPhase)) {
          return jsonResponse({ error: 'Unsupported lifecycle transition.' }, { status: 400 });
        }
        const unplugIdentity = snapshot.lifecycleTransition || {};
        const { profileId, plugCycleId, unplugEventId } = unplugIdentity;
        const expectedPlugEventId = unplugIdentity.plugEventId;
        if (!profileId || !plugCycleId || !expectedPlugEventId || !unplugEventId) {
          return jsonResponse({ ok: false, reason: 'GOVERNANCE_UNPLUG_IDENTITY_REQUIRED',
            required: ['cpsId', 'profileId', 'plugCycleId', 'plugEventId', 'unplugEventId'] }, { status: 400 });
        }
        let result;
        try {
          result = executeAcsmUnplug(cpsId, { profileId, plugCycleId, plugEventId: expectedPlugEventId }, timestamp, unplugEventId);
        } catch (error) {
          return jsonResponse({ ok: false, reason: error?.code || 'GOVERNANCE_UNPLUG_FAILED',
            error: error?.message || 'ACSM Unplug transition failed.', ...(error?.details || {}) },
          { status: Number(error?.status) || 409 });
        }
        return jsonResponse(result, {
          status: result.ok ? 200 : result.status || (result.reason === 'CPS_NOT_REGISTERED' ? 404 : 409),
          headers: { 'Cache-Control': 'no-store' },
        });
      }

      // Snapshot synchronization is observational and may arrive with the client state
      // from immediately before an explicit Plug. Only the explicit Unplug transition
      // closes a governance cycle; a delayed snapshot must not close the new profile.
      return jsonResponse(updatePlugSnapshot(snapshot), { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      return jsonResponse({ error: error?.message || 'Invalid Plug snapshot.' }, { status: 400 });
    }
  };
}
