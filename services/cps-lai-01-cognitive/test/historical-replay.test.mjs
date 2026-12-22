import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { compareReplayRecords, effectiveAvailability, experimentalMetadata, replayEvidence } from '../historicalReplay.mjs';

const base = Date.parse('2026-12-17T03:00:00.000Z');
const at = (ms) => new Date(base + ms).toISOString();
const record = (recordType, sourceMs, receivedMs = sourceMs, extra = {}) => ({ recordId: `${recordType}-${sourceMs}-${receivedMs}`, cpsId: 'cpslai1', recordType, topic: { telemetry: 'cpslai1/data', operational_state: 'cpslai1/status', oee: 'cpslai1/oee', health: 'cpslai1/health' }[recordType], sourceTimestamp: at(sourceMs), receivedAt: at(receivedMs), payload: { cpsId: 'cpslai1', timestamp: at(sourceMs), ...extra }, provenance: { source: 'physical-test' } });

test('orders by effective availability, source timestamp, type and record id without anticipating delayed evidence', () => {
  const delayed = record('health', 1000, 5000);
  const current = record('telemetry', 3000, 3000);
  const sameTimeStatus = record('operational_state', 3000, 3000);
  const ordered = [delayed, sameTimeStatus, current].sort(compareReplayRecords);
  assert.deepEqual(ordered.map((item) => item.recordType), ['telemetry', 'operational_state', 'health']);
  assert.equal(effectiveAvailability(delayed), at(5000));
});

test('preserves original timestamps and physical provenance in experimental metadata', () => {
  const item = record('telemetry', 1000, 2500);
  const metadata = experimentalMetadata({ experimentId: 'r1', record: item, experimentalTime: at(2500), replayedAt: at(9000), replayWatermark: at(1000) });
  assert.equal(metadata.executionMode, 'HISTORICAL_REPLAY');
  assert.equal(metadata.sourceTimestamp, at(1000));
  assert.equal(metadata.receivedAt, at(2500));
  assert.equal(metadata.evidenceOrigin, 'LIVE_PHYSICAL');
  assert.deepEqual(metadata.originalProvenance, item.provenance);
});

test('replay is deterministic, deduplicates evidence, handles gaps and isolates its checkpoint', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'historical-replay-'));
  const evidence = path.join(directory, 'evidence.jsonl');
  const rows = [
    record('telemetry', 0, 0, { source: 'OPC_UA', PieceAtEntry: false, evidence: { PieceAtEntry: { nodeId: 'test' } } }),
    record('telemetry', 0, 0, { source: 'OPC_UA', PieceAtEntry: false, evidence: { PieceAtEntry: { nodeId: 'test' } } }),
    record('operational_state', 1000, 1000, { operationalState: 'UNKNOWN', operationalStateEvidence: { source: 'test' }, physicalActivity: { state: 'INACTIVE' }, communication: { dataFresh: true, available: true } }),
    record('operational_state', 12000, 12000, { operationalState: 'UNKNOWN', operationalStateEvidence: { source: 'test' }, physicalActivity: { state: 'INACTIVE' }, communication: { dataFresh: true, available: true } }),
  ].sort(compareReplayRecords);
  await writeFile(evidence, rows.map((item) => JSON.stringify(item)).join('\n') + '\n');
  const out1 = path.join(directory, 'one'); const out2 = path.join(directory, 'two');
  await Promise.all([import('node:fs/promises').then(({ mkdir }) => mkdir(out1)), import('node:fs/promises').then(({ mkdir }) => mkdir(out2))]);
  const fixedNow = () => at(20000);
  const first = await replayEvidence({ experimentId: 'deterministic', evidencePath: evidence, outputDir: out1, now: fixedNow });
  const second = await replayEvidence({ experimentId: 'deterministic', evidencePath: evidence, outputDir: out2, now: fixedNow });
  assert.deepEqual(first.records, second.records);
  assert.deepEqual(first.learning, second.learning);
  assert.deepEqual(first.reasoning, second.reasoning);
  assert.ok(first.periods.some((period) => period.kind === 'COMMUNICATION_LOST'));
  assert.equal(first.records.accepted.telemetry, 1);
  assert.equal(first.records.discarded.telemetry, 1);
  assert.notEqual(first.artifacts.checkpoint, second.artifacts.checkpoint);
  assert.equal(JSON.parse(await readFile(first.artifacts.checkpoint, 'utf8')).format, 'CPSLAI1_PHYSICAL_LEARNING_CHECKPOINT_V1');
});
