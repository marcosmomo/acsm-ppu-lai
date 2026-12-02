import { GOVERNANCE_STATUS, normalizeGovernanceStatus } from './policies.js';

const normalizeCpsKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^cpslai0*(\d+)$/, (_, number) => `cpslai${Number(number)}`);

export const resolveActiveGovernanceProfile = ({
  cpsId,
  lifecyclePhase,
  projectedProfile,
  contextProfile,
} = {}) => {
  const phase = String(lifecyclePhase || '').trim().toLowerCase();
  if (!['plug', 'play'].includes(phase)) return null;

  const expectedCpsId = normalizeCpsKey(cpsId);
  const candidates = phase === 'plug'
    ? [projectedProfile, contextProfile]
    : [contextProfile];

  return candidates.find((profile) =>
    profile?.profileId &&
    profile?.plugCycleId &&
    profile?.plugCycleStatus === 'ACTIVE' &&
    normalizeCpsKey(profile?.cpsId) === expectedCpsId
  ) || null;
};

export const canApproveLifecycleGovernance = ({ registered, profile } = {}) =>
  Boolean(
    registered &&
      profile?.profileId &&
      normalizeGovernanceStatus(profile?.status) === GOVERNANCE_STATUS.PENDING_APPROVAL
  );

export const governancePermitsPlay = ({ registered, profile, gate } = {}) =>
  Boolean(
    registered &&
      profile?.profileId &&
      normalizeGovernanceStatus(profile?.status) === GOVERNANCE_STATUS.APPROVED &&
      gate?.ok === true &&
      gate?.profileId === profile.profileId &&
      gate?.plugCycleId === profile.plugCycleId &&
      (gate?.plugEventId || null) === (profile.plugEventId || null)
  );
