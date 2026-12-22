import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PhysicalLearningModel } from './physicalLearning.js';
import { PhysicalReasoningEngine } from './physicalReasoning.js';
import { PhysicalPredictionEngine } from './physicalPrediction.js';
import { PhysicalRecommendationEngine } from './physicalRecommendation.js';
import { writePhysicalLearningCheckpoint } from './checkpointStore.js';

export const EXECUTION_MODE = 'HISTORICAL_REPLAY';
export const DEFAULT_FROM = '2026-12-17T03:00:00.000Z';
export const DEFAULT_TO = '2026-12-19T03:00:00.000Z';
export const RECORD_TYPES = Object.freeze(['telemetry', 'operational_state', 'oee', 'health']);
export const TYPE_ORDER = Object.freeze({ telemetry: 0, operational_state: 1, oee: 2, health: 3 });

const iso = (value) => new Date(value).toISOString();
const clone = (value) => structuredClone(value);
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const topicFor = (record) => record.topic || ({ telemetry: 'cpslai1/data', operational_state: 'cpslai1/status', oee: 'cpslai1/oee', health: 'cpslai1/health' }[record.recordType]);
const timeMs = (value) => Date.parse(String(value || ''));

export function effectiveAvailability(record) {
  const source = timeMs(record.sourceTimestamp);
  const received = timeMs(record.receivedAt);
  if (!Number.isFinite(source)) throw new Error(`Record ${record.recordId || '<unknown>'} has an invalid sourceTimestamp.`);
  return new Date(Math.max(source, Number.isFinite(received) ? received : source)).toISOString();
}

export function compareReplayRecords(left, right) {
  return timeMs(effectiveAvailability(left)) - timeMs(effectiveAvailability(right)) ||
    timeMs(left.sourceTimestamp) - timeMs(right.sourceTimestamp) ||
    (TYPE_ORDER[left.recordType] ?? 99) - (TYPE_ORDER[right.recordType] ?? 99) ||
    String(left.recordId || '').localeCompare(String(right.recordId || ''));
}

export function experimentalMetadata({ experimentId, record, experimentalTime, replayedAt, replayWatermark }) {
  const original = clone(record.provenance || {});
  const originText = JSON.stringify([record.payload?.source, record.payload?.origin, record.evidence, original]).toUpperCase();
  return {
    executionMode: EXECUTION_MODE,
    experimentId,
    evidenceOrigin: originText.includes('SYNTHETIC') ? 'SYNTHETIC_TEST' : 'LIVE_PHYSICAL',
    sourceTimestamp: iso(record.sourceTimestamp),
    receivedAt: record.receivedAt ? iso(record.receivedAt) : null,
    experimentalTime: iso(experimentalTime),
    replayedAt: iso(replayedAt),
    replayWatermark: iso(replayWatermark),
    originalProvenance: original,
  };
}

