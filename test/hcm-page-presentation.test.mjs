import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { formatStoredPercentage, toDisplayNumber } from '../lib/hcm/hcmPresentation.mjs';

const panel = fs.readFileSync('components/HCMPanel.js', 'utf8');
const styles = fs.readFileSync('components/HCMPanel.module.css', 'utf8');

test('missing percentages remain absent while a recorded zero remains zero', () => {
  for (const missing of [null, undefined, '', 'not-a-number']) {
    assert.equal(toDisplayNumber(missing), null);
    assert.equal(formatStoredPercentage(missing), 'NO_DATA');
  }
  assert.equal(toDisplayNumber(0), 0);
  assert.equal(formatStoredPercentage(0), '0.0%');
});

test('knowledge cards retain curation controls and expose complete JSON on demand', () => {
  assert.match(panel, /KnowledgeDataPreview/);
  assert.match(panel, />View JSON</);
  assert.match(panel, /prettyJson\(value\)/);
  for (const action of ['CONFIRMED', 'REJECTED', 'ANNOTATED']) {
    assert.match(panel, new RegExp(`saveCuration\\(item\\.knowledgeId, '${action}'\\)`));
  }
  assert.match(styles, /\.knowledgeGrid/);
  assert.match(styles, /grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(panel, /KnowledgeIdentityField label="Knowledge ID" value=\{item\.knowledgeId\} truncate/);
  assert.match(panel, /KnowledgeIdentityField label="Source" value=\{item\.source\} nowrap/);
  assert.match(panel, /title=\{displayValue\}/);
  assert.match(styles, /\.identityEllipsis[\s\S]*text-overflow:\s*ellipsis[\s\S]*white-space:\s*nowrap/);
  assert.match(styles, /\.identityNoWrap[\s\S]*white-space:\s*nowrap/);
});

test('curation drafts preserve browser-native whitespace editing', () => {
  assert.match(panel, /value=\{curationDrafts\[item\.knowledgeId\]\?\.curatedBy \?\? ''\}/);
  assert.match(panel, /value=\{curationDrafts\[item\.knowledgeId\]\?\.comment \?\? ''\}/);
  assert.doesNotMatch(panel, /value=\{scalarText\(curationDrafts\[item\.knowledgeId\]\?\.(?:curatedBy|comment)/);
  assert.doesNotMatch(panel, /onKey(?:Down|Up|Press)=/);
});

test('episode selector filters the read-only 20-record window and drives the HCM detail', () => {
  assert.match(panel, /title="Select HCM Episode"/);
  assert.match(panel, /fetchCollection\('\/episodes\?limit=20', 'Episodes'\)/);
  assert.match(panel, /episodeCpsFilter === 'ALL' \|\| episodeCpsId\(episode\) === episodeCpsFilter/);
  assert.match(panel, /episodes\.find\(\(episode\) => episode\.episodeId === selectedEpisodeId\)/);
  assert.match(panel, /retainedEpisode\?\.episodeId \|\| eligibleEpisodes\[0\]\?\.episodeId \|\| null/);
  assert.match(panel, /loadEpisodeDetail\(nextEpisodeId\)/);
  assert.match(panel, /selectedDetail \|\| selectedEpisode/);
  assert.match(panel, /No episode is available for the selected CPS filter/);
  assert.match(styles, /\.episodeSelectorGrid/);
});

test('HCM page renders the current cognitiveTrace stages without fabricating missing values', () => {
  assert.match(panel, /buildCognitiveTrace/);
  assert.match(panel, /UNASSOCIATED CONTEXT/);
  assert.match(panel, /association=\{step\.association\}/);
  const orderedLabels = [
    'Provenance', 'Health', 'Learning', 'Reasoning', 'Prediction', 'Recommendation',
    'Human Observation', 'Decision', 'Feedback', 'Effectiveness',
  ];
  let cursor = -1;
  for (const label of orderedLabels) {
    const next = panel.indexOf(`'${label}'`, cursor + 1);
    assert.ok(next > cursor, `${label} must appear in trace order`);
    cursor = next;
  }
  assert.match(panel, /step\.status \|\| \(recorded \? 'RECORDED' : traceEpisodeOpen \? 'PENDING' : 'NOT_AVAILABLE'\)/);
  assert.match(panel, /details=\{step\.value\}/);
  assert.match(panel, /summaryFields=\{recorded \? traceSummaryFields\(step\.label, step\.value\) : \[\]\}/);
  assert.match(panel, /expanded=\{expandedTraceStep === step\.label\}/);
  assert.match(panel, /expanded \? 'Hide JSON' : 'View JSON'/);
  assert.match(panel, /setExpandedTraceStep/);
  assert.match(styles, /\.traceDisclosure pre[\s\S]*max-height:\s*260px/);
  assert.match(styles, /overflow-x:\s*hidden/);
  assert.doesNotMatch(panel, /numeric \?\? 0/);
});

test('context explicitly labels persisted values as historical rather than live', () => {
  assert.match(panel, /Stored historical snapshot — not live operational data/);
  assert.match(panel, /origin="HISTORICAL"/);
});

test('Decision Evaluation recovers APQ objects and flags invalid historical metric scales', () => {
  assert.match(panel, /typeof candidate === 'object' && !Array\.isArray\(candidate\)/);
  assert.match(panel, /hasInvalidEffectivenessMetrics/);
  assert.match(panel, /INVALID HISTORICAL METRICS/);
  assert.match(panel, /invalid=\{invalidHistoricalMetrics\}/);
  assert.match(panel, /invalid \? 'INVALID'/);
});
