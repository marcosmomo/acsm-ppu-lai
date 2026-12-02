import { createHash, randomUUID } from 'node:crypto';
import { CPSLAI2_OFFICIAL_AAS_REFERENCE } from '../../../lib/evolution/officialAasCatalog.mjs';

export const N2_POLICY = Object.freeze({
  provider: 'cpslai2',
  consumer: 'cpslai3',
  resourceId: 'cognitive',
  consumerStation: 'Sorting Station',
  // These labels are emitted by the shared local cognitive service used by CPS-LAI-02 and CPS-LAI-03.
  sharedMetricNames: Object.freeze(['availability', 'performance', 'quality', 'oee']),
});

export const CLASSIFICATIONS = Object.freeze([
  'ACCEPTED_AS_CONTEXT',
  'COMPLEMENTARY_EVIDENCE',
  'REJECTED',
  'INSUFFICIENT_INFORMATION',
]);

const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' ? value.trim() : '';
const iso = (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const timestamp = Date.parse(String(value));
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
};
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (!object(value)) return JSON.stringify(value);
  return `{${Object.keys(value).filter((key) => !['_id', 'recordedAt', 'receivedAt', 'dataSpace'].includes(key)).sort()
    .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
};
const hash = (value) => createHash('sha256').update(stable(value)).digest('hex');
const truncate = (value, length = 240) => {
  const safe = text(value)
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:dsp_m2m_[A-Za-z0-9]+|sk-[A-Za-z0-9_-]{12,})\b/g, '[REDACTED]')
    .replace(/((?:token|secret|api[_-]?key)\s*[:=]\s*)\S+/gi, '$1[REDACTED]');
  return safe.slice(0, length) || null;
};
const sourceEnvelope = (input) => input?.source && object(input.source) ? input.source : {};
const recordsFrom = (input) => {
  const payload = object(input) && Object.hasOwn(input, 'payload') ? input.payload : input;
  const find = (value) => {
    if (Array.isArray(value)) return value;
    if (!object(value)) return null;
    for (const key of ['records', 'items', 'results', 'knowledge']) if (Array.isArray(value[key])) return value[key];
    if (Array.isArray(value.data)) return value.data;
    if (object(value.data)) return find(value.data);
    if (text(value.cpsId) && object(value.learning)) return [value];
    return null;
  };
  return find(payload);
};
const payloadOf = (record) => object(record?.originalPayload) ? record.originalPayload
  : object(record?.payload) ? record.payload : record;
const recordIdOf = (record, payload, digest) => text(record?.knowledgeId || record?.recordId || record?.id || payload?.knowledgeId || payload?.id)
  ? (/\b(?:dsp_m2m_|bearer\s|secret\s*[:=]|api[_-]?key\s*[:=])/i.test(text(record?.knowledgeId || record?.recordId || record?.id || payload?.knowledgeId || payload?.id))
    ? `sha256:${digest}` : text(record?.knowledgeId || record?.recordId || record?.id || payload?.knowledgeId || payload?.id))
  : `sha256:${digest}`;
const originOf = (payload) => text(payload?.sourceMetadata?.source || payload?.provenance?.origin ||
  payload?.learning?.provenance?.origin || payload?.sourceMetadata?.latestOeeProvenance?.origin);
const originalTimestampOf = (record, payload) => record?.generatedAt || payload?.timestamp || payload?.generatedAt || record?.recordedAt || null;
const metricNamesOf = (payload) => object(payload?.learning?.metrics)
  ? Object.keys(payload.learning.metrics).filter((metric) => N2_POLICY.sharedMetricNames.includes(metric)) : [];
const finiteMetricNamesOf = (payload, metricNames) => metricNames.filter((name) => {
  const metric = payload.learning.metrics[name];
  const current = typeof metric === 'number' ? metric : metric?.current;
  return (typeof current === 'number' && Number.isFinite(current)) ||
    (typeof current === 'string' && current.trim() !== '' && Number.isFinite(Number(current)));
});
const referencesOf = (payload) => {
  const references = payload?.evidence?.references || payload?.learning?.provenance?.evidenceReferences || [];
  const safeReferences = Array.isArray(references) ? references.slice(0, 20).map((reference) => ({
    reference: truncate(reference?.reference || reference?.id),
    timestamp: iso(reference?.timestamp),
    classification: truncate(reference?.classification, 48),
    source: truncate(reference?.source, 120),
  })).filter((reference) => Object.values(reference).some(Boolean)) : [];
  const dataSpaceReference = text(payload?.dataSpace?.resourceId || payload?.dataSpace?.contentHash);
  if (dataSpaceReference) safeReferences.push({ reference: truncate(dataSpaceReference) });
  return safeReferences;
};
const counts = (items) => Object.fromEntries(CLASSIFICATIONS.map((classification) => [classification,
  items.filter((item) => item.classification === classification).length]));

function evidenceMatchesCapture(input, n1Evidence) {
  const source = sourceEnvelope(input);
  return object(n1Evidence) && n1Evidence.outcome === 'success' && n1Evidence.captureStatus === 'saved' &&
    n1Evidence.deliveredToSidecar === true && n1Evidence.readHttpStatus === 200 &&
    text(n1Evidence.executionId) !== '' && text(n1Evidence.federationId) !== '' &&
    text(n1Evidence.consumer) === N2_POLICY.consumer && text(n1Evidence.provider) === N2_POLICY.provider &&
    text(n1Evidence.resourceId) === N2_POLICY.resourceId && text(n1Evidence.assetId) === text(source.assetId) &&
    text(n1Evidence.contractRef) !== '' && text(n1Evidence.contractRef) === text(source.contractRef);
}

function validateManifest(input, { n1Evidence, stationEvidence } = {}) {
  const source = sourceEnvelope(input);
  if (text(source.provider) !== N2_POLICY.provider || text(source.consumer) !== N2_POLICY.consumer ||
      text(source.resourceId) !== N2_POLICY.resourceId || !text(source.assetId) || !text(source.contractRef) ||
      !evidenceMatchesCapture(input, n1Evidence)) {
    const error = new Error('Input provenance does not exactly match a successful N1 capture evidence record.');
    error.code = 'INPUT_PROVENANCE_MISMATCH';
    throw error;
  }
  const stationIsVerified = object(stationEvidence) && stationEvidence.provider === N2_POLICY.provider &&
    stationEvidence.cpsId === CPSLAI2_OFFICIAL_AAS_REFERENCE.cpsId && stationEvidence.station === 'Joining Station' &&
    stationEvidence.referenceId === CPSLAI2_OFFICIAL_AAS_REFERENCE.referenceId &&
    stationEvidence.contentHash === CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash &&
    stationEvidence.aasId === CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId &&
    stationEvidence.globalAssetId === CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId;
  const records = recordsFrom(input);
  if (!records) {
    const error = new Error('Input must contain a records array with the captured cognitive resource content.');
    error.code = 'COGNITIVE_RECORDS_MISSING';
    throw error;
  }
  return { source, records, n1Evidence, stationEvidence: stationIsVerified ? stationEvidence : null };
}

function reason(code, detail) { return { code, detail }; }

function classifyOne({ record, source, n1Evidence, stationEvidence, nowMs, localMetricNames, duplicateIds, conflictingIds }) {
  const payload = payloadOf(record);
  const digest = hash(payload);
  const recordId = recordIdOf(record, payload, digest);
  const rawTimestamp = originalTimestampOf(record, payload);
  const sourceTimestamp = iso(rawTimestamp);
  const ingestedAt = new Date(nowMs).toISOString();
  const origin = originOf(payload);
  const declaredStation = text(payload?.station) || null;
  const identifiedStation = stationEvidence?.station || null;
  const effectiveStation = declaredStation || identifiedStation;
  const metrics = metricNamesOf(payload);
  const finiteMetrics = finiteMetricNamesOf(payload, metrics);
  const reasons = [];
  let classification = 'INSUFFICIENT_INFORMATION';
  if (!declaredStation && identifiedStation) {
    reasons.push(reason('SOURCE_STATION_IDENTIFIED_BY_OFFICIAL_AAS', 'The source record omits station; station is identified through its cpslai2 provider identity and the hash-verified official AAS.'));
  }

  if (!object(payload)) {
    reasons.push(reason('INVALID_RECORD_STRUCTURE', 'The cognitive record is not a JSON object.'));
    classification = 'REJECTED';
  } else if (text(payload.cpsId).toLowerCase() !== N2_POLICY.provider) {
    reasons.push(reason('PROVIDER_IDENTITY_MISMATCH', 'The record cpsId does not identify cpslai2.'));
    classification = 'REJECTED';
  } else if (declaredStation && identifiedStation && declaredStation !== identifiedStation) {
    reasons.push(reason('PROVIDER_STATION_MISMATCH', 'The record station does not match the known cpslai2 station.'));
    classification = 'REJECTED';
  } else if (conflictingIds.has(recordId)) {
    reasons.push(reason('CONTRADICTORY_RECORD_ID', 'The same source record identifier has conflicting cognitive content.'));
    classification = 'REJECTED';
  } else if (duplicateIds.has(`${recordId}:${digest}`)) {
    reasons.push(reason('DUPLICATE_RECORD', 'An identical source record was already examined in this input.'));
    classification = 'REJECTED';
  } else if (rawTimestamp === null || rawTimestamp === undefined || rawTimestamp === '') {
    reasons.push(reason('SOURCE_TIMESTAMP_MISSING', 'The source record has no origin timestamp.'));
  } else if (!sourceTimestamp) {
    reasons.push(reason('SOURCE_TIMESTAMP_INVALID', 'The origin timestamp is not parseable.'));
    classification = 'REJECTED';
  } else if (!origin) {
    reasons.push(reason('SOURCE_PROVENANCE_MISSING', 'The record has no declared cognitive origin.'));
  } else if (!origin.toLowerCase().includes(N2_POLICY.provider)) {
    reasons.push(reason('SOURCE_ORIGIN_MISMATCH', 'The declared cognitive origin does not identify cpslai2.'));
    classification = 'REJECTED';
  } else if (!effectiveStation) {
    reasons.push(reason('SOURCE_STATION_MISSING', 'The cognitive source station is not identified.'));
  } else if (!object(payload.learning) || !object(payload.reasoning) || !object(payload.prediction) || !object(payload.recommendation)) {
    reasons.push(reason('COGNITIVE_ENVELOPE_INCOMPLETE', 'One or more required cognitive envelope sections are absent.'));
  } else if (payload.learning.ready !== true || !finiteMetrics.length) {
    reasons.push(reason('COGNITIVE_EVIDENCE_INSUFFICIENT', 'The source does not report ready cognition with numeric shared OEE metrics.'));
  } else {
    const futureToleranceMs = 5 * 60 * 1000;
    if (Date.parse(sourceTimestamp) > nowMs + futureToleranceMs) {
      reasons.push(reason('SOURCE_TIMESTAMP_IN_FUTURE', 'The origin timestamp is beyond the allowed clock skew.'));
      classification = 'REJECTED';
    } else {
      const ageMs = nowMs - Date.parse(sourceTimestamp);
      if (ageMs > 365 * 24 * 60 * 60 * 1000) {
        reasons.push(reason('COGNITIVE_EVIDENCE_STALE', 'The origin timestamp is older than the one-year context window.'));
      } else {
      const targetStation = text(payload.functionalImpact?.targetStation || payload.relevance?.targetStation);
      const relatedStation = text(payload.relevance?.relatedStation || payload.functionalImpact?.relatedStation);
        if (targetStation && targetStation !== N2_POLICY.consumerStation) {
          reasons.push(reason('EXPLICIT_TARGET_MISMATCH', 'The record explicitly targets another station.'));
          classification = 'REJECTED';
        } else {
          const compatibleMetrics = finiteMetrics.filter((metric) => localMetricNames.includes(metric));
          if (!compatibleMetrics.length) {
            reasons.push(reason('NO_SHARED_SEMANTIC_IDENTIFIERS', 'No exact shared metric names were found; no process-variable mapping was inferred.'));
            classification = 'REJECTED';
          } else if (targetStation === N2_POLICY.consumerStation) {
            reasons.push(reason('EXPLICIT_SORTING_STATION_TARGET', 'The source explicitly targets Sorting Station and shares named cognitive metrics.'));
            classification = 'ACCEPTED_AS_CONTEXT';
          } else if (relatedStation === N2_POLICY.consumerStation) {
            reasons.push(reason('CROSS_STATION_COMPLEMENT', 'The source is from Joining Station; exact shared OEE metric labels support complementary evidence only.'));
            classification = 'COMPLEMENTARY_EVIDENCE';
          } else {
            reasons.push(reason('RELEVANCE_UNDETERMINED', 'No explicit target or relation to Sorting Station is present; shared metric names alone do not establish relevance.'));
          }
          reasons.push(reason('SHARED_METRIC_LABELS', `Exact metric labels: ${compatibleMetrics.join(', ')}.`));
        }
      }
    }
  }

  return {
    classification,
    reasons,
    provenance: {
      provider: N2_POLICY.provider,
      consumer: N2_POLICY.consumer,
      resourceId: N2_POLICY.resourceId,
      assetId: text(source.assetId) || null,
      contractRef: text(source.contractRef) || null,
      authenticatedFederatedOrigin: {
        providerSlug: text(n1Evidence?.provider) || null,
        participantId: null,
        participantIdCapturedInN1Evidence: false,
        federationId: text(n1Evidence?.federationId) || null,
        assetId: text(n1Evidence?.assetId) || null,
        contractRef: text(n1Evidence?.contractRef) || null,
        evidenceExecutionId: text(n1Evidence?.executionId) || null,
        method: 'SUCCESSFUL_N1_EVIDENCE_EXACT_MATCH',
      },
      declaredProducerOrigin: truncate(origin, 160),
      stationIdentification: stationEvidence ? {
        station: stationEvidence.station,
        method: 'PROVIDER_CPS_ID_MATCHED_TO_HASH_VERIFIED_OFFICIAL_AAS',
        referenceId: stationEvidence.referenceId,
        contentHash: stationEvidence.contentHash,
        aasId: stationEvidence.aasId,
        globalAssetId: stationEvidence.globalAssetId,
        declarationOnly: true,
      } : null,
      declaredStation,
      originalRecordId: truncate(recordId, 300),
      sourceTimestamp: sourceTimestamp || truncate(rawTimestamp, 120),
      ingestedAt,
      sourceClassification: 'FEDERATED_EXTERNAL',
      declaredCognitiveOrigin: truncate(origin, 160),
      cognitiveClassification: truncate(payload?.learning?.provenance?.classification || payload?.sourceMetadata?.latestOeeProvenance?.classification, 48),
      evidenceReferences: referencesOf(payload),
    },
    semanticSummary: {
      providerStation: truncate(effectiveStation, 80),
      recordType: truncate(payload?.recordType || payload?.type || 'cognitive-envelope', 80),
      schemaVersion: truncate(payload?.schemaVersion, 40),
      modelVersion: truncate(payload?.modelVersion, 120),
      sharedMetricNames: finiteMetrics.filter((name) => localMetricNames.includes(name)),
    },
    _recordDigest: digest,
  };
}

export function evaluateFederatedCognitiveInput(input, { localContext = null, n1Evidence, stationEvidence, now = Date.now, uuid = randomUUID } = {}) {
  const { source, records, n1Evidence: verifiedN1Evidence, stationEvidence: verifiedStationEvidence } = validateManifest(input, { n1Evidence, stationEvidence });
  const nowMs = now();
  const localMetricNames = Array.isArray(localContext?.sharedMetricNames)
    ? localContext.sharedMetricNames.filter((name) => N2_POLICY.sharedMetricNames.includes(name))
    : object(localContext?.learning?.metrics) ? Object.keys(localContext.learning.metrics).filter((name) => N2_POLICY.sharedMetricNames.includes(name))
      : [...N2_POLICY.sharedMetricNames];

  const sourceIds = records.map((record) => {
    const payload = payloadOf(record);
    return { record, payload, digest: hash(payload), id: recordIdOf(record, payload, hash(payload)) };
  });
  const groups = new Map();
  for (const entry of sourceIds) {
    if (!groups.has(entry.id)) groups.set(entry.id, []);
    groups.get(entry.id).push(entry);
  }
  const duplicateIds = new Set(); const conflictingIds = new Set();
  for (const [id, entries] of groups) {
    if (entries.length < 2) continue;
    if (new Set(entries.map((entry) => entry.digest)).size === 1) duplicateIds.add(`${id}:${entries[0].digest}`);
    else conflictingIds.add(id);
  }

  const evaluated = sourceIds.map(({ record }) => classifyOne({
    record, source, n1Evidence: verifiedN1Evidence, stationEvidence: verifiedStationEvidence,
    nowMs, localMetricNames, duplicateIds, conflictingIds,
  }));
  const countsByClass = counts(evaluated);
  const contextEvidence = evaluated.filter((item) => ['ACCEPTED_AS_CONTEXT', 'COMPLEMENTARY_EVIDENCE'].includes(item.classification))
    .map((item) => ({
      classification: item.classification,
      recordReference: item.provenance.originalRecordId,
      sourceTimestamp: item.provenance.sourceTimestamp,
      providerStation: item.semanticSummary.providerStation,
      recordType: item.semanticSummary.recordType,
      modelVersion: item.semanticSummary.modelVersion,
      sharedMetricNames: item.semanticSummary.sharedMetricNames,
    }));
  const report = {
    executionId: uuid(),
    startedAt: new Date(nowMs).toISOString(),
    finishedAt: new Date(now()).toISOString(),
    origin: {
      provider: N2_POLICY.provider,
      consumer: N2_POLICY.consumer,
      resourceId: N2_POLICY.resourceId,
      assetId: text(source.assetId) || null,
      contractRef: text(source.contractRef),
    },
    recordsExamined: evaluated.length,
    classificationCounts: countsByClass,
    records: evaluated.map(({ _recordDigest, ...item }) => item),
    enrichedContextSummary: {
      consumerStation: N2_POLICY.consumerStation,
      localContextPreservedInMemory: localContext !== null,
      sharedMetricNamesConsidered: localMetricNames,
      externalEvidenceIncludedByReference: contextEvidence.length,
      evidence: contextEvidence,
      summary: contextEvidence.length
        ? 'External cognitive evidence is represented by provenance references; cross-station records are complementary and no operating variables were mapped.'
        : 'No external cognitive record met the context inclusion criteria; local context remains unchanged.',
    },
    limitations: [
      'No HCM, database, model, CPS, or controller state was written.',
      'No industrial variables or ECLASS IRDIs were inferred or assigned.',
      'Cross-station evidence requires an explicit relation to Sorting Station; shared metric labels alone do not establish relevance.',
      'The prior N1 evidence did not persist the provider participantId; federated origin is traceable by the validated provider slug, federationId, assetId, and exact successful contract evidence.',
      'The official AAS identifies the declared station but does not independently prove physical station bindings.',
    ],
  };
  const experimentalContext = Object.freeze({
    station: N2_POLICY.consumerStation,
    localContext,
    externalEvidence: contextEvidence,
  });
  return { report, experimentalContext };
}

export function createMissingCaptureReport({ now = Date.now, uuid = randomUUID } = {}) {
  const timestamp = new Date(now()).toISOString();
  return {
    executionId: uuid(), startedAt: timestamp, finishedAt: timestamp,
    origin: { provider: N2_POLICY.provider, consumer: N2_POLICY.consumer, resourceId: N2_POLICY.resourceId,
      assetId: null, contractRef: null, captureCapturedAt: null },
    recordsExamined: 0,
    classificationCounts: Object.fromEntries(CLASSIFICATIONS.map((classification) => [classification, 0])),
    records: [], enrichedContextSummary: { consumerStation: N2_POLICY.consumerStation,
      localContextPreservedInMemory: false, sharedMetricNamesConsidered: [...N2_POLICY.sharedMetricNames],
      externalEvidenceIncludedByReference: 0, evidence: [],
      summary: 'No local capture was available; no cognitive records were evaluated.' },
    limitations: ['AUTHORIZED_N1_CAPTURE_MISSING: the N1 evidence file contains only a summary, not cognitive record content.'],
    outcome: 'BLOCKED_INPUT',
  };
}
