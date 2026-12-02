import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync(new URL('../app/analytics-system/page.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../app/analytics-system/ACSMSystemDashboard.module.css', import.meta.url), 'utf8');

test('system-level HCM keeps filters and record identity metadata visible', () => {
  assert.match(page, /Filter by CPS/);
  assert.match(page, /Select Episode/);
  assert.match(page, /record\?\.identity\?\.episodeId/);
  assert.match(page, /record\?\.identity\?\.knowledgeId/);
  assert.match(page, /episodeStatus/);
  assert.match(page, /record\?\.revision/);
});

test('system-level HCM presents compact cognition and readable expandable outcomes', () => {
  for (const label of ['Learning', 'Reasoning', 'Prediction', 'Recommendation']) {
    assert.match(page, new RegExp(`label="${label}"[\\s\\S]{0,300}compact`));
  }
  for (const label of ['Decision', 'Feedback', 'Effectiveness']) {
    assert.match(page, new RegExp(`label="${label}"[\\s\\S]{0,300}json`));
  }
  assert.match(page, /<summary>View JSON<\/summary>/);
  assert.match(page, /const NOT_AVAILABLE = 'NOT_AVAILABLE'/);
  assert.match(styles, /\.systemicCompactGrid[\s\S]*repeat\(4,/);
});

test('each contribution is labelled with only the requested provenance vocabulary', () => {
  assert.match(page, /const SYSTEMIC_PROVENANCE = \['INFERRED', 'HUMAN', 'SYNTHETIC', 'PHYSICAL'\]/);
  assert.match(page, /aria-label="Contribution provenance"/);
  assert.match(page, /contributionProvenance\(projection\.cognitive\?\.learning/);
  assert.match(page, /contributionProvenance\(human\.decisions, 'HUMAN'\)/);
  assert.match(page, /contributionProvenance\(projection\.effectiveness/);
  assert.match(page, /const PROVENANCE_UNKNOWN = 'PROVENANCE UNKNOWN'/);
  assert.doesNotMatch(page, /return normalized\.length \? normalized : \[NOT_AVAILABLE\]/);
});

test('system-level HCM exposes three-CPS and consolidated scopes without merging episode identities', () => {
  assert.match(page, /all: 'All CPS \(consolidated\)'/);
  assert.match(page, /cpslai1: 'CPS-LAI-01'/);
  assert.match(page, /cpslai2: 'CPS-LAI-02'/);
  assert.match(page, /cpslai3: 'CPS-LAI-03'/);
  assert.match(page, /groupKey = `\$\{record\?\.identity\?\.cpsId/);
  assert.match(page, /scopeCpsId=\{cpsFilter\}/);
});

test('gain presentation does not infer a scale and missing references stay explicit', () => {
  assert.match(page, /GAIN_FIELDS = new Set\(\['globalOEEGain', 'oeeGain'/);
  assert.match(page, /UNIT UNKNOWN/);
  assert.match(page, /entry\[`\$\{key\}Unit`\]/);
  assert.match(page, /NOT_AVAILABLE — no persisted evidence references/);
  assert.doesNotMatch(page, /globalOEEGain[\s\S]{0,120}\*\s*100/);
});
