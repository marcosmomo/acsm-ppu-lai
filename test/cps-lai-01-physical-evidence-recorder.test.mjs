import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  CPS_LAI_01_EVIDENCE_TAGS,
  createCpsLai1EvidenceRecorder,
} from '../node-red/lai/tools/cps-lai-01-evidence-recorder-core.mjs';

test('records six neutral NodeIds, initial states and only subsequent changes', async () => {
  const lines = [];
  let tick = 0;
  const recorder = createCpsLai1EvidenceRecorder({
    runId: 'synthetic-run-01', writeLine: async (line) => lines.push(JSON.parse(line)),
    now: () => new Date(1_000 + tick++ * 100),
  });
  await recorder.start({ test: true });
  for (const tag of CPS_LAI_01_EVIDENCE_TAGS) {
    await recorder.accept({
      nodeId: tag.nodeId, value: false, statusCode: 'Good',
      sourceTimestamp: '2026-10-27T10:00:00.000Z', serverTimestamp: '2026-10-27T10:00:00.010Z',
    });
  }
  await recorder.accept({ nodeId: CPS_LAI_01_EVIDENCE_TAGS[0].nodeId, value: false, statusCode: 'Good' });
  await recorder.accept({ nodeId: CPS_LAI_01_EVIDENCE_TAGS[0].nodeId, value: true, statusCode: 'Good' });
  await recorder.stop();
  assert.equal(lines.filter((line) => line.recordType === 'INITIAL_STATE').length, 6);
  assert.equal(lines.filter((line) => line.recordType === 'VALUE_CHANGED').length, 1);
  assert.deepEqual(lines.map((line) => line.sequence), [...Array(lines.length)].map((_, index) => index + 1));
  assert.ok(lines.every((line) => line.runId === 'synthetic-run-01'));
  assert.equal(lines.at(-2).previousValue, false);
  assert.equal(lines.at(-2).value, true);
  assert.equal(lines.at(-2).physicalValidation, false);
  assert.match(lines.at(-2).semanticStatus, /PENDING_PHYSICAL_CONFIRMATION/);
});

test('preserves bad quality evidence and rejects unknown tags without promoting semantics', async () => {
  const lines = [];
  const recorder = createCpsLai1EvidenceRecorder({
    runId: 'synthetic-run-02', writeLine: (line) => lines.push(JSON.parse(line)),
  });
  await recorder.start();
  assert.equal(await recorder.accept({ nodeId: 'ns=3;s="UNKNOWN"', value: true, statusCode: 'Good' }), null);
  await recorder.accept({ nodeId: 'ns=3;s="C2BG3"', value: true, statusCode: 'BadNotConnected' });
  await recorder.stop();
  const sample = lines.find((line) => line.recordType === 'INITIAL_STATE');
  assert.equal(sample.goodQuality, false);
  assert.equal(sample.statusCode, 'BadNotConnected');
  assert.equal(sample.semanticStatus, 'MAGAZINE_SEMANTICS_PENDING_PHYSICAL_CONFIRMATION');
});

test('live wrapper is read-only, isolated from MQTT and requires writes disabled', () => {
  const source = fs.readFileSync(new URL('../node-red/lai/tools/capture-cps-lai-01-evidence.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /from ['"]mqtt['"]|\.publish\s*\(/);
  assert.doesNotMatch(source, /writeSingleNode|writeValue|session\.write|\.call\s*\(/);
  assert.match(source, /ALLOW_OPCUA_WRITES must be exactly false/);
  assert.match(source, /fs\.openSync\(outputFile, 'wx'\)/);
  assert.doesNotMatch(source, /FIELD_VALIDATED/);
});
