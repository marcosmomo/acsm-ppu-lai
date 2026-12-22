const asIso = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

export const isPhysicalIndicatorContractTopic = (topic) =>
  /^(cpslai2|cpslai3)\/(?:physical\/)?(data|status|oee|health)$/.test(String(topic || '').trim().toLowerCase());

export const normalizePhysicalIndicatorContract = (kind, payload, receivedAt = Date.now()) => {
  if (!['data', 'status', 'oee', 'health'].includes(kind) || !payload || typeof payload !== 'object') return null;
  const evidenceAt = kind === 'status'
    ? payload?.provenance?.lastCollectedAt ?? payload?.operationalStateEvidence?.lastCollectedAt
    : kind === 'health'
      ? payload?.communication?.lastBatchAt
      : kind === 'oee'
        ? payload?.provenance?.lastCollectedAt
        : payload?.collectedAt;
  return {
    ...payload,
    receivedAt,
    physicalEvidenceAt: asIso(evidenceAt),
    publicationTimestamp: asIso(payload?.timestamp),
    evidenceOrigin: payload?.evidenceOrigin || payload?.source || 'PHYSICAL_CONTRACT',
  };
};

export const getPhysicalContractFreshness = (contract, now = Date.now(), maxAgeMs = 6000) => {
  const ms = Date.parse(contract?.physicalEvidenceAt || '');
  const ageMs = Number.isFinite(ms) ? now - ms : null;
  return { fresh: Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= maxAgeMs, ageMs };
};

export const getPhysicalContractState = (monitoring = {}, now = Date.now(), maxAgeMs = 6000) => {
  const data = monitoring.data;
  const status = monitoring.status;
  const health = monitoring.health;
  const evidenceSource = [status, health, data]
    .filter((item) => item?.physicalEvidenceAt && Number.isFinite(Date.parse(item.physicalEvidenceAt)))
    .sort((a, b) => {
      const evidenceOrder =
        Date.parse(b.physicalEvidenceAt) -
        Date.parse(a.physicalEvidenceAt);

      if (evidenceOrder !== 0) return evidenceOrder;

      const publicationA =
        Date.parse(a.publicationTimestamp || '') || 0;

      const publicationB =
        Date.parse(b.publicationTimestamp || '') || 0;

      return publicationB - publicationA;
    })[0] || null;
  const evidenceAt = evidenceSource?.physicalEvidenceAt || null;
  const evidenceMs = evidenceAt ? Date.parse(evidenceAt) : NaN;
  const ageMs = Number.isFinite(evidenceMs) ? now - evidenceMs : null;
  const communicationState = evidenceSource === status
    ? status?.operationalStateEvidence?.communicationState
    : evidenceSource === health
      ? health?.communication?.state
      : evidenceSource === data ? data?.communicationState : null;
  const acquisitionState = evidenceSource === status
    ? status?.operationalStateEvidence?.acquisitionState
    : evidenceSource === health
      ? health?.acquisition?.state
      : evidenceSource === data ? data?.acquisitionState : null;
  const fresh = communicationState === 'CONNECTED' && Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= maxAgeMs;
  return {
    communicationState: !communicationState ? 'UNKNOWN' : fresh ? communicationState : communicationState === 'CONNECTED' ? 'STALE' : communicationState,
    acquisitionState: acquisitionState || 'NOT_AVAILABLE',
    operationalState: status?.operationalState || data?.operationalState || 'NOT_AVAILABLE',
    evidenceAt,
    ageMs,
    fresh,
    contractFreshness: Object.fromEntries(['data', 'status', 'oee', 'health'].map((kind) => [
      kind,
      getPhysicalContractFreshness(monitoring[kind], now, maxAgeMs),
    ])),
  };
};

export const mergePhysicalIndicatorContract = (current = {}, kind, payload, receivedAt = Date.now()) => {
  let contract = normalizePhysicalIndicatorContract(kind, payload, receivedAt);
  if (!contract) return current;
  const previousContract = current?.[kind] || {};
  if (previousContract.physicalEvidenceAt && contract.physicalEvidenceAt &&
      Date.parse(contract.physicalEvidenceAt) < Date.parse(previousContract.physicalEvidenceAt)) return current;
  const previousEvidenceMs = Date.parse(
    previousContract.physicalEvidenceAt || ''
  );

  const incomingEvidenceMs = Date.parse(
    contract.physicalEvidenceAt || ''
  );

  const previousPublicationMs = Date.parse(
    previousContract.publicationTimestamp || ''
  );

  const incomingPublicationMs = Date.parse(
    contract.publicationTimestamp || ''
  );

  if (
    Number.isFinite(previousEvidenceMs) &&
    !Number.isFinite(incomingEvidenceMs)
  ) return current;

  if (
    incomingEvidenceMs === previousEvidenceMs &&
    Number.isFinite(previousPublicationMs) &&
    Number.isFinite(incomingPublicationMs) &&
    incomingPublicationMs < previousPublicationMs
  ) return current;

  // Preserve legacy incremental contracts.
  // Qualified operational indicators are complete snapshots.
  const isOperationalOeeSnapshot = (value) =>
    value?.operationalOee?.calculationType ===
      'OPERATIONAL_OEE_PROXY';

  const isQualifiedHealthSnapshot = (value) =>
    value?.healthType ===
      'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH' &&
    value?.method ===
      'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1';

  const completeIndicatorSnapshot =
    (kind === 'oee' && (
      isOperationalOeeSnapshot(contract) ||
      isOperationalOeeSnapshot(previousContract)
    )) ||
    (kind === 'health' && (
      isQualifiedHealthSnapshot(contract) ||
      isQualifiedHealthSnapshot(previousContract)
    ));

  const nestedKeys = kind === 'status'
    ? ['operationalStateEvidence', 'provenance']
    : kind === 'oee'
      ? ['oee', 'componentStatus', 'production', 'provenance', 'quality', 'time', 'reference', 'evaluationWindow']
      : kind === 'health'
        ? ['communication', 'acquisition', 'evidence', 'criteria', 'provenance']
        : [];
  contract = completeIndicatorSnapshot ? contract : {
    ...previousContract,
    ...contract,
    physicalEvidenceAt: contract.physicalEvidenceAt || previousContract.physicalEvidenceAt || null,
    publicationTimestamp: contract.publicationTimestamp || previousContract.publicationTimestamp || null,
    ...Object.fromEntries(nestedKeys
      .filter((key) => payload?.[key] && typeof payload[key] === 'object' && !Array.isArray(payload[key]))
      .map((key) => [key, { ...(previousContract[key] || {}), ...payload[key] }])),
  };
  const next = {
    ...current,
    [kind]: contract,
    lastReceivedAt: receivedAt,
    evidenceOrigin: contract.evidenceOrigin || current.evidenceOrigin || 'PHYSICAL_CONTRACT',
  };
  const state = getPhysicalContractState(next, receivedAt);
  return {
    ...next,
    fresh: state.fresh,
    communicationState: state.communicationState,
    acquisitionState: state.acquisitionState,
    operationalState: state.operationalState,
    physicalEvidenceAt: state.evidenceAt,
    contractFreshness: state.contractFreshness,
  };
};
