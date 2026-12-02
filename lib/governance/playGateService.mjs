import { evaluateLifecyclePlayGate } from './lifecycleGate.mjs';

export function evaluateActiveLifecyclePlayGate({
  cpsId,
  expected,
  getActiveGovernanceProfile,
  getPlugState,
} = {}) {
  if (!expected?.profileId || !expected?.plugCycleId || !expected?.plugEventId) {
    return { ok: false, status: 409, cpsId, reason: 'GOVERNANCE_IDENTITY_REQUIRED' };
  }
  const profile = getActiveGovernanceProfile(cpsId);
  const identityMatches = profile?.profileId === expected.profileId &&
    profile?.plugCycleId === expected.plugCycleId && profile?.plugEventId === expected.plugEventId;
  if (!identityMatches) {
    return {
      ok: false,
      status: 409,
      cpsId,
      reason: 'GOVERNANCE_CYCLE_MISMATCH',
      profileId: profile?.profileId || null,
      plugCycleId: profile?.plugCycleId || null,
      plugEventId: profile?.plugEventId || null,
    };
  }
  return evaluateLifecyclePlayGate({ cpsId, profile, plugState: getPlugState() });
}
