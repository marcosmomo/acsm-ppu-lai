import { normalizeCpsId } from '../acsm/config.js';

const sameIdentity = (left, right) => Boolean(
  left?.profileId && left?.plugCycleId && left?.plugEventId &&
  left.profileId === right?.profileId &&
  left.plugCycleId === right?.plugCycleId &&
  left.plugEventId === right?.plugEventId &&
  normalizeCpsId(left.cpsId) === normalizeCpsId(right?.cpsId)
);

export function buildConfirmedPlayAuthorization(gate, profile) {
  if (!gate?.ok || !sameIdentity(gate, profile) || profile?.status !== 'APPROVED') return null;
  return {
    ok: true,
    transitionConfirmed: true,
    confirmedAt: new Date().toISOString(),
    cpsId: normalizeCpsId(profile.cpsId),
    profileId: profile.profileId,
    plugCycleId: profile.plugCycleId,
    plugEventId: profile.plugEventId,
  };
}

export function hasConfirmedPlayMembership(cps) {
  const phase = String(cps?.lifecyclePhase || cps?.lifecycle?.currentPhase || '').toLowerCase();
  const authorization = cps?.playAuthorization;
  return phase === 'play' &&
    cps?.governanceProfile?.status === 'APPROVED' &&
    cps?.governanceProfile?.plugCycleStatus === 'ACTIVE' &&
    authorization?.ok === true &&
    authorization.transitionConfirmed === true &&
    sameIdentity(authorization, cps?.governanceProfile);
}

