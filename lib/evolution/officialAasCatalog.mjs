import {
  createConfinedAasFileReader,
  createVerifiableAasDocumentSource,
} from './verifiableAasDocumentSource.mjs';

const officialReference = (entry, authorizationStatus = 'ACTIVE') => Object.freeze({
  ...entry,
  authorizationStatus,
  sourceId: 'acsm-cps-defs-official-aas',
  sourceType: 'AUTHORIZED_OFFICIAL_AAS_DOCUMENT',
  operational: authorizationStatus !== 'CANDIDATE',
});

// Locators are server-side catalog data. They are never accepted from a request.
export const CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai1-official-revised-aas',
  locator: 'official-history/cps-defs/cps-lai-01-aas-acsm-compatible-revised.json',
  cpsId: 'cpslai1',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-01:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor',
  contentHash: 'b5ca586f90662dbebf5d829d92c2e53d342301b1378fb4ed0223641091ade692',
  version: '1',
  revision: '1',
}, 'HISTORICAL');

export const CPSLAI1_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai1-official-eclass-v1-r4',
  locator: 'official-history/cps-defs/cps-lai-01-aas-acsm-compatible-eclass-v1-r4.json',
  cpsId: 'cpslai1',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-01:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor',
  contentHash: 'ed544e0a716b6ec0264b1ba610f4bbb86799da6f76342c14ef60920d633b195d',
  version: '1',
  revision: '4',
});

export const CPSLAI2_PREVIOUS_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai2-official-revised-aas',
  locator: 'official-history/cps-defs/cps-lai-02-aas-acsm-compatible-revised.json',
  cpsId: 'cpslai2',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-02:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-02:joining-station',
  contentHash: '215f4d54a253190d4fc5abb1a8a2a1a1b244a23388c8b843b827335901a2079e',
  version: null,
  revision: null,
}, 'HISTORICAL');

export const CPSLAI2_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai2-official-eclass-v1-r3',
  locator: 'official-history/cps-defs/cps-lai-02-aas-acsm-compatible-eclass-v1-r3.json',
  cpsId: 'cpslai2',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-02:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-02:joining-station',
  contentHash: '6316732f9a432b93ce38ad572f63b8ca29da268fb7d9aab993d10f012468d0db',
  version: '1',
  revision: '3',
});

export const CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai3-official-revised-aas',
  locator: 'official-history/cps-defs/cps-lai-03-aas-acsm-compatible-revised.json',
  cpsId: 'cpslai3',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-03:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-03:sorting',
  contentHash: '0c388cd392ee0d385ae01ab38f6f94c7b7d2cd5224eb05a3c9b8fe372e097d9e',
  version: null,
  revision: null,
}, 'HISTORICAL');

export const CPSLAI3_OFFICIAL_AAS_REFERENCE = officialReference({
  referenceId: 'cpslai3-official-eclass-v1-r3',
  locator: 'official-history/cps-defs/cps-lai-03-aas-acsm-compatible-eclass-v1-r3.json',
  cpsId: 'cpslai3',
  aasId: 'urn:ufsc:lai:ppu:cps-lai-03:aas',
  assetId: 'urn:ufsc:lai:asset:cps-lai-03:sorting',
  contentHash: '205bdf00768bd0784b181bfcb11642afcd8b1a790a9f781ff9c7ea8d1c588ade',
  version: '1',
  revision: '3',
});

const candidateReference = (entry) => Object.freeze({
  ...entry,
  authorizationStatus: 'CANDIDATE',
  sourceId: 'acsm-cps-defs-candidate-aas',
  sourceType: 'CANDIDATE_AAS_DOCUMENT',
  operational: false,
});

export const CPSLAI1_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai1-description-revision-candidate',
  locator: 'candidates/aas-v3.2-description-revision/cps-lai-01-aas-acsm-compatible-description-rev.json',
  cpsId: 'cpslai1',
  aasId: CPSLAI1_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI1_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '2',
  contentHash: '7b757b6bbfe3f27997d471a262e290a4151abafdcc2eb8c2ecbf5a475869a67e',
});

