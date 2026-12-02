import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  ACTIVE_OFFICIAL_AAS_REFERENCES,
  createOfficialAasDocumentSource,
} from '../evolution/officialAasCatalog.mjs';

const clean = (value) => typeof value === 'string' ? value.trim() : '';
const normalizeSlug = (value) => clean(value).toLowerCase().replace(/[^a-z0-9-]/g, '')
  .replace(/^cps-lai-0*([1-9][0-9]*)$/, 'cpslai$1');
const placeholder = (value) => /(?:FIELD_CONFIRMATION_REQUIRED|NOT[_ -]?DECLARED|PENDING|PLACEHOLDER|UNKNOWN)/i.test(clean(value));
const classIrdi = (value) => /^0173-1#01-[A-Z0-9]+#[0-9]{3}$/.test(clean(value));

const unavailable = (equipmentSlug, code, message, details = {}) => Object.freeze({
  equipmentSlug,
  available: false,
  publicationEligible: false,
  eclassIrdi: '',
  absenceReason: Object.freeze({ code, message }),
  ...details,
});

function valueAt(elements, idShort) {
  const value = elements.find((element) => element?.idShort === idShort)?.value;
  if (typeof value === 'string') return clean(value);
  if (!Array.isArray(value)) return '';
  const localized = value.find((entry) => String(entry?.language || '').toLowerCase() === 'en') || value[0];
  return clean(localized?.text);
}

function qualifierAt(element, type) {
  return clean((element?.qualifiers || []).find((qualifier) => qualifier?.type === type)?.value);
}

function specificAssetId(shell, name) {
  return clean((shell?.assetInformation?.specificAssetIds || [])
    .find((entry) => String(entry?.name || '').toLowerCase() === name.toLowerCase())?.value);
}

