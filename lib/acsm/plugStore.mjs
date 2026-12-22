import { buildPlugState } from './plugService.mjs';

import {
  getActiveGovernanceProfile,
  listPpuOutboxEvents,
} from '../../services/governance/governanceStore.js';

const STORE_KEY = Symbol.for('acsm.plug.runtime-store');
const emptySnapshot = { acsmId: 'acsm1', assets: [], operationallyLinked: 0 };
const store = globalThis[STORE_KEY] || { snapshot: emptySnapshot };
globalThis[STORE_KEY] = store;

const normalizeCpsKey = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

const eventTime = (event) => {
  const value = Date.parse(event?.occurredAt || event?.timestamp || '');
  return Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
};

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

const projectPersistedGovernance = (state) => {
  const ppuEvents = listPpuOutboxEvents().map((entry) => entry?.payload || entry);
  const assets = (state.assets || []).map((asset) => {
    const cpsId = asset?.cps?.cpsId || asset?.cps?.id || asset?.interfaces?.baseTopic;
    const key = normalizeCpsKey(cpsId);
    const profile = key ? getActiveGovernanceProfile(key) : null;
    const sourcePhase = String(asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || '').toLowerCase();
    const completeIdentity = Boolean(
      profile && normalizeCpsKey(profile.cpsId) === key && profile.profileId &&
      profile.plugCycleId && profile.plugEventId && profile.plugCycleStatus === 'ACTIVE'
    );
    const persistedPlug = [...ppuEvents].reverse().find((event) =>
      normalizeCpsKey(event?.cpsId) === key &&
      String(event?.operation || '').toUpperCase() === 'PLUG' &&
      event?.correlationId === profile?.plugCycleId &&
      event?.evidence?.plugEventId === profile?.plugEventId
    ) || null;
    const loadedAasId = String(asset?.aas?.id || '').trim();
    const cycleAasId = String(persistedPlug?.evidence?.aasId || '').trim();
    const aasMatchesCycle = Boolean(persistedPlug && loadedAasId && cycleAasId && loadedAasId === cycleAasId);
    const persistedPlay = [...ppuEvents].reverse().find((event) =>
      normalizeCpsKey(event?.cpsId) === key &&
      String(event?.operation || '').toUpperCase() === 'PLAY' &&
      String(event?.result || '').toUpperCase() === 'COMPLETED' &&
      event?.evidence?.transitionConfirmed === true &&
      event?.evidence?.profileId === profile?.profileId &&
      event?.evidence?.plugCycleId === profile?.plugCycleId &&
      event?.evidence?.plugEventId === profile?.plugEventId
    ) || null;
    const closedAfterPlay = Boolean(persistedPlay && ppuEvents.some((event) =>
      normalizeCpsKey(event?.cpsId) === key &&
      String(event?.operation || '').toUpperCase() === 'UNPLUG' &&
      String(event?.result || '').toUpperCase() === 'COMPLETED' &&
      event?.correlationId === profile?.plugCycleId &&
      event?.evidence?.plugCycleId === profile?.plugCycleId &&
      eventTime(event) > eventTime(persistedPlay)
    ));
    const existingAuthorization = asset?.cps?.playAuthorization || null;
    const playAuthorization = persistedPlay
      ? {
          ok: true,
          transitionConfirmed: true,
          confirmedAt: persistedPlay.occurredAt || null,
          cpsId: key,
          profileId: profile?.profileId,
          plugCycleId: profile?.plugCycleId,
          plugEventId: profile?.plugEventId,
          eventId: persistedPlay.eventId,
          source: 'PERSISTED_AUTHORIZED_PPU_TRANSITION',
        }
      : existingAuthorization;
    const confirmedPlay = profile?.status === 'APPROVED' &&
      aasMatchesCycle && Boolean(persistedPlay) && !closedAfterPlay &&
      playAuthorization?.ok === true &&
      playAuthorization?.transitionConfirmed === true &&
      playAuthorization?.profileId === profile?.profileId &&
      playAuthorization?.plugCycleId === profile?.plugCycleId &&
      playAuthorization?.plugEventId === profile?.plugEventId &&
      normalizeCpsKey(playAuthorization?.cpsId) === key;
    if (!profile) {
      const completedUnplug = ppuEvents.some((event) =>
        normalizeCpsKey(event?.cpsId) === key &&
        String(event?.operation || '').toUpperCase() === 'UNPLUG' &&
        String(event?.result || '').toUpperCase() === 'COMPLETED'
      );

      const restoredPhase = completedUnplug || sourcePhase === 'unplug'
        ? 'unplug'
        : 'registered';

      const inconsistent = !completedUnplug &&
        (sourcePhase === 'plug' || sourcePhase === 'play');
      return {
        ...asset,
        cps: {
          ...(asset.cps || {}),
          lifecyclePhase: restoredPhase,
          governanceProfile: null,
          governanceStatus: 'NOT_DEFINED',
          playAuthorization: null,
          lifecycle: {
            ...(asset.cps?.lifecycle || {}),
            currentPhase: restoredPhase,
            phase: restoredPhase,
          },
        },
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
        cps: {
          ...(asset.cps || {}),
          lifecyclePhase: 'plug',
          playAuthorization: null,
          lifecycle: { ...(asset.cps?.lifecycle || {}), currentPhase: 'plug', phase: 'plug' },
        },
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
        governanceProfile: profile,
        playAuthorization: confirmedPlay ? playAuthorization : null,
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
  });
  return {
    ...state,
    summary: {
      ...(state.summary || {}),
      operationallyLinked: assets.filter((asset) => asset?.cps?.lifecyclePhase === 'play').length,
    },
    assets,
  };
};

export const updatePlugSnapshot = (snapshot = {}) => {
  store.snapshot = {
    ...store.snapshot,
    ...snapshot,
    assets: Array.isArray(snapshot.assets) ? snapshot.assets : store.snapshot.assets,
  };
  return projectPersistedGovernance(buildPlugState(store.snapshot));
};

export const getPlugState = () => projectPersistedGovernance(buildPlugState(store.snapshot));