export const CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai1-eclass-digital-nameplate-candidate',
  locator: 'candidates/aas-v3.2-eclass-basic-16.0-digital-nameplate/cps-lai-01-aas-digital-nameplate-eclass-candidate.json',
  cpsId: 'cpslai1',
  aasId: CPSLAI1_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI1_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '3',
  contentHash: '4e94763ca94bdd273d5bb358aa2f3f95f298d67ed5e9a69c7dd2fe0bc91d79a6',
});

export const CPSLAI2_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai2-description-revision-candidate',
  locator: 'candidates/aas-v3.2-description-revision/cps-lai-02-aas-acsm-compatible-description-rev.json',
  cpsId: 'cpslai2',
  aasId: CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '1',
  contentHash: '1bf1dc8983f0993fae10cf978335bfba3c906828fcc64c832a1f27ae0f02cba8',
});

export const CPSLAI2_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai2-eclass-digital-nameplate-candidate',
  locator: 'candidates/aas-v3.2-eclass-basic-16.0-digital-nameplate/cps-lai-02-aas-digital-nameplate-eclass-candidate.json',
  cpsId: 'cpslai2',
  aasId: CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '2',
  contentHash: '0c797b4035acc55f146f6d0a6384d5020e3aedf9de1ff553b80077fb305e3c3c',
});

export const CPSLAI3_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai3-description-revision-candidate',
  locator: 'candidates/aas-v3.2-description-revision/cps-lai-03-aas-acsm-compatible-description-rev.json',
  cpsId: 'cpslai3',
  aasId: CPSLAI3_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI3_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '1',
  contentHash: 'bcc57abf22c1a5132da64b1fbbca34f083a9cbc5b8b6258834ac334bd6660142',
});

export const CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE = candidateReference({
  referenceId: 'cpslai3-eclass-digital-nameplate-candidate',
  locator: 'candidates/aas-v3.2-eclass-basic-16.0-digital-nameplate/cps-lai-03-aas-digital-nameplate-eclass-candidate.json',
  cpsId: 'cpslai3',
  aasId: CPSLAI3_OFFICIAL_AAS_REFERENCE.aasId,
  assetId: CPSLAI3_OFFICIAL_AAS_REFERENCE.assetId,
  version: '1',
  revision: '2',
  contentHash: '10bb400162d2966648ad1143d9f59dbf1a85247bb33252543460bc80287c9ffd',
});

const activeReferences = [
  CPSLAI1_OFFICIAL_AAS_REFERENCE,
  CPSLAI2_OFFICIAL_AAS_REFERENCE,
  CPSLAI3_OFFICIAL_AAS_REFERENCE,
];

// Retain old authorized revisions here as HISTORICAL when an explicit promotion is approved.
// No timestamp or revision ordering is used to select the active reference.
export const HISTORICAL_OFFICIAL_AAS_REFERENCES = Object.freeze([
  CPSLAI1_PREVIOUS_OFFICIAL_AAS_REFERENCE,
  CPSLAI2_PREVIOUS_OFFICIAL_AAS_REFERENCE,
  CPSLAI3_PREVIOUS_OFFICIAL_AAS_REFERENCE,
]);
export const ACTIVE_OFFICIAL_AAS_REFERENCES = Object.freeze(Object.fromEntries(
  activeReferences.map((entry) => [entry.cpsId, entry]),
));
export const CANDIDATE_AAS_REFERENCES = Object.freeze([
  CPSLAI1_CANDIDATE_AAS_REFERENCE,
  CPSLAI1_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI2_CANDIDATE_AAS_REFERENCE,
  CPSLAI2_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
  CPSLAI3_CANDIDATE_AAS_REFERENCE,
  CPSLAI3_ECLASS_DIGITAL_NAMEPLATE_CANDIDATE_AAS_REFERENCE,
]);

