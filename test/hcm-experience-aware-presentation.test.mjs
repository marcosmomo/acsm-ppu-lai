import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  beginExperienceAwareRequest,
  isCurrentExperienceAwareRequest,
  recommendationText,
  rejectExperienceAwareRequest,
  resolveExperienceAwareRequest,
} from '../lib/hcm/experienceAwarePresentation.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('presents recommendation.text from an object without exposing raw JSON', () => {
  const recommendation = { text: 'Inspect current performance evidence.', evidence: ['window-1'] };
  const before = structuredClone(recommendation);
  assert.equal(recommendationText(recommendation), 'Inspect current performance evidence.');
  assert.deepEqual(recommendation, before);
});

test('presents recommendation.text from a JSON string', () => {
  assert.equal(
    recommendationText('{"text":"Continue controlled monitoring.","execution":"not_authorized"}'),
    'Continue controlled monitoring.'
  );
});

test('presents a plain recommendation string unchanged', () => {
  assert.equal(recommendationText('Review cycle-time evidence.'), 'Review cycle-time evidence.');
});

test('uses an explicit fallback when Recommendation is absent', () => {
  assert.equal(recommendationText(null), 'No current Recommendation available.');
});

test('loading, success and error states are mutually exclusive', () => {
  const previousResult = { originalRecommendation: { text: 'Old result.' } };
  assert.deepEqual(beginExperienceAwareRequest({ loading: false, error: '', result: previousResult }), {
    loading: true,
    error: '',
    result: null,
  });
  const result = { originalRecommendation: { text: 'Current result.' } };
  assert.deepEqual(resolveExperienceAwareRequest(result), { loading: false, error: '', result });
  assert.deepEqual(rejectExperienceAwareRequest(new Error('Read failed.')), {
    loading: false,
    error: 'Read failed.',
    result: null,
  });
});

test('obsolete request responses are rejected by request identity', () => {
  assert.equal(isCurrentExperienceAwareRequest(4, 5), false);
  assert.equal(isCurrentExperienceAwareRequest(5, 5), true);
});

test('panel uses a stable fallback cutoff and primitive query dependency to avoid request loops', () => {
  const source = fs.readFileSync(path.join(projectRoot, 'components', 'ExperienceAwareRecommendationPanel.js'), 'utf8');
  assert.match(source, /fallbackTimestampRef = useRef\(new Date\(\)\.toISOString\(\)\)/);
  assert.match(source, /\}, \[cpsId, query\]\);/);
  assert.match(source, /activeRequestIdRef/);
  assert.match(source, /controller\.abort\(\)/);
  assert.doesNotMatch(source, /JSON\.stringify\(result\.originalRecommendation\)/);
});
