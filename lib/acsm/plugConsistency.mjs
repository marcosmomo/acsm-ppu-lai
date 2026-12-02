const normalizeCpsId = (value) => String(value || '').trim().toLowerCase()
  .replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

export function evaluatePlugConsistency({ result, governanceData, plugState, cpsId, governanceOk = true, plugOk = true } = {}) {
  const expectedProfile = result?.activeProfile || null;
  const expectedCpsId = normalizeCpsId(cpsId);
  const expectedCycleId = expectedProfile?.plugCycleId || expectedProfile?.cycleId || null;
  const expectedPlugEventId = expectedProfile?.plugEventId || null;
  const expectedStatus = result?.governanceStatus || expectedProfile?.status || null;
  const activeProfile = governanceData?.activeProfile || governanceData?.profile || null;
  const snapshotAsset = (plugState?.assets || []).find((item) =>
    normalizeCpsId(item?.cps?.cpsId || item?.cps?.id) === expectedCpsId
  );
  const snapshotProfile = snapshotAsset?.governance?.activeProfile || null;
  const sameIdentity = (profile) => Boolean(profile && expectedProfile &&
    profile.profileId === expectedProfile.profileId &&
    (profile.plugCycleId || profile.cycleId || null) === expectedCycleId &&
    (profile.plugEventId || null) === expectedPlugEventId &&
    normalizeCpsId(profile.cpsId) === expectedCpsId &&
    profile.status === expectedStatus);
  const newCycleIsPending = result?.idempotent === true || expectedStatus === 'PENDING_APPROVAL';
  return {
    ok: Boolean(governanceOk && plugOk && expectedProfile &&
      normalizeCpsId(result?.cpsId) === expectedCpsId &&
      sameIdentity(activeProfile) && sameIdentity(snapshotProfile) &&
      result?.profileId === expectedProfile.profileId &&
      (result?.plugCycleId || null) === expectedCycleId &&
      result?.plugEventId === expectedPlugEventId &&
      governanceData?.governanceStatus === expectedStatus &&
      snapshotAsset?.governance?.status === expectedStatus &&
      newCycleIsPending),
    activeProfile,
    snapshotProfile,
    expectedStatus,
  };
}