// Compatibility export: this remains the resolver allowlist, not the full registry.
export const OFFICIAL_AAS_CATALOG = Object.freeze(Object.fromEntries(
  [...activeReferences, ...HISTORICAL_OFFICIAL_AAS_REFERENCES].map((entry) => [entry.referenceId, entry]),
));

export const VERSIONED_AAS_REFERENCE_CATALOG = Object.freeze(Object.fromEntries(
  [...activeReferences, ...HISTORICAL_OFFICIAL_AAS_REFERENCES, ...CANDIDATE_AAS_REFERENCES]
    .map((entry) => [entry.referenceId, entry]),
));

export function getActiveOfficialAasReference(cpsId) {
  const normalized = String(cpsId || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
    .replace(/^cpslai0+([0-9]+)$/, 'cpslai$1');
  const entry = ACTIVE_OFFICIAL_AAS_REFERENCES[normalized];
  if (!entry || entry.authorizationStatus !== 'ACTIVE') {
    const error = new Error('No explicitly active authorized AAS reference exists for this CPS.');
    error.code = 'AAS_ACTIVE_REFERENCE_NOT_FOUND';
    throw error;
  }
  return entry;
}

/** Resolve a frozen document identity by exact hash; never falls back to the active revision. */
export function resolveOfficialAasReferenceByHash({ cpsId, contentHash, aasId, assetId, referenceId } = {}) {
  const normalizedCpsId = String(cpsId || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
    .replace(/^cpslai0+([0-9]+)$/, 'cpslai$1');
  const hash = String(contentHash || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    const error = new Error('Historical AAS resolution requires a frozen SHA-256 hash.');
    error.code = 'AAS_FROZEN_HASH_REQUIRED';
    throw error;
  }
  const allowed = [...activeReferences, ...HISTORICAL_OFFICIAL_AAS_REFERENCES];
  const matches = allowed.filter((entry) => entry.contentHash === hash && entry.cpsId === normalizedCpsId &&
    entry.aasId === aasId && entry.assetId === assetId && (!referenceId || entry.referenceId === referenceId));
  if (matches.length !== 1) {
    const error = new Error(matches.length ? 'Frozen AAS identity is ambiguous.' : 'Frozen AAS identity is unknown or conflicting.');
    error.code = matches.length ? 'AAS_FROZEN_REFERENCE_AMBIGUOUS' : 'AAS_FROZEN_REFERENCE_NOT_FOUND';
    throw error;
  }
  return matches[0];
}

/** Build the verified resolver. Candidate records are intentionally absent from its allowlist. */
export function createOfficialAasDocumentSource({ rootDir, fileSystem, archive = null } = {}) {
  const source = createConfinedAasFileReader({ rootDir, ...(fileSystem ? { fileSystem } : {}) });
  const verified = createVerifiableAasDocumentSource({
    catalog: OFFICIAL_AAS_CATALOG,
    source,
    archive,
    sourceId: 'acsm-cps-defs-official-aas',
  });
  return Object.freeze({
    sourceVersion: verified.sourceVersion,
    async resolve(reference = {}, options = {}) {
      let selected = null;
      if (reference.referenceId) {
        selected = OFFICIAL_AAS_CATALOG[reference.referenceId];
        if (!selected) {
          const error = new Error('AAS reference is not an active or historical authorized reference.');
          error.code = 'AAS_REFERENCE_NOT_AUTHORIZED';
          throw error;
        }
        if (reference.contentHash && String(reference.contentHash).toLowerCase() !== selected.contentHash) {
          const error = new Error('Frozen AAS hash conflicts with the selected official reference.');
          error.code = 'AAS_EXPECTED_HASH_MISMATCH';
          throw error;
        }
      } else {
        selected = resolveOfficialAasReferenceByHash(reference);
      }
      return verified.resolve({ ...reference, referenceId: selected.referenceId, contentHash: selected.contentHash }, options);
    },
  });
}
