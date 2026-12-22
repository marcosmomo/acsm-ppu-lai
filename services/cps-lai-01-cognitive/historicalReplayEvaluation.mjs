import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const EVALUATION_METHODOLOGY = 'HISTORICAL_REPLAY_EVALUATION_V2';
const iso = (value) => new Date(value).toISOString();
const ms = (value) => Date.parse(String(value || ''));
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const overlaps = (left, right) => ms(left.from) < ms(right.to) && ms(right.from) < ms(left.to);

export function classifyPrediction({ issuedAt, entryAt, exitAt }) {
  if (![issuedAt, entryAt, exitAt].every((value) => Number.isFinite(ms(value))) || ms(entryAt) >= ms(exitAt) || ms(issuedAt) >= ms(exitAt)) {
    return 'INVALID_TEMPORAL_RELATION';
  }
  return ms(issuedAt) < ms(entryAt) ? 'PRE_CYCLE_FORECAST' : 'IN_CYCLE_ESTIMATE';
}

export function predictionMetrics(rows) {
  const absolute = rows.map((row) => row.absoluteErrorMs);
  const baseline = rows.map((row) => row.persistenceAbsoluteErrorMs);
  let wins = 0; let losses = 0; let ties = 0;
  rows.forEach((row) => {
    if (row.absoluteErrorMs < row.persistenceAbsoluteErrorMs) wins += 1;
    else if (row.absoluteErrorMs > row.persistenceAbsoluteErrorMs) losses += 1;
    else ties += 1;
  });
  return {
    count: rows.length,
    model: { maeMs: mean(absolute), rmseMs: absolute.length ? Math.sqrt(mean(absolute.map((value) => value ** 2))) : null, medianAbsoluteErrorMs: median(absolute) },
    persistenceBaseline: { maeMs: mean(baseline), rmseMs: baseline.length ? Math.sqrt(mean(baseline.map((value) => value ** 2))) : null, medianAbsoluteErrorMs: median(baseline) },
    pairedComparison: { modelWins: wins, modelLosses: losses, ties },
  };
}

export function mergePeriods(periods) {
  const sorted = periods.filter((item) => ms(item.to) > ms(item.from)).sort((a, b) => ms(a.from) - ms(b.from));
  const merged = [];
  for (const period of sorted) {
    const last = merged.at(-1);
    if (last && ms(period.from) <= ms(last.to)) last.to = ms(period.to) > ms(last.to) ? period.to : last.to;
    else merged.push({ from: period.from, to: period.to });
  }
  return merged.map((item) => ({ ...item, durationMs: ms(item.to) - ms(item.from) }));
}

export function subtractPeriods(periods, exclusions) {
  let pieces = mergePeriods(periods);
  for (const exclusion of mergePeriods(exclusions)) {
    pieces = pieces.flatMap((piece) => {
      if (!overlaps(piece, exclusion)) return [piece];
      const result = [];
      if (ms(piece.from) < ms(exclusion.from)) result.push({ from: piece.from, to: exclusion.from });
      if (ms(exclusion.to) < ms(piece.to)) result.push({ from: exclusion.to, to: piece.to });
      return result;
    });
  }
  return mergePeriods(pieces);
}

export function classifySequence(sequence, periods) {
  const span = { from: sequence.entryAt, to: sequence.exitAt };
  if (periods.NO_ACQUISITION_GAP.some((item) => overlaps(span, item)) || periods.COMMUNICATION_LOST.some((item) => overlaps(span, item))) {
    return { classification: 'SEQUENCE_CONDITION_UNDETERMINED', reason: 'Acquisition or communication coverage is incomplete inside the qualified sequence.' };
  }
  if (periods.INACTIVE_PHYSICAL.some((item) => overlaps(span, item))) {
    return { classification: 'SEQUENCE_WITH_CONFIRMED_PAUSE_OR_WAIT', reason: 'Qualified physical inactivity overlaps the entry-to-exit interval.' };
  }
  return { classification: 'CONTINUOUS_PRODUCTIVE_SEQUENCE', reason: 'The qualified entry-middle-exit interval has acquisition coverage and no physical inactivity or communication-loss overlap.' };
}

async function *jsonLines(path) {
  for await (const line of createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })) if (line.trim()) yield JSON.parse(line);
}

function statePeriods(events, state) {
  const periods = []; let from = null;
  for (const event of events) {
    if (event.state === state && !from) from = event.at;
    if (event.state !== state && from) { periods.push({ from, to: event.at }); from = null; }
  }
  if (from && events.length) periods.push({ from, to: events.at(-1).at });
  return mergePeriods(periods);
}

function writeCsv(path, headings, rows) {
  return writeFile(path, `${headings.join(',')}\n${rows.map((row) => headings.map((key) => csv(row[key])).join(',')).join('\n')}\n`, 'utf8');
}