export function validateOfficialAasSemanticMetadata({ equipmentSlug, reference, document, integrityVerified = false } = {}) {
  const slug = normalizeSlug(equipmentSlug);
  if (!reference) return unavailable(slug, 'OFFICIAL_AAS_NOT_AVAILABLE', 'No active official AAS is catalogued for this provider.');
  if (reference.authorizationStatus !== 'ACTIVE' || reference.operational !== true) {
    return unavailable(slug, 'OFFICIAL_AAS_NOT_ACTIVE', 'Candidate and historical AAS revisions are not operational semantic sources.');
  }
  if (!integrityVerified) return unavailable(slug, 'OFFICIAL_AAS_INTEGRITY_UNVERIFIED', 'The official AAS integrity has not been verified.');

  const shells = document?.assetAdministrationShells;
  if (!Array.isArray(shells) || shells.length !== 1) {
    return unavailable(slug, 'OFFICIAL_AAS_IDENTITY_INVALID', 'The official AAS shell identity is missing or ambiguous.');
  }
  const shell = shells[0];
  const aasId = clean(shell?.id);
  const globalAssetId = clean(shell?.assetInformation?.globalAssetId);
  const runtimeId = normalizeSlug(specificAssetId(shell, 'runtimeId'));
  const cpsId = normalizeSlug(specificAssetId(shell, 'cpsId'));
  if (aasId !== reference.aasId || globalAssetId !== reference.assetId || (runtimeId && runtimeId !== slug) || (cpsId && cpsId !== slug)) {
    return unavailable(slug, 'OFFICIAL_AAS_IDENTITY_MISMATCH', 'The selected equipment slug does not match the verified official AAS identity.', { aasId, globalAssetId });
  }

  const nameplates = (document?.submodels || []).filter((submodel) => submodel?.idShort === 'DigitalNameplate');
  if (nameplates.length !== 1) return unavailable(slug, 'DIGITAL_NAMEPLATE_NOT_AVAILABLE', 'The official AAS has no unambiguous DigitalNameplate.', { aasId, globalAssetId });
  const elements = nameplates[0].submodelElements || [];
  const classificationElement = elements.find((element) => element?.idShort === 'ECLASSClassificationClassIRDI');
  const metadata = {
    aasId,
    globalAssetId,
    aasVersion: clean(shell?.administration?.version),
    aasRevision: clean(shell?.administration?.revision),
    eclassRelease: valueAt(elements, 'ECLASSReleaseTarget'),
    classificationCode: valueAt(elements, 'ECLASSClassificationClassCode'),
    classificationName: valueAt(elements, 'ECLASSClassificationClassName'),
    classIrdi: valueAt(elements, 'ECLASSClassificationClassIRDI'),
    validationStatus: qualifierAt(classificationElement, 'ValidationStatus'),
    approvalAuthority: qualifierAt(classificationElement, 'ApprovalAuthority'),
    approvalScope: qualifierAt(classificationElement, 'ApprovalScope'),
    classificationSource: qualifierAt(classificationElement, 'ClassificationSource'),
  };
  if (!metadata.classIrdi || placeholder(metadata.classIrdi)) return unavailable(slug, 'ECLASS_CLASSIFICATION_NOT_DECLARED', 'No approved ECLASS classification is declared in the active official AAS.', metadata);
  if (!classIrdi(metadata.classIrdi)) return unavailable(slug, 'ECLASS_CLASS_IRDI_INVALID', 'The declared identifier is not an ECLASS Class IRDI.', metadata);
  if (metadata.validationStatus !== 'HUMAN_APPROVED') return unavailable(slug, 'ECLASS_CLASSIFICATION_NOT_APPROVED', 'The ECLASS classification has not been explicitly approved.', metadata);
  if (!metadata.approvalAuthority || !metadata.approvalScope) return unavailable(slug, 'ECLASS_APPROVAL_EVIDENCE_INCOMPLETE', 'Human approval evidence is incomplete.', metadata);
  if (!metadata.eclassRelease || !metadata.classificationSource) return unavailable(slug, 'ECLASS_PROVENANCE_INCOMPLETE', 'ECLASS source or release provenance is unavailable.', metadata);

  return Object.freeze({
    equipmentSlug: slug,
    available: true,
    publicationEligible: true,
    eclassIrdi: metadata.classIrdi,
    semanticMetadataSource: 'Official AAS',
    classificationScopeLabel: metadata.approvalScope === 'EXPERIMENTAL_FUNCTIONAL_CLASSIFICATION_ONLY'
      ? 'Experimental functional classification'
      : metadata.approvalScope,
    absenceReason: null,
    ...metadata,
    referenceId: reference.referenceId,
    contentHash: reference.contentHash,
  });
}

export async function resolveOfficialAasSemanticMetadata(equipmentSlug, {
  rootDir = path.resolve(process.cwd(), 'cps-defs'),
  fileSystem = fs,
  activeReferences = ACTIVE_OFFICIAL_AAS_REFERENCES,
  sourceFactory = createOfficialAasDocumentSource,
} = {}) {
  const slug = normalizeSlug(equipmentSlug);
  const reference = activeReferences[slug];
  if (!reference) return unavailable(slug, 'OFFICIAL_AAS_NOT_AVAILABLE', 'No active official AAS is catalogued for this provider.');
  if (reference.authorizationStatus !== 'ACTIVE' || reference.operational !== true) {
    return unavailable(slug, 'OFFICIAL_AAS_NOT_ACTIVE', 'Candidate and historical AAS revisions are not operational semantic sources.');
  }
  try {
    const source = sourceFactory({ rootDir, fileSystem });
    const verified = await source.resolve(reference);
    const bytes = fileSystem.readFileSync(path.resolve(rootDir, reference.locator));
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    const integrityVerified = verified.contentHash === reference.contentHash && digest === reference.contentHash;
    if (!integrityVerified) return unavailable(slug, 'OFFICIAL_AAS_HASH_MISMATCH', 'The active official AAS failed its integrity check.');
    return validateOfficialAasSemanticMetadata({
      equipmentSlug: slug,
      reference,
      document: JSON.parse(bytes.toString('utf8')),
      integrityVerified,
    });
  } catch {
    return unavailable(slug, 'OFFICIAL_AAS_RESOLUTION_FAILED', 'The active official AAS could not be resolved and verified.');
  }
}
