import { normalizeCpsId } from '../acsm/config.js';
import {
  GOVERNANCE_STATUS,
  isGovernanceProfileApproved,
  normalizeGovernanceStatus,
} from './policies.js';

const assetCpsId = (asset) =>
  normalizeCpsId(
    asset?.cps?.cpsId ||
      asset?.cps?.id ||
      asset?.cpsId ||
      asset?.interfaces?.baseTopic
  );

export function evaluateLifecyclePlayGate({ cpsId, profile, plugState } = {}) {
  const normalizedCpsId = normalizeCpsId(cpsId);
  const asset = (Array.isArray(plugState?.assets) ? plugState.assets : []).find(
    (candidate) => assetCpsId(candidate) === normalizedCpsId
  );
  const governanceStatus = normalizeGovernanceStatus(profile?.status);
  const lifecyclePhase = String(
    asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || ''
  ).trim().toLowerCase();
  const projectedProfile = asset?.governance?.activeProfile || null;

  if (!asset) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'CPS_NOT_REGISTERED',
      governanceStatus,
    };
  }

  if (!asset?.aas?.id) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'AAS_REQUIRED',
      governanceStatus,
    };
  }

  if (!profile?.profileId) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'GOVERNANCE_PROFILE_REQUIRED',
      governanceStatus: GOVERNANCE_STATUS.NOT_DEFINED,
    };
  }


  if (
    normalizeCpsId(profile?.cpsId) !== normalizedCpsId ||
    !profile?.plugCycleId || !profile?.plugEventId
  ) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'GOVERNANCE_IDENTITY_INCOMPLETE',
      governanceStatus,
      profileId: profile?.profileId || null,
      plugCycleId: profile?.plugCycleId || null,
      plugEventId: profile?.plugEventId || null,
    };
  }

  if (profile?.plugCycleStatus !== 'ACTIVE') {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'GOVERNANCE_CYCLE_INACTIVE',
      governanceStatus,
      profileId: profile.profileId,
      plugCycleId: profile.plugCycleId || null,
    };
  }

  if (lifecyclePhase !== 'plug') {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'LIFECYCLE_PHASE_INCOMPATIBLE',
      governanceStatus,
      lifecyclePhase: lifecyclePhase || null,
      profileId: profile.profileId,
      plugCycleId: profile.plugCycleId || null,
    };
  }

  if (
    asset?.governance?.consistency !== 'CONSISTENT' || !projectedProfile ||
    (projectedProfile.profileId !== profile.profileId ||
      projectedProfile.plugCycleId !== profile.plugCycleId ||
      projectedProfile.plugEventId !== profile.plugEventId)
  ) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'GOVERNANCE_CYCLE_MISMATCH',
      governanceStatus,
      profileId: profile.profileId,
      plugCycleId: profile.plugCycleId || null,
      plugEventId: profile.plugEventId || null,
    };
  }

  if (!isGovernanceProfileApproved(profile)) {
    return {
      ok: false,
      status: 409,
      cpsId: normalizedCpsId,
      reason: 'GOVERNANCE_APPROVAL_REQUIRED',
      governanceStatus,
      profileId: profile.profileId,
      profileVersion: profile.profileVersion,
    };
  }

  return {
    ok: true,
    status: 200,
    cpsId: normalizedCpsId,
    reason: 'GOVERNANCE_GATE_PASSED',
    governanceStatus: GOVERNANCE_STATUS.APPROVED,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    plugCycleId: profile.plugCycleId || null,
    plugEventId: profile.plugEventId || null,
    approvedAt: profile.approvedAt || null,
    approvedBy: profile.approvedBy || null,
  };
}