export async function evaluateHistoricalReplay({ experimentDir, outputDir = resolve(experimentDir, 'evaluation-v2') }) {
  const source = {
    manifest: resolve(experimentDir, 'manifest.json'), report: resolve(experimentDir, 'report.json'),
    evidence: resolve(experimentDir, 'evidence.jsonl'), results: resolve(experimentDir, 'results.jsonl'),
    checkpoint: resolve(experimentDir, 'physical-learning.checkpoint.json'), predictions: resolve(experimentDir, 'predictions.csv'),
  };
  const [manifest, originalReport, checkpoint] = await Promise.all([source.manifest, source.report, source.checkpoint].map(async (path) => JSON.parse(await readFile(path, 'utf8'))));
  const predictionIssues = new Map(); const evaluations = new Map(); const predictionEvents = [];
  const reasoningEvents = []; const recommendationCounts = { states: {}, actions: {}, pairs: {} };
  for await (const event of jsonLines(source.results)) {
    const result = event.result || {};
    if (event.kind === 'prediction') {
      predictionEvents.push({ at: event.experimentalTime, id: result.predictionId, state: result.predictionState });
      if (result.predictionState === 'PREDICTION_GENERATED') predictionIssues.set(result.predictionId, result.issuedAt);
      const evaluation = result.latestEvaluation;
      if (evaluation?.predictionId) evaluations.set(evaluation.predictionId, { ...evaluation, reportedAt: event.experimentalTime });
    } else if (event.kind === 'reasoning') {
      reasoningEvents.push({ at: event.experimentalTime, state: result.reasoningState, id: result.reasoningId });
    } else if (event.kind === 'recommendation') {
      recommendationCounts.states[result.recommendationState] = (recommendationCounts.states[result.recommendationState] || 0) + 1;
      recommendationCounts.actions[result.action] = (recommendationCounts.actions[result.action] || 0) + 1;
      const pair = `${result.recommendationState}|${result.action}`;
      recommendationCounts.pairs[pair] = (recommendationCounts.pairs[pair] || 0) + 1;
    }
  }

  const predictionRows = [...evaluations.values()].map((item) => {
    const [entryAt, middleAt, exitAt] = String(item.observedSequenceId || '').split('|');
    const issuedAt = predictionIssues.get(item.predictionId) || null;
    return { predictionId: item.predictionId, classification: classifyPrediction({ issuedAt, entryAt, exitAt }), issuedAt, entryAt, middleAt, exitAt, predictedMs: item.predictedMs, observedMs: item.observedMs, absoluteErrorMs: item.absoluteErrorMs, persistencePredictedMs: item.persistencePredictedMs, persistenceAbsoluteErrorMs: item.persistenceAbsoluteErrorMs, issueToEntryMs: ms(entryAt) - ms(issuedAt), issueToExitMs: ms(exitAt) - ms(issuedAt), observedSequenceId: item.observedSequenceId, matchedOeeCycleIdentity: item.matchedOeeCycleIdentity };
  }).sort((a, b) => ms(a.issuedAt) - ms(b.issuedAt));
  const predictionByClass = Object.fromEntries(['PRE_CYCLE_FORECAST', 'IN_CYCLE_ESTIMATE'].map((classification) => [classification, predictionMetrics(predictionRows.filter((row) => row.classification === classification))]));
  const evaluatedIds = new Set(predictionRows.map((row) => row.predictionId));
  const canceledByInactivity = predictionEvents.filter((item) => item.state === 'PREDICTION_GENERATED' && !evaluatedIds.has(item.id)).filter((item) => {
    const index = predictionEvents.indexOf(item);
    return predictionEvents.slice(index + 1).find((candidate) => candidate.id !== item.id)?.state === 'INACTIVE';
  });

  const availabilityTimes = []; const telemetryTimes = [];
  for await (const record of jsonLines(source.evidence)) {
    const at = Math.max(ms(record.sourceTimestamp), Number.isFinite(ms(record.receivedAt)) ? ms(record.receivedAt) : ms(record.sourceTimestamp));
    if (Number.isFinite(at)) availabilityTimes.push(at);
    if (record.recordType === 'telemetry' && Number.isFinite(at)) telemetryTimes.push(at);
  }
  const telemetryDeltas = telemetryTimes.slice(1).map((value, index) => value - telemetryTimes[index]).filter((value) => value > 0 && value <= 10000);
  const nominalCadenceMs = median(telemetryDeltas);
  const gapThresholdMs = Math.max(5000, Math.ceil(nominalCadenceMs * 5));
  const acquisitionGaps = [];
  for (let index = 1; index < availabilityTimes.length; index += 1) {
    if (availabilityTimes[index] - availabilityTimes[index - 1] > gapThresholdMs) acquisitionGaps.push({ from: iso(availabilityTimes[index - 1]), to: iso(availabilityTimes[index]) });
  }
  const gaps = mergePeriods(acquisitionGaps);
  const communicationRaw = statePeriods(reasoningEvents, 'COMMUNICATION_LOST');
  const inactiveRaw = statePeriods(reasoningEvents, 'INACTIVE');
  const communication = subtractPeriods(communicationRaw, gaps);
  const inactive = subtractPeriods(subtractPeriods(inactiveRaw, gaps), communication);
  const periods = { NO_ACQUISITION_GAP: gaps, COMMUNICATION_LOST: communication, INACTIVE_PHYSICAL: inactive };

  const sequences = [];
  for (const record of checkpoint.modelState.records.filter((item) => item.recordType === 'health')) {
    const criteria = Array.isArray(record.payload?.criteria?.evaluated) ? record.payload.criteria.evaluated : Object.values(record.payload?.criteria?.evaluated || {});
    for (const criterion of criteria) {
      if (criterion?.id !== 'QUALIFIED_PRODUCTIVE_SEQUENCE' || criterion?.state !== 'CONFORMING') continue;
      const sequenceId = `${criterion.entryAt}|${criterion.middleAt}|${criterion.exitAt}`;
      if (sequences.some((item) => item.sequenceId === sequenceId)) continue;
      const classified = classifySequence(criterion, periods);
      sequences.push({ sequenceId, entryAt: criterion.entryAt, middleAt: criterion.middleAt, exitAt: criterion.exitAt, durationMs: criterion.cycleTimeMs, ...classified });
    }
  }
  const sequenceCounts = Object.fromEntries([...new Set(sequences.map((item) => item.classification))].map((value) => [value, sequences.filter((item) => item.classification === value).length]));
  const periodRows = Object.entries(periods).flatMap(([classification, values]) => values.map((item) => ({ classification, ...item })));
  const originalRecommendationEvents = Object.values(recommendationCounts.states).reduce((sum, value) => sum + value, 0);
  const actionEvents = Object.values(recommendationCounts.actions).reduce((sum, value) => sum + value, 0);
  const report = {
    methodology: { version: EVALUATION_METHODOLOGY, generatedAt: new Date().toISOString(), nature: 'RETROSPECTIVE_POST_PROCESSING_ONLY', originalReplayUnchanged: true, noFutureEvidenceProvidedToCognitiveEngines: true },
    experimentId: manifest.experimentId,
    sources: { evidenceSha256: manifest.evidenceSha256, originalResultsSha256: originalReport.artifacts.resultsSha256, files: source },
    prediction: { originalAggregate: originalReport.prediction, revisedClassification: predictionByClass, evaluatedPreserved: predictionRows.length, canceledByInactivity: canceledByInactivity.length },
    sequences: { total: sequences.length, classifications: sequenceCounts, criterion: { continuous: 'Qualified sequence with acquisition coverage and no overlapping physical inactivity or communication loss.', pauseOrWait: 'Requires overlapping INACTIVE_PHYSICAL evidence; duration alone is never used.', undetermined: 'Acquisition gap or communication loss overlaps the sequence.' } },
    temporalConsolidation: { nominalTelemetryCadenceMs: nominalCadenceMs, gapThresholdMs, gapCriterion: 'Consecutive evidence availability timestamps separated by more than max(5000 ms, 5 x median telemetry cadence).', retrospectiveOnly: true, periods: Object.fromEntries(Object.entries(periods).map(([key, values]) => [key, { count: values.length, durationMs: values.reduce((sum, item) => sum + item.durationMs, 0) }])) },
    recommendation: { states: recommendationCounts.states, actions: recommendationCounts.actions, stateActionPairs: recommendationCounts.pairs, stateEventCount: originalRecommendationEvents, actionEventCount: actionEvents, reconciled: originalRecommendationEvents === actionEvents, originalReportDivergence: { communicationLostStates: originalReport.recommendation.states.COMMUNICATION_LOST, verifyConnectivityActions: originalReport.recommendation.actions.VERIFY_CONNECTIVITY }, correctedCommunicationLost: recommendationCounts.states.COMMUNICATION_LOST, correctedVerifyConnectivity: recommendationCounts.actions.VERIFY_CONNECTIVITY },
  };
  await mkdir(outputDir, { recursive: false });
  await Promise.all([
    writeFile(resolve(outputDir, 'complementary-report-v2.json'), `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' }),
    writeCsv(resolve(outputDir, 'prediction-evaluations-v2.csv'), Object.keys(predictionRows[0] || {}), predictionRows),
    writeCsv(resolve(outputDir, 'physical-sequences-v2.csv'), Object.keys(sequences[0] || {}), sequences),
    writeCsv(resolve(outputDir, 'temporal-periods-v2.csv'), ['classification','from','to','durationMs'], periodRows),
  ]);
  return { report, outputDir };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const experimentDir = resolve(process.argv[2] || './services/cps-lai-01-cognitive/experiments/historical-replay-v1-20261217-18-full');
  const result = await evaluateHistoricalReplay({ experimentDir });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
