import { buildPlugState } from './plugService.mjs';

import { getActiveGovernanceProfile } from '../../services/governance/governanceStore.js';

const STORE_KEY = Symbol.for('acsm.plug.runtime-store');
const emptySnapshot = { acsmId: 'acsm1', assets: [], operationallyLinked: 0 };
const store = globalThis[STORE_KEY] || { snapshot: emptySnapshot };
globalThis[STORE_KEY] = store;

const normalizeCpsKey = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

export const transitionPlugAssetLifecycle = (cpsId, lifecyclePhase, timestamp = new Date().toISOString()) => {
  const normalizedId = normalizeCpsKey(cpsId);
  const asset = (store.snapshot.assets || []).find((candidate) =>
    [candidate?.cps?.cpsId, candidate?.cps?.id, candidate?.interfaces?.baseTopic]
      .some((value) => normalizeCpsKey(value) === normalizedId)
  );
  if (!normalizedId || !asset) return { ok: false, cpsId: normalizedId, reason: 'CPS_NOT_REGISTERED' };

  const phase = String(lifecyclePhase || '').trim().toLowerCase();
  asset.cps = {
    ...(asset.cps || {}),
    lifecyclePhase: phase,
    lifecycle: {
      ...(asset.cps?.lifecycle || {}),
      currentPhase: phase,
      phase,
    },
    ...(phase === 'unplug'
      ? {
          operationalState: 'unplugged',
          status: 'unplugged',
          globalState: {
            ...(asset.cps?.globalState || {}),
            state: 'unplugged',
            status: 'unplugged',
            playEnabled: false,
          },
        }
      : {}),
  };
  store.snapshot.timestamp = timestamp;
  if (phase === 'unplug') {
    store.snapshot.operationallyLinked = (store.snapshot.assets || []).filter((candidate) =>
      String(candidate?.cps?.lifecyclePhase || candidate?.cps?.lifecycle?.currentPhase || '').toLowerCase() === 'play'
    ).length;
  }

  return { ok: true, cpsId: normalizedId, lifecyclePhase: phase, state: getPlugState() };
};

const projectPersistedGovernance = (state) => ({
  ...state,
  assets: (state.assets || []).map((asset) => {
    const cpsId = asset?.cps?.cpsId || asset?.cps?.id || asset?.interfaces?.baseTopic;
    const key = normalizeCpsKey(cpsId);
    const profile = key ? getActiveGovernanceProfile(key) : null;
    const sourcePhase = String(asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || '').toLowerCase();
    const completeIdentity = Boolean(
      profile && normalizeCpsKey(profile.cpsId) === key && profile.profileId &&
      profile.plugCycleId && profile.plugEventId && profile.plugCycleStatus === 'ACTIVE'
    );
    const playAuthorization = asset?.cps?.playAuthorization || null;
    const confirmedPlay = sourcePhase === 'play' && playAuthorization?.ok === true &&
      playAuthorization?.transitionConfirmed === true &&
      playAuthorization?.profileId === profile?.profileId &&
      playAuthorization?.plugCycleId === profile?.plugCycleId &&
      playAuthorization?.plugEventId === profile?.plugEventId &&
      normalizeCpsKey(playAuthorization?.cpsId) === key;
    if (!profile) {
      const inconsistent = sourcePhase === 'plug';
      return {
        ...asset,
        governance: {
          activeProfile: null, profileId: null, profileVersion: null,
          status: 'NOT_DEFINED', approvedAt: null, approvedBy: null,
          plugCycleStatus: null,
          consistency: inconsistent ? 'INCONSISTENT' : 'NO_ACTIVE_CYCLE',
          reason: inconsistent ? 'PLUG_LIFECYCLE_WITHOUT_ACTIVE_GOVERNANCE_PROFILE' : null,
        },
      };
    }
    if (!completeIdentity) {
      return {
        ...asset,
        governance: {
          activeProfile: null, profileId: null, profileVersion: null,
          status: 'NOT_DEFINED', approvedAt: null, approvedBy: null,
          plugCycleStatus: profile.plugCycleStatus || null,
          consistency: 'INCONSISTENT',
          reason: 'ACTIVE_GOVERNANCE_IDENTITY_INCOMPLETE',
        },
      };
    }
    return {
      ...asset,
      cps: {
        ...(asset.cps || {}),
        lifecyclePhase: confirmedPlay ? 'play' : 'plug',
        lifecycle: {
          ...(asset.cps?.lifecycle || {}),
          currentPhase: confirmedPlay ? 'play' : 'plug',
          phase: confirmedPlay ? 'play' : 'plug',
        },
      },
      governance: {
        activeProfile: profile,
        profileId: profile.profileId,
        profileVersion: profile.profileVersion,
        status: profile.status,
        approvedAt: profile.approvedAt || null,
        approvedBy: profile.approvedBy || null,
        plugCycleStatus: profile.plugCycleStatus,
        plugCycleId: profile.plugCycleId,
        plugEventId: profile.plugEventId,
        consistency: sourcePhase === 'play' && !confirmedPlay ? 'INCONSISTENT' : 'CONSISTENT',
        reason: sourcePhase === 'play' && !confirmedPlay
          ? 'PLAY_LIFECYCLE_WITHOUT_CONFIRMED_AUTHORIZATION'
          : null,
      },
    };
  }),
});

export const updatePlugSnapshot = (snapshot = {}) => {
  store.snapshot = {
    ...store.snapshot,
    ...snapshot,
    assets: Array.isArray(snapshot.assets) ? snapshot.assets : store.snapshot.assets,
  };
  return projectPersistedGovernance(buildPlugState(store.snapshot));
};

export const getPlugState = () => projectPersistedGovernance(buildPlugState(store.snapshot));
