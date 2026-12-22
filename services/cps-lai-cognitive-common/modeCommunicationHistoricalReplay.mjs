import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';

export const EXECUTION_MODE = 'HISTORICAL_REPLAY';
export const REPLAY_KIND = 'MODE_AND_COMMUNICATION_HISTORICAL_REPLAY_V1';
export const LIMITATIONS = Object.freeze([
  'PRODUCTIVE_SEQUENCE_NOT_AVAILABLE', 'PRODUCTIVE_CYCLE_DURATION_NOT_AVAILABLE',
  'PRODUCTIVE_HEALTH_NOT_EVALUATED', 'PHYSICAL_PREDICTION_NOT_AVAILABLE',
  'ACTUAL_PRODUCT_QUALITY_NOT_EVALUATED',
]);
export const CPS_REPLAY_PROFILES = Object.freeze({
  cpslai2: Object.freeze({
    cpsId: 'cpslai2', database: 'cpslai2_db', envPath: 'services/cps-lai-02-mongodb/.env.local',
    from: '2026-12-16T20:49:53.641Z', to: '2026-12-16T21:30:26.023Z', expectedRecords: 2418,
    markers: Object.freeze(['GCT_0', 'sys_man', 'sys_sup', 'sys_man2']), cadenceMs: 1000,
  }),
  cpslai3: Object.freeze({
    cpsId: 'cpslai3', database: 'cpslai3_db', envPath: 'services/cps-lai-03-mongodb/.env.local',
    from: '2026-12-16T20:50:13.766Z', to: '2026-12-16T21:30:30.774Z', expectedRecords: 1205,
    markers: Object.freeze(['GCT_0', 'sys_man', 'sys_sup', 'sys_man2']), cadenceMs: 2000,
  }),
});

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const iso = (value) => new Date(value).toISOString();
const ms = (value) => value instanceof Date ? value.getTime() : Date.parse(String(value || ''));
const clone = (value) => structuredClone(value);
const parseEnv = (text) => Object.fromEntries(text.split(/\r?\n/).flatMap((line) => {
  const match = line.match(/^([^#=]+)=(.*)$/);
  return match ? [[match[1].trim(), match[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
}));
const endStream = (stream) => new Promise((resolvePromise, reject) => {
  stream.once('error', reject); stream.end(resolvePromise);
});

export function effectiveAvailability(record) {
  const source = ms(record.sourceTimestamp); const received = ms(record.receivedAt);
  if (!Number.isFinite(source)) throw new Error('Qualified evidence requires sourceTimestamp.');
  return new Date(Math.max(source, Number.isFinite(received) ? received : source)).toISOString();
}

export function compareEvidence(left, right) {
  return ms(effectiveAvailability(left)) - ms(effectiveAvailability(right)) ||
    ms(left.sourceTimestamp) - ms(right.sourceTimestamp) ||
    String(left.recordId || '').localeCompare(String(right.recordId || ''));
}

export function qualifyPhysicalSnapshot(record, profile) {
  const reasons = [];
  if (record?.cpsId !== profile.cpsId) reasons.push('CPS_ID_MISMATCH');
  if (record?.recordType !== 'data' || record?.topic !== `${profile.cpsId}/data`) reasons.push('UNSUPPORTED_RECORD_TYPE');
  if (record?.payload?.source !== 'OPC_UA') reasons.push('NON_PHYSICAL_SOURCE');
  if (record?.payload?.evidenceOrigin || record?.payload?.physicalValidation === false || /SYNTHETIC|DEMO/i.test(JSON.stringify(record?.payload?.provenance || {}))) reasons.push('INCOMPATIBLE_PROVENANCE');
  const selected = {};
  for (const marker of profile.markers) {
    const sample = record?.payload?.data?.[marker];
    const semantic = marker === 'GCT_0' ? 'PHYSICALLY_VALIDATED_INIT_MARKER' : 'PHYSICALLY_VALIDATED_MODE_MARKER';
    if (!sample || typeof sample.value !== 'boolean' || !/^Good/i.test(String(sample.statusCode || sample.quality || '')) || sample.valid !== true || sample.stale === true || sample.semanticMappingStatus !== semantic) {
      reasons.push(`UNQUALIFIED_MARKER:${marker}`); continue;
    }
    selected[marker] = clone(sample);
  }
  return { accepted: reasons.length === 0, reasons, selectedMarkers: selected };
}

function normalizedEvidence(record, profile, selectedMarkers) {
  const availability = effectiveAvailability(record);
  const originalHash = sha256(JSON.stringify(record));
  return {
    schemaVersion: '1.0', replayKind: REPLAY_KIND, executionMode: EXECUTION_MODE,
    cpsId: profile.cpsId, recordId: record.recordId, topic: record.topic,
    sourceTimestamp: iso(record.sourceTimestamp), receivedAt: record.receivedAt ? iso(record.receivedAt) : null,
    effectiveAvailability: availability, originalRecordSha256: originalHash,
    payload: {
      cpsId: profile.cpsId, source: 'OPC_UA', timestamp: iso(record.payload?.timestamp || record.sourceTimestamp),
      publishedAt: record.payload?.publishedAt ? iso(record.payload.publishedAt) : null,
      data: selectedMarkers, derived: clone(record.payload?.derived || null),
    },
    provenance: { classification: 'LIVE_PHYSICAL', modality: EXECUTION_MODE, original: clone(record.provenance || {}), database: profile.database, collection: 'operational_records' },
  };
}

async function loadMongoClient() {
  return (await import('../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js')).MongoClient;
}

export async function freezeQualifiedEvidence({ profile, outputPath, maxRecords = null }) {
  const MongoClient = await loadMongoClient();
  const env = parseEnv(await readFile(resolve(profile.envPath), 'utf8'));
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
  await mkdir(dirname(outputPath), { recursive: true });
  const output = createWriteStream(outputPath, { encoding: 'utf8', flags: 'wx' });
  const digest = createHash('sha256'); let selected = 0; let examined = 0; const exclusions = {};
  let first = null; let last = null;
  const client = new MongoClient(env.MONGODB_URI, { appName: `${profile.cpsId}-mode-replay-read-only`, retryWrites: false, serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const pipeline = [
      { $match: { cpsId: profile.cpsId, recordType: 'data', topic: `${profile.cpsId}/data`, 'payload.source': 'OPC_UA', sourceTimestamp: { $gte: new Date(profile.from), $lt: new Date(profile.to) } } },
      { $set: { _availableAt: { $cond: [{ $gt: ['$receivedAt', '$sourceTimestamp'] }, '$receivedAt', '$sourceTimestamp'] } } },
      { $sort: { _availableAt: 1, sourceTimestamp: 1, recordId: 1 } }, { $unset: ['_id', '_availableAt'] },
    ];
    const cursor = client.db(profile.database).collection('operational_records').aggregate(pipeline, { batchSize: 500 });
    for await (const record of cursor) {
      examined += 1; const qualification = qualifyPhysicalSnapshot(record, profile);
      if (!qualification.accepted) { for (const reason of qualification.reasons) exclusions[reason] = (exclusions[reason] || 0) + 1; continue; }
      const evidence = normalizedEvidence(record, profile, qualification.selectedMarkers);
      const line = `${JSON.stringify(evidence)}\n`; if (!output.write(line)) await new Promise((resolvePromise) => output.once('drain', resolvePromise));
      digest.update(line); selected += 1; first ||= evidence.effectiveAvailability; last = evidence.effectiveAvailability;
      if (Number.isInteger(maxRecords) && maxRecords > 0 && selected >= maxRecords) break;
    }
    await endStream(output);
    return { examined, selected, exclusions, evidenceSha256: digest.digest('hex'), availabilityRange: { from: first, to: last } };
  } catch (error) { output.destroy(); throw error; } finally { await client.close().catch(() => {}); }
}

async function *readJsonl(path) {
  for await (const line of createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })) if (line.trim()) yield JSON.parse(line);
}

export function deriveMode(evidence, profile) {
  const data = evidence.payload.data; const init = data.GCT_0?.value;
  const active = [['MANUAL', data.sys_man?.value], ['AUTOMATIC', data.sys_sup?.value], ['STEP_BY_STEP', data.sys_man2?.value]].filter(([, value]) => value === true);
  if (init === true && active.length === 0) return { mode: 'INIT', rationale: 'VALIDATED_INIT_MARKER_ACTIVE' };
  if (init === true && active.length) return { mode: 'UNKNOWN', rationale: 'INIT_MARKER_CONFLICT' };
  if (active.length === 1) return { mode: active[0][0], rationale: `EXCLUSIVE_${active[0][0]}_MARKER` };
  return { mode: 'UNKNOWN', rationale: active.length ? 'NON_EXCLUSIVE_MODE_MARKERS' : 'NO_ACTIVE_MODE_MARKER', profile: profile.cpsId };
}

const percentile = (values, proportion) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor((values.length - 1) * proportion))] : null;
const increment = (bucket, key) => { bucket[key] = (bucket[key] || 0) + 1; };

export async function replayQualifiedEvidence({ profile, experimentId, evidencePath, outputDir, freshnessMs = profile.cadenceMs * 3, now = () => new Date().toISOString() }) {
  await mkdir(outputDir, { recursive: true });
  const resultsPath = resolve(outputDir, 'results.jsonl'); const output = createWriteStream(resultsPath, { encoding: 'utf8', flags: 'wx' }); const digest = createHash('sha256');
  const fingerprints = new Set(); const modes = {}; const transitions = {}; const intervals = []; const gaps = []; const modePeriods = [];
  let processed = 0; let duplicates = 0; let late = 0; let previous = null; let currentPeriod = null; let watermark = null;
  const append = async (value) => { const line = `${JSON.stringify(value)}\n`; if (!output.write(line)) await new Promise((resolvePromise) => output.once('drain', resolvePromise)); digest.update(line); };
  try {
    for await (const evidence of readJsonl(evidencePath)) {
      if (evidence.cpsId !== profile.cpsId || evidence.provenance?.classification !== 'LIVE_PHYSICAL') throw new Error('Evidence snapshot contains incompatible identity or provenance.');
      const at = evidence.effectiveAvailability; const atMs = ms(at); const fingerprint = sha256(JSON.stringify([evidence.recordId, evidence.originalRecordSha256]));
      if (fingerprints.has(fingerprint)) { duplicates += 1; continue; } fingerprints.add(fingerprint);
      if (watermark && atMs < ms(watermark)) { late += 1; throw new Error('Evidence is not ordered by effective availability.'); }
      const mode = deriveMode(evidence, profile); increment(modes, mode.mode);
      let reasoningState = mode.mode === 'UNKNOWN' ? 'OPERATIONAL_STATE_UNDETERMINED' : 'OPERATIONAL_MODE_OBSERVED';
      let recommendation = { state: 'INFORMATIVE', action: 'CONTINUE_EVIDENCE_ACQUISITION', operationalAuthorization: 'NOT_AUTHORIZED', execution: 'NOT_EXECUTED' };
      let interval = null;
      if (previous) {
        const intervalMs = atMs - ms(previous.at); interval = { from: previous.at, to: at, intervalMs, classification: intervalMs > freshnessMs ? 'NO_ACQUISITION_GAP' : 'CONTINUOUS_ACQUISITION', retrospective: true };
        intervals.push(intervalMs);
        if (intervalMs > freshnessMs) {
          gaps.push({ ...interval, communicationClassification: 'COMMUNICATION_LOST', cause: 'NOT_DETERMINED', freshnessThresholdMs: freshnessMs });
          reasoningState = 'COMMUNICATION_LOST'; recommendation = { state: 'INFORMATIVE', action: 'VERIFY_CONNECTIVITY', rationale: 'A retrospective acquisition gap exceeded the freshness rule; physical cause is not determined.', operationalAuthorization: 'NOT_AUTHORIZED', execution: 'NOT_EXECUTED' };
        }
        if (previous.mode !== mode.mode) increment(transitions, `${previous.mode}->${mode.mode}`);
      }
      if (!currentPeriod || currentPeriod.mode !== mode.mode) {
        if (currentPeriod) modePeriods.push({ ...currentPeriod, to: at, observableSpanMs: atMs - ms(currentPeriod.from), durationSemantics: 'SPAN_BETWEEN_OBSERVATIONS_NOT_PRODUCTION_DURATION' });
        currentPeriod = { mode: mode.mode, from: at, observations: 0 };
      }
      currentPeriod.observations += 1; processed += 1; watermark = at;
      const result = {
        schemaVersion: '1.0', replayKind: REPLAY_KIND, executionMode: EXECUTION_MODE, experimentId, cpsId: profile.cpsId,
        experimentalTime: at, replayWatermark: watermark, evidenceReference: { recordId: evidence.recordId, originalRecordSha256: evidence.originalRecordSha256 },
        learning: { state: 'MODE_REFERENCE_UPDATED', observedMode: mode.mode, observationCount: modes[mode.mode], productiveInterpretation: 'NOT_AVAILABLE' },
        reasoning: { state: reasoningState, observedMode: mode.mode, rationale: mode.rationale, interval, cause: reasoningState === 'COMMUNICATION_LOST' ? 'NOT_DETERMINED' : null },
        prediction: { state: 'NOT_AVAILABLE', reason: 'PHYSICAL_PREDICTION_NOT_AVAILABLE' }, recommendation,
        limitations: LIMITATIONS,
      };
      await append(result); previous = { at, mode: mode.mode };
    }
    if (currentPeriod) modePeriods.push({ ...currentPeriod, to: watermark, observableSpanMs: ms(watermark) - ms(currentPeriod.from), durationSemantics: 'SPAN_BETWEEN_OBSERVATIONS_NOT_PRODUCTION_DURATION' });
    await endStream(output);
    const checkpoint = {
      format: 'ACSM_MODE_COMMUNICATION_REPLAY_CHECKPOINT_V1', experimentId, cpsId: profile.cpsId, executionMode: EXECUTION_MODE,
      replayWatermark: watermark, processed, fingerprints: [...fingerprints], learnedReferences: { modeObservationCounts: modes, transitions, nominalCadenceMs: percentile(intervals.filter((value) => value > 0), 0.5), freshnessMs },
    };
    checkpoint.checksum = sha256(JSON.stringify(checkpoint));
    await writeFile(resolve(outputDir, 'checkpoint.json'), `${JSON.stringify(checkpoint, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    const report = {
      experimentId, cpsId: profile.cpsId, replayKind: REPLAY_KIND, executionMode: EXECUTION_MODE, completedAt: now(),
      evidence: { processed, duplicates, late, provenance: 'LIVE_PHYSICAL', variables: profile.markers },
      learning: { modeObservationCounts: modes, transitions, modePeriods, durationSemantics: 'Observation spans are not productive cycle durations.' },
      communication: { freshnessMs, nominalIntervalMs: percentile(intervals.filter((value) => value > 0), 0.5), p95IntervalMs: percentile(intervals.filter((value) => value > 0), 0.95), maximumIntervalMs: intervals.length ? Math.max(...intervals) : null, gaps },
      reasoning: { supportedStates: ['OPERATIONAL_MODE_OBSERVED', 'OPERATIONAL_STATE_UNDETERMINED', 'NO_ACQUISITION_GAP', 'COMMUNICATION_LOST'], physicalCauseInferred: false },
      recommendation: { allowedActions: ['VERIFY_CONNECTIVITY', 'CONTINUE_EVIDENCE_ACQUISITION'], operationalAuthorization: 'NOT_AUTHORIZED', execution: 'NOT_EXECUTED' },
      prediction: { state: 'NOT_AVAILABLE' }, limitations: LIMITATIONS,
      artifacts: { evidence: evidencePath, results: resultsPath, checkpoint: resolve(outputDir, 'checkpoint.json'), resultsSha256: digest.digest('hex') },
    };
    await writeFile(resolve(outputDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    return report;
  } catch (error) { output.destroy(); throw error; }
}

export async function runModeCommunicationReplay({ cpsId, outputDir, maxRecords = null, experimentId = null, now } = {}) {
  const profile = CPS_REPLAY_PROFILES[String(cpsId || '').toLowerCase()];
  if (!profile) throw new Error(`Unsupported CPS replay profile: ${cpsId}`);
  const id = experimentId || `mode-communication-historical-replay-v1-${profile.cpsId}`;
  const directory = resolve(outputDir || `services/cps-lai-cognitive-common/experiments/${id}`);
  await mkdir(directory, { recursive: false });
  const evidencePath = resolve(directory, 'evidence.jsonl');
  const selection = await freezeQualifiedEvidence({ profile, outputPath: evidencePath, maxRecords: Number.isInteger(maxRecords) ? maxRecords : null });
  const manifest = {
    schemaVersion: '1.0', experimentId: id, cpsId: profile.cpsId, replayKind: REPLAY_KIND, executionMode: EXECUTION_MODE,
    createdAt: (now || (() => new Date().toISOString()))(), source: { database: profile.database, collection: 'operational_records', access: 'READ_ONLY' },
    selection: { fromInclusive: profile.from, toExclusive: profile.to, recordType: 'data', topic: `${profile.cpsId}/data`, payloadSource: 'OPC_UA', requiredMarkers: profile.markers, maxRecords },
    exclusions: ['SYNTHETIC_OEE', 'SYNTHETIC_HEALTH', 'DEMONSTRATIVE_COGNITION', 'INCOMPATIBLE_PROVENANCE', 'SEMANTICALLY_UNCONFIRMED_VARIABLES'],
    ordering: ['effectiveAvailability=max(sourceTimestamp,receivedAt)', 'sourceTimestamp', 'recordId'], selectionResult: selection,
    evidenceFile: evidencePath, evidenceSha256: selection.evidenceSha256,
    safety: { originalMongoModified: false, mqttPublished: false, opcUaAccessed: false, operationalCheckpointModified: false, hcmModified: false, governanceModified: false, ppuModified: false, dataSpacePublished: false },
    limitations: LIMITATIONS,
  };
  await writeFile(resolve(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  const report = await replayQualifiedEvidence({ profile, experimentId: id, evidencePath, outputDir: directory, now });
  return { outputDir: directory, manifest, report };
}

export function buildComparison(left, right) {
  return {
    schemaVersion: '1.0', comparison: 'MODE_AND_COMMUNICATION_HISTORICAL_REPLAY_V1', generatedAt: new Date().toISOString(),
    isolation: { combinedModel: false, combinedStatistics: false, individualCpsResults: true },
    cps: [left, right].map((report) => ({ cpsId: report.cpsId, processed: report.evidence.processed, modes: report.learning.modeObservationCounts, transitions: report.learning.transitions, nominalIntervalMs: report.communication.nominalIntervalMs, gaps: report.communication.gaps.length })),
    commonLimitations: LIMITATIONS,
  };
}
