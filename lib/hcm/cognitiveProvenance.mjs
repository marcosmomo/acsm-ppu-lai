export const COGNITIVE_PROVENANCE_CLASSES = Object.freeze([
  'PHYSICAL',
  'SYNTHETIC',
  'INFERRED',
  'HUMAN',
  'UNKNOWN',
]);
export const LOCAL_HCM_CPS_IDS = Object.freeze(['cpslai1', 'cpslai2', 'cpslai3']);
const localHcmCpsIds = new Set(LOCAL_HCM_CPS_IDS);

export const isLocalHcmCpsId = (value) => localHcmCpsIds.has(String(value || '').trim().toLowerCase());

const allowed = new Set(COGNITIVE_PROVENANCE_CLASSES);
const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');
const objectOrEmpty = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const compact = (value) =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== ''));
const finite = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const isoTimestamp = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const numeric = Number(value);
  const parsed = Number.isFinite(numeric) ? numeric : Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};
const upper = (value) => String(value || '').trim().toUpperCase();

const classify = (input, fallback = 'UNKNOWN') => {
  const source = objectOrEmpty(input);
  const evidence = objectOrEmpty(source.evidence);
  const explicit = upper(firstPresent(source.classification, source.evidenceClass, source.originClass));
  if (allowed.has(explicit)) return explicit;

  if (
    source.humanAuthored === true ||
    upper(source.decisionType) === 'HUMAN' ||
    upper(source.contributionType) === 'HUMAN'
  ) return 'HUMAN';

  const originText = upper(firstPresent(source.origin, source.source, source.producer));
  if (
    source.syntheticDataUsed === true ||
    upper(source.indicatorClass) === 'SYNTHETIC' ||
    /(^|[_\s-])(SYNTHETIC|EMULATOR|SIMULATION|DEMO)([_\s-]|$)/.test(originText)
  ) return 'SYNTHETIC';

  const evidenceStatus = upper(firstPresent(source.evidenceStatus, evidence.evidenceStatus));
  if (
    source.physicalValidated === true ||
    evidence.physicalValidated === true ||
    evidenceStatus.includes('PHYSICALLY_VALIDATED') ||
    evidenceStatus.includes('PHYSICAL_EVIDENCE_VERIFIED')
  ) return 'PHYSICAL';

  if (source.derived === true || source.algorithm || source.model || source.method) return 'INFERRED';
  return allowed.has(upper(fallback)) ? upper(fallback) : 'UNKNOWN';
};

export const normalizeCognitiveProvenance = (input = {}, options = {}) => {
  const source = objectOrEmpty(input);
  return compact({
    classification: classify(source, options.defaultClassification),
    origin: firstPresent(source.origin, source.source, source.producer, options.origin),
    timestamp: isoTimestamp(firstPresent(source.timestamp, source.ts, source.generatedAt, source.lastUpdate, options.timestamp)),
    reference: firstPresent(source.reference, source.referenceId, source.modelVersion, options.reference),
    confidence: finite(firstPresent(source.confidence, options.confidence)),
    evidenceReferences: firstPresent(source.evidenceReferences, source.references, options.evidenceReferences),
  });
};

export const buildLocalCognitiveProvenance = (payload = {}, { cpsId = 'cpslai1' } = {}) => {
  const normalizedCpsId = String(cpsId || '').trim().toLowerCase();
  if (!isLocalHcmCpsId(normalizedCpsId)) {
    throw new Error(`Unsupported local HCM cpsId: ${cpsId || 'NOT_AVAILABLE'}.`);
  }
  const sourceMetadata = objectOrEmpty(payload.sourceMetadata);
  const input = firstPresent(
    sourceMetadata.latestOeeProvenance,
    payload.evidence?.provenance,
    payload.provenance,
    payload.evidence
  );
  const evidence = normalizeCognitiveProvenance(input || {}, {
    origin: sourceMetadata.source,
    timestamp: payload.timestamp || payload.lastUpdate,
  });
  const evidenceReferences = [evidence];
  const derived = (kind, confidence) => normalizeCognitiveProvenance({
    classification: 'INFERRED',
    origin: sourceMetadata.source || `${normalizedCpsId}-cognitive-layer`,
    timestamp: payload.timestamp || payload.lastUpdate,
    reference: payload.modelVersion,
    confidence,
    evidenceReferences,
    derived: true,
    producer: kind,
  });

  return {
    evidence,
    learning: derived('learning', payload.learning?.confidence),
    reasoning: derived('reasoning', payload.reasoning?.confidence ?? payload.learning?.confidence),
    prediction: derived('prediction', payload.prediction?.confidence),
    recommendation: derived(
      'recommendation',
      payload.recommendation?.confidence ?? payload.reasoning?.confidence ?? payload.learning?.confidence
    ),
  };
};

// Compatibility wrapper retained for the validated CPS-LAI-01 cognitive path.
export const buildCpsLai1CognitiveProvenance = (payload = {}) =>
  buildLocalCognitiveProvenance(payload, { cpsId: 'cpslai1' });

export const buildHumanProvenance = ({ origin, timestamp, reference, confidence } = {}) =>
  normalizeCognitiveProvenance({
    classification: 'HUMAN',
    origin,
    timestamp,
    reference,
    confidence,
    humanAuthored: true,
  });

export const resolveHumanContributor = ({ authenticatedIdentity, declaredIdentity } = {}) => {
  const authenticated = objectOrEmpty(authenticatedIdentity);
  const subject = String(authenticated.subject || '').trim();
  const authenticationId = String(authenticated.authenticationId || '').trim();
  if (
    authenticated.verifiedByServer === true &&
    authenticated.source === 'SERVER_SESSION' &&
    subject &&
    authenticationId
  ) {
    return {
      subject,
      authenticationId,
      identitySource: 'SERVER_SESSION',
      trust: 'AUTHENTICATED',
      authenticated: true,
    };
  }

  const declared = String(declaredIdentity || '').trim();
  if (declared) {
    return {
      subject: declared,
      identitySource: 'DECLARED_CLIENT',
      trust: 'DECLARED',
      authenticated: false,
    };
  }

  return {
    identitySource: 'NONE',
    trust: 'UNATTRIBUTED',
    authenticated: false,
  };
};
