import { resolveActiveGovernanceProfile } from './uiState.mjs';

const normalizeCpsKey = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

export const resolveGovernanceReviewCps = ({
  selectedCps,
  selectedCpsId,
  availableCPS = [],
  plugProjectedAssets = [],
  governanceProfiles = {},
  expectedProfile = null,
} = {}) => {
  const cpsId = selectedCpsId || selectedCps?.id || selectedCps?.cpsId;
  const key = normalizeCpsKey(cpsId);
  if (!key || !selectedCps) return null;

  const cps = availableCPS.find((item) =>
    normalizeCpsKey(item?.id || item?.cpsId) === key
  ) || selectedCps;
  const projectedAsset = plugProjectedAssets.find((asset) =>
    normalizeCpsKey(asset?.cps?.cpsId || asset?.cps?.id) === key
  );
  const lifecyclePhase = String(
    projectedAsset?.cps?.lifecyclePhase || cps?.lifecyclePhase || cps?.lifecycle?.currentPhase || ''
  ).toLowerCase();
  const rawContextProfile = governanceProfiles[key] || cps?.governanceProfile || null;
  const contextProfile = normalizeCpsKey(rawContextProfile?.cpsId) === key
    ? rawContextProfile
    : null;
  const projectedProfile = projectedAsset?.governance?.activeProfile || null;
  const selectedProfile = selectedCps?.governanceProfile || null;
  const hasCompleteExpectedIdentity = Boolean(
    expectedProfile?.profileId && expectedProfile?.plugCycleId && expectedProfile?.plugEventId &&
    normalizeCpsKey(expectedProfile?.cpsId) === key
  );
  const matchesExpectedIdentity = (profile) => Boolean(
    hasCompleteExpectedIdentity && profile &&
    normalizeCpsKey(profile.cpsId) === key &&
    profile.profileId === expectedProfile.profileId &&
    profile.plugCycleId === expectedProfile.plugCycleId &&
    profile.plugEventId === expectedProfile.plugEventId &&
    profile.plugCycleStatus === 'ACTIVE'
  );
  const profile = expectedProfile
    ? [selectedProfile, projectedProfile, contextProfile].find(matchesExpectedIdentity) || null
    : resolveActiveGovernanceProfile({
    cpsId,
    lifecyclePhase,
    projectedProfile,
    contextProfile,
  }) || (
    contextProfile?.profileId &&
    contextProfile?.plugCycleId &&
    contextProfile?.plugCycleStatus === 'ACTIVE'
      ? contextProfile
      : null
    );

  return {
    ...cps,
    id: cps?.id || cps?.cpsId || cpsId,
    governanceProfile: profile,
    governanceStatus: profile?.status || 'NOT_DEFINED',
  };
};
