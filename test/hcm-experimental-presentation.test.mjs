import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const panel = fs.readFileSync('components/HCMPanel.js', 'utf8');

test('experimental selector exposes five semantic episode names and clears stale detail', () => {
  for (const name of [
    'Historical Replay — Maintain Operational Conditions',
    'Historical Replay — Investigate or Monitor Deviation',
    'Historical Replay — Monitor Next Qualified Cycles',
    'Historical Replay — Continue Evidence Acquisition',
    'Synthetic Test — Request Human Evaluation',
  ]) assert.match(panel, new RegExp(name));
  assert.match(panel, /setSelectedDetail\(null\);[\s\S]*fetch\(`\$\{hcmApiBase\}\/episode\/\$\{episodeId\}`/);
});

test('experimental summary and timeline separate cognitive, governance, human and operational states', () => {
  for (const label of [
    'Execution Mode', 'Governance Status', 'Human Review Status', 'Operational Authorization',
    'Execution Status', 'Effectiveness Status', 'Operational Evidence', 'Learning Reference',
    'Selective Governance', 'Human Contributions', 'Human Decision', 'Operational Duration',
  ]) assert.match(panel, new RegExp(label));
  assert.match(panel, /REFERENCE_AVAILABLE/);
  assert.match(panel, /NOT_APPLICABLE/);
  assert.match(panel, /NOT_EVALUATED/);
  assert.match(panel, /not three executed operational decisions/i);
});

test('human contributions and unavailable effectiveness remain explicit', () => {
  for (const field of ['Human Review ID', 'Reviewer', 'Human Decision', 'Rationale', 'Additional Knowledge', 'Review Timestamp', 'Contribution Origin']) {
    assert.match(panel, new RegExp(field));
  }
  assert.match(panel, /No operational action was executed; effectiveness has not been evaluated/);
  assert.match(panel, /HCM DEFAULT CONFIGURATION · NOT OBSERVED EVIDENCE/);
  assert.match(panel, /SYNTHETIC_TEST[^\n]+NOT ELIGIBLE/);
});