function parseEnv(text) {
  return Object.fromEntries(text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^([^#=]+)=(.*)$/);
    return match ? [[match[1].trim(), match[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
  }));
}

async function loadMongoClient() {
  // MongoDB is owned by the persistence service; the replay only borrows its driver.
  return (await import('../cps-lai-01-mongodb/node_modules/mongodb/lib/index.js')).MongoClient;
}

async function endStream(stream) {
  await new Promise((resolvePromise, reject) => {
    stream.once('error', reject);
    stream.end(resolvePromise);
  });
}

export async function freezeMongoEvidence({ envPath, from, to, evidencePath, maxRecords = null }) {
  const MongoClient = await loadMongoClient();
  const env = parseEnv(await readFile(envPath, 'utf8'));
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required in the reader environment file.');
  const database = env.MONGODB_DATABASE || 'cpslai1_db';
  const client = new MongoClient(env.MONGODB_URI, {
    appName: 'cpslai1-historical-replay-read-only', retryWrites: false,
    connectTimeoutMS: 5000, serverSelectionTimeoutMS: 5000,
  });
  await mkdir(dirname(evidencePath), { recursive: true });
  const output = createWriteStream(evidencePath, { encoding: 'utf8', flags: 'wx' });
  const digest = createHash('sha256');
  const counts = Object.fromEntries(RECORD_TYPES.map((type) => [type, 0]));
  const provenance = new Map();
  let count = 0; let first = null; let last = null;
  try {
    await client.connect();
    const pipeline = [
      { $match: { cpsId: 'cpslai1', recordType: { $in: RECORD_TYPES }, sourceTimestamp: { $gte: new Date(from), $lt: new Date(to) } } },
      { $set: {
        _replayAvailableAt: { $cond: [{ $gt: ['$receivedAt', '$sourceTimestamp'] }, '$receivedAt', '$sourceTimestamp'] },
        _replayTypeOrder: { $switch: { branches: RECORD_TYPES.map((type, index) => ({ case: { $eq: ['$recordType', type] }, then: index })), default: 99 } },
      } },
      { $sort: { _replayAvailableAt: 1, sourceTimestamp: 1, _replayTypeOrder: 1, recordId: 1 } },
      { $unset: ['_id', '_replayAvailableAt', '_replayTypeOrder'] },
    ];
    if (Number.isInteger(maxRecords) && maxRecords > 0) pipeline.push({ $limit: maxRecords });
    const cursor = client.db(database).collection('operational_records').aggregate(pipeline, { allowDiskUse: true, batchSize: 500 });
    for await (const record of cursor) {
      const normalized = JSON.parse(JSON.stringify(record));
      const line = `${JSON.stringify(normalized)}\n`;
      if (!output.write(line)) await new Promise((resolvePromise) => output.once('drain', resolvePromise));
      digest.update(line);
      count += 1; counts[record.recordType] += 1;
      const availableAt = effectiveAvailability(record);
      first ||= availableAt; last = availableAt;
      const key = JSON.stringify({ source: record.provenance?.source ?? null, publisher: record.provenance?.publisher ?? null, payloadSource: record.payload?.source ?? null });
      provenance.set(key, (provenance.get(key) || 0) + 1);
    }
    await endStream(output);
    return {
      source: { database, collection: 'operational_records', access: 'READ_ONLY' },
      selection: { cpsId: 'cpslai1', fromInclusive: iso(from), toExclusive: iso(to), recordTypes: RECORD_TYPES, maxRecords },
      ordering: ['effectiveAvailability=max(sourceTimestamp,receivedAt)', 'sourceTimestamp', 'recordType:telemetry,status,oee,health', 'recordId'],
      evidenceFile: evidencePath, evidenceSha256: digest.digest('hex'), recordCount: count, counts,
      availabilityRange: { from: first, to: last },
      provenance: [...provenance].map(([key, records]) => ({ ...JSON.parse(key), records })),
    };
  } catch (error) {
    output.destroy();
    throw error;
  } finally {
    await client.close().catch(() => {});
  }
}

export async function *readEvidence(path) {
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) if (line.trim()) yield JSON.parse(line);
}

function periodTracker() {
  const open = new Map(); const periods = [];
  return {
    observe(kind, active, at) {
      if (active && !open.has(kind)) open.set(kind, at);
      if (!active && open.has(kind)) { periods.push({ kind, from: open.get(kind), to: at, durationMs: timeMs(at) - timeMs(open.get(kind)) }); open.delete(kind); }
    },
    finish(at) { for (const [kind, from] of open) periods.push({ kind, from, to: at, durationMs: timeMs(at) - timeMs(from), openAtEnd: true }); return periods; },
  };
}

function outputEvent(kind, result, metadata) { return { kind, ...metadata, result: clone(result) }; }

export async function replayEvidence({ experimentId, evidencePath, outputDir, now = () => new Date().toISOString(), parameters = {} }) {
  let clock = null; let watermark = null; let lastAvailability = null; let latestPrediction = null;
  const experimentalNow = () => clock || DEFAULT_FROM;
  const model = new PhysicalLearningModel({ createdAt: experimentalNow(), maxRecords: parameters.maxLearningRecords || 250000, now: experimentalNow });
  const reasoning = new PhysicalReasoningEngine({ minimumReferenceSamples: parameters.minimumReferenceSamples || 5, zScoreThreshold: parameters.zScoreThreshold || 2, communicationTimeoutMs: parameters.communicationTimeoutMs || 5000, now: experimentalNow });
  const prediction = new PhysicalPredictionEngine({ minimumCycleSamples: parameters.minimumCycleSamples || 5, windowSize: parameters.predictionWindowSize || 10, now: experimentalNow });
  const recommendation = new PhysicalRecommendationEngine({ now: experimentalNow });
  const eventsPath = resolve(outputDir, 'results.jsonl');
  const output = createWriteStream(eventsPath, { encoding: 'utf8', flags: 'wx' });
  const resultDigest = createHash('sha256');
  const counts = { processed: Object.fromEntries(RECORD_TYPES.map((type) => [type, 0])), accepted: Object.fromEntries(RECORD_TYPES.map((type) => [type, 0])), discarded: Object.fromEntries(RECORD_TYPES.map((type) => [type, 0])) };
  const states = { reasoning: {}, prediction: {}, recommendation: {}, actions: {} };
  const predictionRows = []; const issued = new Set(); const evaluated = new Set();
  const periods = periodTracker(); let humanReviews = 0; let finalPrediction = null; let finalRecommendation = null;
  const append = async (event) => { const line = `${JSON.stringify(event)}\n`; if (!output.write(line)) await new Promise((resolvePromise) => output.once('drain', resolvePromise)); resultDigest.update(line); };
  const countState = (bucket, value) => { if (value) bucket[value] = (bucket[value] || 0) + 1; };
  try {
    for await (const record of readEvidence(evidencePath)) {
      const availableAt = effectiveAvailability(record);
      if (lastAvailability && timeMs(availableAt) < timeMs(lastAvailability)) throw new Error('Evidence snapshot is not chronologically ordered.');
      clock = availableAt; watermark = !watermark || timeMs(record.sourceTimestamp) > timeMs(watermark) ? iso(record.sourceTimestamp) : watermark;
      const referenceModel = clone(model.envelope({ updateState: 'IDLE' }));
      // Prediction alone needs the prior record set. Avoid copying it for the
      // high-volume telemetry/status stream.
      const recordsBefore = ['oee', 'health'].includes(record.recordType)
        ? [...model.records.values()].map(clone)
        : null;
      const freshness = reasoning.evaluateFreshness(referenceModel);
      if (freshness) {
        const lostPrediction = prediction.markCommunicationLost(referenceModel);
        const lostRecommendation = recommendation.evaluate({ model: referenceModel, reasoning: freshness, prediction: lostPrediction });
        const meta = experimentalMetadata({ experimentId, record, experimentalTime: clock, replayedAt: now(), replayWatermark: watermark });
        await append(outputEvent('reasoning', freshness, meta)); await append(outputEvent('prediction', lostPrediction, meta));
        if (lostRecommendation) await append(outputEvent('recommendation', lostRecommendation, meta));
        countState(states.reasoning, freshness.reasoningState); countState(states.prediction, lostPrediction.predictionState); countState(states.recommendation, lostRecommendation?.recommendationState);
        countState(states.actions, lostRecommendation?.action);
        periods.observe('COMMUNICATION_LOST', true, clock);
        periods.observe('INACTIVE', false, clock);
      }
      const topic = topicFor(record); const payload = clone(record.payload || {});
      const previousReasoningState = reasoning.lastResult?.reasoningState || null;
      const recovery = reasoning.observeCommunication(topic, payload, referenceModel);
      const learning = model.ingest(topic, payload, record.sourceTimestamp);
      counts.processed[record.recordType] += 1; counts[learning.accepted ? 'accepted' : 'discarded'][record.recordType] += 1;
      const reasoningResult = reasoning.evaluate(topic, payload, referenceModel, { comparisonsEnabled: learning.accepted });
      const effectiveReasoning = reasoningResult || recovery;
      let predictionResult = null;
      if (recovery && previousReasoningState === 'COMMUNICATION_LOST') predictionResult = prediction.markCommunicationRecovered(referenceModel, recovery);
      if (learning.accepted && ['oee', 'health'].includes(record.recordType)) {
        const predictionRecord = record.recordType === 'oee' ? { ...clone(record), topic } : recordsBefore.filter((item) => item.recordType === 'oee').at(-1);
        const predictionPayload = predictionRecord?.payload;
        if (predictionPayload) {
          const sourceAt = timeMs(predictionPayload.timestamp || predictionPayload.calculatedAt || predictionRecord.sourceTimestamp);
          const current = Number.isFinite(sourceAt) && sourceAt <= timeMs(clock) && timeMs(clock) - sourceAt <= reasoning.communicationTimeoutMs;
          const explicitLost = predictionPayload.communication?.available === false || predictionPayload.communication?.dataFresh === false || String(predictionPayload.communication?.state || '').toUpperCase() === 'COMMUNICATION_LOST';
          const communicationState = explicitLost ? 'LOST' : current && (predictionPayload.communication?.available === true || predictionPayload.communication?.dataFresh === true || effectiveReasoning?.communicationState === 'CURRENT' || reasoning.lastCommunicationEvidence?.state === 'CURRENT') ? 'CURRENT' : 'UNKNOWN';
          predictionResult = prediction.observe({ payload: predictionPayload, modelBefore: referenceModel, modelAfter: model.envelope({ updateState: 'IDLE' }), recordsBefore, record: record.recordType === 'oee' ? { ...clone(record), topic } : { ...clone(record), topic }, activityState: predictionPayload.measurementWindow?.oeeClassification?.state || effectiveReasoning?.activityState, communicationState }) || predictionResult;
        }
      }
      const recommendationResult = recommendation.evaluate({ model: model.envelope({ updateState: 'IDLE' }), reasoning: effectiveReasoning || reasoning.lastResult, prediction: predictionResult || latestPrediction });
      const meta = experimentalMetadata({ experimentId, record, experimentalTime: clock, replayedAt: now(), replayWatermark: watermark });
      if (learning.accepted || learning.changed) await append(outputEvent('learning', learning.envelope, meta));
      if (effectiveReasoning) { await append(outputEvent('reasoning', effectiveReasoning, meta)); countState(states.reasoning, effectiveReasoning.reasoningState); periods.observe('COMMUNICATION_LOST', effectiveReasoning.reasoningState === 'COMMUNICATION_LOST', clock); periods.observe('INACTIVE', effectiveReasoning.reasoningState === 'INACTIVE', clock); }
      if (predictionResult) {
        latestPrediction = finalPrediction = predictionResult; await append(outputEvent('prediction', predictionResult, meta)); countState(states.prediction, predictionResult.predictionState);
        if (predictionResult.predictionState === 'PREDICTION_GENERATED') issued.add(predictionResult.predictionId);
        if (predictionResult.latestEvaluation?.predictionId) evaluated.add(predictionResult.latestEvaluation.predictionId);
        predictionRows.push({ at: clock, id: predictionResult.predictionId, state: predictionResult.predictionState, issuedAt: predictionResult.issuedAt, observedAt: predictionResult.latestEvaluation?.observedAt, predictedMs: predictionResult.predictedValues?.nextCompleteCycleDurationMs, observedMs: predictionResult.latestEvaluation?.observedMs, absoluteErrorMs: predictionResult.latestEvaluation?.absoluteErrorMs, persistenceAbsoluteErrorMs: predictionResult.latestEvaluation?.persistenceAbsoluteErrorMs });
      }
      if (recommendationResult) { finalRecommendation = recommendationResult; await append(outputEvent('recommendation', recommendationResult, meta)); countState(states.recommendation, recommendationResult.recommendationState); countState(states.actions, recommendationResult.action); if (recommendationResult.requiresHumanReview) humanReviews += 1; }
      lastAvailability = availableAt;
    }
    await endStream(output);
    const finalModel = model.envelope({ updateState: 'IDLE' });
    const checkpointPath = resolve(outputDir, 'physical-learning.checkpoint.json');
    await writePhysicalLearningCheckpoint(checkpointPath, model.toCheckpointState(), { now: experimentalNow });
    const periodList = periods.finish(clock);
    const report = {
      experimentId, executionMode: EXECUTION_MODE, completedAt: now(), finalExperimentalTime: clock, replayWatermark: watermark,
      records: counts,
      learning: { uniqueEvaluations: finalModel.uniqueEvaluationCount, cycles: finalModel.learnedProfiles.productionCycles.uniqueCycleCount, qualifiedSequences: finalModel.learnedProfiles.qualifiedPhysicalSequences.uniqueSequenceCount, finalModelVersion: finalModel.modelVersion, modelStatus: finalModel.modelStatus, evidenceCount: finalModel.evidenceCount },
      reasoning: states.reasoning,
      prediction: { states: states.prediction, issued: issued.size, evaluated: evaluated.size, metrics: finalPrediction?.evaluationMetrics || { evaluatedForecastCount: 0, maeMs: null, rmseMs: null, persistenceMaeMs: null, persistenceRmseMs: null } },
      recommendation: { states: states.recommendation, actions: states.actions, humanReviewRequests: humanReviews },
      periods: periodList,
      artifacts: { evidence: evidencePath, events: eventsPath, checkpoint: checkpointPath, resultsSha256: resultDigest.digest('hex') },
    };
    await writeFile(resolve(outputDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    const headings = ['at','id','state','issuedAt','observedAt','predictedMs','observedMs','absoluteErrorMs','persistenceAbsoluteErrorMs'];
    await writeFile(resolve(outputDir, 'predictions.csv'), `${headings.join(',')}\n${predictionRows.map((row) => headings.map((key) => csv(row[key])).join(',')).join('\n')}\n`, 'utf8');
    return report;
  } catch (error) { output.destroy(); throw error; }
}

function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) if (argv[index].startsWith('--')) values[argv[index].slice(2)] = argv[index + 1]?.startsWith('--') ? true : argv[++index];
  return values;
}

export async function runHistoricalReplay(options = {}) {
  if (String(process.env.ALLOW_OPCUA_WRITES || 'false').toLowerCase() !== 'false') throw new Error('ALLOW_OPCUA_WRITES must be false for HISTORICAL_REPLAY.');
  const from = iso(options.from || DEFAULT_FROM); const to = iso(options.to || DEFAULT_TO);
  if (timeMs(from) >= timeMs(to)) throw new Error('Replay interval requires from < to.');
  const experimentId = String(options.experimentId || `cpslai1-${from.slice(0, 10)}-${to.slice(0, 10)}`).replace(/[^A-Za-z0-9_.-]/g, '-');
  const outputDir = resolve(options.outputDir || `./services/cps-lai-01-cognitive/experiments/${experimentId}`);
  const evidencePath = resolve(outputDir, 'evidence.jsonl');
  await mkdir(outputDir, { recursive: true });
  const manifest = await freezeMongoEvidence({ envPath: resolve(options.envPath || './services/cps-lai-01-mongodb/.env.local'), from, to, evidencePath, maxRecords: options.maxRecords ? Number(options.maxRecords) : null });
  manifest.experimentId = experimentId; manifest.executionMode = EXECUTION_MODE; manifest.timezone = 'America/Sao_Paulo'; manifest.createdAt = new Date().toISOString(); manifest.safety = { mqttPublished: false, opcUaLoaded: false, opcUaWritesAllowed: false, originalMongoModified: false, checkpointInitialState: 'EMPTY' };
  await writeFile(resolve(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const report = await replayEvidence({ experimentId, evidencePath, outputDir, parameters: options.parameters || {} });
  return { manifest, report, outputDir };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const result = await runHistoricalReplay(args);
  process.stdout.write(`${JSON.stringify({ outputDir: result.outputDir, manifest: result.manifest, report: result.report }, null, 2)}\n`);
}
