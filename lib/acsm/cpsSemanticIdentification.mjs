import { resolveOfficialAasSemanticMetadata } from './officialAasSemanticMetadata.mjs';
import { getGovernanceTemplateForCps } from '../governance/policies.js';

export const ECLASS_FUNCTIONAL_CATEGORY_MAP = Object.freeze({
  '0173-1#01-AKL503#020': 'DISTRIBUTION_CONVEYOR',
  '0173-1#01-ACK224#019': 'JOINING',
  '0173-1#01-AKL719#020': 'SORTING',
});

export const SEMANTIC_IDENTIFICATION_STATUS = Object.freeze({
  MATCHED: 'MATCHED',
  UNMAPPED: 'UNMAPPED',
  NOT_DECLARED: 'NOT_DECLARED',
  NOT_APPROVED: 'NOT_APPROVED',
  INVALID_METADATA: 'INVALID_METADATA',
  SEMANTIC_CONFLICT: 'SEMANTIC_CONFLICT',
});

const NOT_DECLARED_CODES = new Set([
  'OFFICIAL_AAS_NOT_AVAILABLE',
  'ECLASS_CLASSIFICATION_NOT_DECLARED',
  'DIGITAL_NAMEPLATE_NOT_AVAILABLE',
]);
const NOT_APPROVED_CODES = new Set([
  'ECLASS_CLASSIFICATION_NOT_APPROVED',
  'ECLASS_APPROVAL_EVIDENCE_INCOMPLETE',
]);

const clean = (value) => typeof value === 'string' ? value.trim() : '';
const cpsIdOf = (asset) => clean(asset?.cps?.cpsId || asset?.cps?.id || asset?.interfaces?.baseTopic);

function unavailableStatus(metadata) {
  const code = clean(metadata?.absenceReason?.code);
  if (NOT_DECLARED_CODES.has(code)) return SEMANTIC_IDENTIFICATION_STATUS.NOT_DECLARED;
  if (NOT_APPROVED_CODES.has(code)) return SEMANTIC_IDENTIFICATION_STATUS.NOT_APPROVED;
  return SEMANTIC_IDENTIFICATION_STATUS.INVALID_METADATA;
}

function loadedAasComparison(asset, metadata) {
  const loadedAasId = clean(asset?.aas?.id);
  const officialAasId = clean(metadata?.aasId);
  const loadedHash = clean(asset?.aas?.contentHash || asset?.aas?.sha256).toLowerCase();
  const officialHash = clean(metadata?.contentHash).toLowerCase();
  if (loadedHash && officialHash) {
    return Object.freeze({
      status: loadedHash === officialHash ? 'VERIFIED_MATCH' : 'VERIFIED_DIVERGENCE',
      limitation: null,
    });
  }
  if (loadedAasId && officialAasId && loadedAasId !== officialAasId) {
    return Object.freeze({ status: 'IDENTITY_DIVERGENCE', limitation: 'Loaded and official AAS identifiers differ.' });
  }
  return Object.freeze({
    status: loadedAasId && officialAasId ? 'IDENTITY_MATCH_ONLY' : 'NOT_VERIFIABLE',
    limitation: 'The loaded AAS document hash is unavailable; byte-level equivalence with the official AAS cannot be verified.',
  });
}

export function operationalCategoryForAsset(asset) {
  const cpsId = cpsIdOf(asset);
  const cps = {
    ...(asset?.cps || {}),
    assetType: asset?.identification?.assetType || asset?.cps?.assetType,
    capability: asset?.cps?.capability,
    funcionalidades: asset?.cps?.funcionalidades,
  };
  return getGovernanceTemplateForCps(cpsId, cps)?.template || null;
}

export function buildSemanticIdentification({ metadata, operationalCategory = null, asset = null } = {}) {
  const absenceReason = metadata?.absenceReason || null;
  const classIrdi = clean(metadata?.classIrdi || metadata?.eclassIrdi);
  const recognizedCategory = classIrdi ? ECLASS_FUNCTIONAL_CATEGORY_MAP[classIrdi] || null : null;
  let status;
  if (metadata?.available !== true || metadata?.publicationEligible !== true) {
    status = unavailableStatus(metadata);
  } else if (!recognizedCategory) {
    status = SEMANTIC_IDENTIFICATION_STATUS.UNMAPPED;
  } else if (operationalCategory && recognizedCategory !== operationalCategory) {
    status = SEMANTIC_IDENTIFICATION_STATUS.SEMANTIC_CONFLICT;
  } else {
    status = SEMANTIC_IDENTIFICATION_STATUS.MATCHED;
  }
  return Object.freeze({
    status,
    informationalOnly: true,
    recognizedCategory,
    operationalCategory: operationalCategory || null,
    classIrdi: classIrdi || null,
    classificationCode: clean(metadata?.classificationCode) || null,
    classificationName: clean(metadata?.classificationName) || null,
    eclassRelease: clean(metadata?.eclassRelease) || null,
    aasVersion: clean(metadata?.aasVersion) || null,
    aasRevision: clean(metadata?.aasRevision) || null,
    contentHash: clean(metadata?.contentHash) || null,
    source: clean(metadata?.semanticMetadataSource) || null,
    classificationStatus: clean(metadata?.validationStatus) || null,
    approvalScope: clean(metadata?.approvalScope) || null,
    absenceReason,
    loadedAasComparison: loadedAasComparison(asset, metadata),
  });
}

export async function identifyCpsSemantics(asset, {
  semanticResolver = resolveOfficialAasSemanticMetadata,
  operationalCategoryResolver = operationalCategoryForAsset,
} = {}) {
  const cpsId = cpsIdOf(asset);
  const operationalCategory = operationalCategoryResolver(asset);
  try {
    const metadata = await semanticResolver(cpsId);
    return buildSemanticIdentification({ metadata, operationalCategory, asset });
  } catch {
    return buildSemanticIdentification({
      metadata: {
        available: false,
        publicationEligible: false,
        absenceReason: { code: 'OFFICIAL_AAS_RESOLUTION_FAILED', message: 'Official AAS semantic resolution failed.' },
      },
      operationalCategory,
      asset,
    });
  }
}

export async function enrichPlugStateWithSemanticIdentification(state, options = {}) {
  const assets = Array.isArray(state?.assets) ? state.assets : [];
  const enriched = await Promise.all(assets.map(async (asset) => ({
    ...asset,
    semanticIdentification: await identifyCpsSemantics(asset, options),
  })));
  return { ...state, assets: enriched };
}
