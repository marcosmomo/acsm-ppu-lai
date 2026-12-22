import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CPS_REPLAY_PROFILES, LIMITATIONS, buildComparison, compareEvidence, deriveMode,
  effectiveAvailability, qualifyPhysicalSnapshot, replayQualifiedEvidence,
} from '../services/cps-lai-cognitive-common/modeCommunicationHistoricalReplay.mjs';

const at = (offset) => new Date(Date.parse('2026-12-16T20:50:00.000Z') + offset).toISOString();
const raw = (cpsId, offset, values = {}, overrides = {}) => ({
  recordId: `${cpsId}-${offset}`, cpsId, recordType: 'data', topic: `${cpsId}/data`, sourceTimestamp: at(offset), receivedAt: at(offset + 10),
  payload: { cpsId, source: 'OPC_UA', timestamp: at(offset), data: Object.fromEntries(['GCT_0', 'sys_man', 'sys_sup', 'sys_man2'].map((marker) => [marker, {
    value: values[marker] ?? false, nodeId: `ns=3;s="${marker}"`, dataType: 'Boolean', statusCode: 'Good', quality: 'Good', valid: true, stale: false,
    semanticMappingStatus: marker === 'GCT_0' ? 'PHYSICALLY_VALIDATED_INIT_MARKER' : 'PHYSICALLY_VALIDATED_MODE_MARKER',
  }])) }, provenance: { sourceTopic: `${cpsId}/data` }, ...overrides,
});
const normalized = (record, profile) => {
  const qualification = qualifyPhysicalSnapshot(record, profile);
  return {
    schemaVersion: '1.0', replayKind: 'MODE_AND_COMMUNICATION_HISTORICAL_REPLAY_V1', executionMode: 'HISTORICAL_REPLAY',
    cpsId: profile.cpsId, recordId: record.recordId, topic: record.topic, sourceTimestamp: record.sourceTimestamp,
    receivedAt: record.receivedAt, effectiveAvailability: effectiveAvailability(record), originalRecordSha256: record.recordId,
    payload: { cpsId: profile.cpsId, source: 'OPC_UA', timestamp: record.sourceTimestamp, data: qualification.selectedMarkers, derived: null },
    provenance: { classification: 'LIVE_PHYSICAL', modality: 'HISTORICAL_REPLAY', original: record.provenance },
  };
};

test('one shared profile contract keeps CPS evidence and expected volumes isolated', () => {
  assert.equal(CPS_REPLAY_PROFILES.cpslai2.expectedRecords, 2418);
  assert.equal(CPS_REPLAY_PROFILES.cpslai3.expectedRecords, 1205);
  assert.notEqual(CPS_REPLAY_PROFILES.cpslai2.database, CPS_REPLAY_PROFILES.cpslai3.database);
  assert.deepEqual(CPS_REPLAY_PROFILES.cpslai2.markers, CPS_REPLAY_PROFILES.cpslai3.markers);
});

test('qualification accepts only confirmed physical snapshots and removes unconfirmed variables', () => {
  const profile = CPS_REPLAY_PROFILES.cpslai2;
  const physical = raw('cpslai2', 0, { sys_sup: true });
  physical.payload.data.sys_menu = { value: true, statusCode: 'Good', valid: true, semanticMappingStatus: 'PRELIMINARY_UNVALIDATED' };
  const accepted = qualifyPhysicalSnapshot(physical, profile);
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.selectedMarkers.sys_menu, undefined);
  assert.deepEqual(Object.keys(accepted.selectedMarkers), profile.markers);
  assert.equal(qualifyPhysicalSnapshot({ ...physical, payload: { ...physical.payload, source: 'NODE_RED_TEMP_DEMO' } }, profile).accepted, false);
  assert.equal(qualifyPhysicalSnapshot({ ...physical, payload: { ...physical.payload, physicalValidation: false } }, profile).accepted, false);
  assert.equal(qualifyPhysicalSnapshot({ ...physical, cpsId: 'cpslai3' }, profile).accepted, false);
});

test('ordering uses effective availability and prevents delayed evidence look-ahead', () => {
  const first = raw('cpslai2', 0); const delayed = raw('cpslai2', 1000, {}, { receivedAt: at(5000) }); const current = raw('cpslai2', 3000);
  assert.deepEqual([delayed, current, first].sort(compareEvidence).map(({ recordId }) => recordId), [first.recordId, current.recordId, delayed.recordId]);
  assert.equal(effectiveAvailability(delayed), at(5000));
});

test('replay learns modes, deduplicates, detects gaps and never predicts production', async () => {
  const profile = CPS_REPLAY_PROFILES.cpslai2; const directory = await mkdtemp(path.join(os.tmpdir(), 'mode-replay-'));
  const evidencePath = path.join(directory, 'evidence.jsonl'); const outputDir = path.join(directory, 'output'); await mkdir(outputDir);
  const records = [
    normalized(raw('cpslai2', 0, { sys_man: true }), profile),
    normalized(raw('cpslai2', 1000, { sys_man: true }), profile),
    normalized(raw('cpslai2', 1000, { sys_man: true }), profile),
    normalized(raw('cpslai2', 8000, { sys_sup: true }), profile),
  ];
  await writeFile(evidencePath, `${records.map(JSON.stringify).join('\n')}\n`);
  const report = await replayQualifiedEvidence({ profile, experimentId: 'fixture', evidencePath, outputDir, freshnessMs: 3000, now: () => at(9000) });
  assert.equal(report.evidence.processed, 3);
  assert.equal(report.evidence.duplicates, 1);
  assert.deepEqual(report.learning.modeObservationCounts, { MANUAL: 2, AUTOMATIC: 1 });
  assert.equal(report.learning.transitions['MANUAL->AUTOMATIC'], 1);
  assert.equal(report.communication.gaps.length, 1);
  assert.equal(report.communication.gaps[0].communicationClassification, 'COMMUNICATION_LOST');
  assert.equal(report.communication.gaps[0].cause, 'NOT_DETERMINED');
  assert.equal(report.prediction.state, 'NOT_AVAILABLE');
  assert.equal(report.recommendation.operationalAuthorization, 'NOT_AUTHORIZED');
  assert.ok(LIMITATIONS.every((limitation) => report.limitations.includes(limitation)));
  const results = (await readFile(path.join(outputDir, 'results.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.ok(results.every((item) => item.replayWatermark === item.experimentalTime));
  assert.ok(results.every((item) => item.prediction.reason === 'PHYSICAL_PREDICTION_NOT_AVAILABLE'));
  assert.ok(results.every((item) => item.recommendation.execution === 'NOT_EXECUTED'));
  assert.equal(deriveMode(records[0], profile).mode, 'MANUAL');
});

test('comparison reports both CPS without combining models or statistics', () => {
  const base = (cpsId, processed) => ({ cpsId, evidence: { processed }, learning: { modeObservationCounts: { MANUAL: processed }, transitions: {} }, communication: { nominalIntervalMs: 1000, gaps: [] } });
  const comparison = buildComparison(base('cpslai2', 10), base('cpslai3', 5));
  assert.equal(comparison.isolation.combinedModel, false);
  assert.deepEqual(comparison.cps.map(({ cpsId, processed }) => [cpsId, processed]), [['cpslai2', 10], ['cpslai3', 5]]);
});
