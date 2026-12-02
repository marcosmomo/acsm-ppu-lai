import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { retrieveSystemicDecisionSupport } from '../lib/hcm/systemicDecisionSupport.mjs';

const originalSystemicPath = process.env.HCM_LEVEL2_STORE_PATH;
const temporaryDirectories = [];

afterEach(() => {
  if (originalSystemicPath === undefined) delete process.env.HCM_LEVEL2_STORE_PATH;
  else process.env.HCM_LEVEL2_STORE_PATH = originalSystemicPath;
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const record = ({ episodeId, knowledgeId, recommendation, action, classification = 'INFERRED', effectiveness = null, revision = 1, dominantLoss = 'performance', learningPattern = 'performance_degradation', cpsId = 'cpslai1' }) => ({
  recordId: `${cpsId}:${episodeId}:${knowledgeId}`,
  identity: { cpsId, episodeId, knowledgeId },
  revision,
  firstSeenAt: '2026-10-20T10:00:00.000Z',
  lastSeenAt: '2026-10-20T10:10:00.000Z',
  projection: {
    origin: { episodeStatus: 'closed' },
    provenance: { classification },
    cognitive: {
      learning: { learningPattern, trend: 'decreasing' },
      reasoning: { dominantLoss },
      prediction: {},
      recommendation: recommendation ? { text: recommendation } : {},
    },
    human: { observations: [], decisions: action ? [{ action, decidedBy: 'operator' }] : [], feedback: [] },
    evidenceReferences: [],
    effectiveness,
  },
  history: [],
});

test('retrieves only matching persisted systemic experiences with identity, revision and justification', () => {
  const result = retrieveSystemicDecisionSupport({
    records: [
      record({ episodeId: 'episode-match', knowledgeId: 'knowledge-match', recommendation: 'Inspect drive tension', action: 'Inspect drive tension', revision: 3 }),
      record({ episodeId: 'episode-other', knowledgeId: 'knowledge-other', recommendation: 'Check temperature', action: 'Cool motor', dominantLoss: 'quality' }),
    ],
    currentContext: {
      cpsId: 'cpslai1', dominantLoss: 'performance', learningPattern: 'performance_degradation',
      recommendation: 'Inspect drive tension', decision: 'Inspect drive tension',
    },
  });
  assert.equal(result.status, 'MATCHING_EXPERIENCES_FOUND');
  assert.equal(result.experiences[0].episodeId, 'episode-match');
  assert.equal(result.experiences[0].knowledgeId, 'knowledge-match');
  assert.equal(result.experiences[0].revision, 3);
  assert.ok(result.experiences[0].similarity.matchedCriteria.includes('similar_recommendation'));
  assert.match(result.experiences[0].similarity.justification, /persisted criteria/i);
  assert.equal(result.recommendations[0].recommendation, 'Inspect drive tension');
  assert.equal(result.recommendations[0].historicalEvidenceOnly, true);
});

test('preserves provenance classes and never promotes effective to physical proof', () => {
  const result = retrieveSystemicDecisionSupport({
    records: [record({
      episodeId: 'episode-effective', knowledgeId: 'knowledge-effective', recommendation: 'Inspect drive tension',
      action: 'Inspect drive tension', classification: 'SYNTHETIC',
      effectiveness: { result: 'effective', experienceLearned: 'Persisted historical statement.' },
    })],
    currentContext: { cpsId: 'cpslai1', dominantLoss: 'performance', recommendation: 'Inspect drive tension' },
  });
  assert.deepEqual(result.experiences[0].provenance, ['SYNTHETIC', 'HUMAN']);
  assert.equal(result.experiences[0].effectiveness.result, 'effective');
  assert.equal(result.experiences[0].effectiveness.causalClaim, false);
  assert.equal(result.experiences[0].effectiveness.physicalSuccessProven, false);
  assert.match(result.experiences[0].effectiveness.interpretation, /does not prove physical success/i);
  assert.equal(result.safeguards.actionExecuted, false);
  assert.equal(result.safeguards.externalPublicationEnabled, false);
});

test('returns the explicit empty state and invents no recommendation', () => {
  const result = retrieveSystemicDecisionSupport({
    records: [record({ episodeId: 'episode-a', knowledgeId: 'knowledge-a', recommendation: '', action: '', dominantLoss: 'quality' })],
    currentContext: { cpsId: 'cpslai1', dominantLoss: 'performance', search: 'nonexistent intervention' },
  });
  assert.equal(result.status, 'NO_MATCHING_EXPERIENCE');
  assert.deepEqual(result.experiences, []);
  assert.deepEqual(result.recommendations, []);
});

test('explicit search finds persisted Learning, Reasoning and human decision fields including the selected record', () => {
  const stored = record({
    episodeId: 'episode-selected',
    knowledgeId: 'knowledge-selected',
    recommendation: 'Review current operating condition',
    action: 'INVESTIGATE_PERFORMANCE_LOSS',
    learningPattern: 'stable_operation',
    dominantLoss: 'performance',
  });
  const cases = [
    ['stable_operation', 'search_learning'],
    ['performance', 'search_reasoning'],
    ['INVESTIGATE_PERFORMANCE_LOSS', 'search_decisionHistory'],
  ];
  for (const [search, criterion] of cases) {
    const result = retrieveSystemicDecisionSupport({
      records: [stored],
      currentContext: { cpsId: 'cpslai1', search },
      currentEpisodeId: 'episode-selected',
      currentKnowledgeId: 'knowledge-selected',
    });
    assert.equal(result.status, 'MATCHING_EXPERIENCES_FOUND', search);
    assert.equal(result.experiences[0].knowledgeId, 'knowledge-selected', search);
    assert.ok(result.experiences[0].similarity.matchedCriteria.includes(criterion), search);
  }
});

test('explicit search requires a persisted field match even when contextual fields are similar', () => {
  const result = retrieveSystemicDecisionSupport({
    records: [record({ episodeId: 'episode-context', knowledgeId: 'knowledge-context', recommendation: 'Inspect drive', action: 'INSPECT' })],
    currentContext: {
      cpsId: 'cpslai1', dominantLoss: 'performance', learningPattern: 'performance_degradation',
      search: 'term_not_persisted_anywhere',
    },
  });
  assert.equal(result.status, 'NO_MATCHING_EXPERIENCE');
  assert.deepEqual(result.experiences, []);
});

test('missing, empty or invalid historical recommendations display as unavailable and are never promoted', () => {
  const invalidRecommendations = [undefined, null, {}, { text: '' }, { text: 'undefined' }, { unexpected: { nested: true } }];
  const records = invalidRecommendations.map((recommendation, index) => {
    const item = record({
      episodeId: `episode-invalid-${index}`,
      knowledgeId: `knowledge-invalid-${index}`,
      recommendation: '',
      action: 'INVESTIGATE_PERFORMANCE_LOSS',
    });
    item.projection.cognitive.recommendation = recommendation;
    return item;
  });
  const result = retrieveSystemicDecisionSupport({
    records,
    currentContext: { cpsId: 'cpslai1', search: 'performance' },
    limit: 10,
  });
  assert.equal(result.experiences.length, invalidRecommendations.length);
  assert.ok(result.experiences.every((experience) => experience.historicalRecommendation === null));
  assert.deepEqual(result.recommendations, []);
  assert.ok(result.experiences.every((experience) => experience.decisionHistory.length === 1));
});

test('read-only API consults the systemic store directly for all supported LAI CPS', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-level2-decision-'));
  temporaryDirectories.push(directory);
  const systemicFile = path.join(directory, 'systemic.json');
  const stored = record({
    episodeId: 'episode-api', knowledgeId: 'knowledge-api', recommendation: 'Inspect drive tension',
    action: 'INVESTIGATE_PERFORMANCE_LOSS', learningPattern: 'stable_operation',
  });
  fs.writeFileSync(systemicFile, JSON.stringify({ schemaVersion: '1.0', records: [stored] }));
  const originalBytes = fs.readFileSync(systemicFile);
  process.env.HCM_LEVEL2_STORE_PATH = systemicFile;
  const { GET } = await import(`../app/api/hcm/level2/decision-support/route.js?test=${Date.now()}`);

  const response = await GET(new Request('http://localhost/api/hcm/level2/decision-support?cpsId=cpslai1&dominantLoss=performance&recommendation=Inspect%20drive%20tension'));
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(payload.source, 'systemic_hcm_only');
  assert.equal(payload.decisionSupport.experiences[0].knowledgeId, 'knowledge-api');
  assert.deepEqual(fs.readFileSync(systemicFile), originalBytes);

  for (const search of ['stable_operation', 'performance', 'INVESTIGATE_PERFORMANCE_LOSS']) {
    const searchResponse = await GET(new Request(`http://localhost/api/hcm/level2/decision-support?cpsId=cpslai1&currentEpisodeId=episode-api&currentKnowledgeId=knowledge-api&search=${encodeURIComponent(search)}`));
    const searchPayload = await searchResponse.json();
    assert.equal(searchPayload.decisionSupport.status, 'MATCHING_EXPERIENCES_FOUND', search);
    assert.equal(searchPayload.decisionSupport.experiences[0].knowledgeId, 'knowledge-api', search);
  }

  const cpslai2 = await GET(new Request('http://localhost/api/hcm/level2/decision-support?cpsId=cpslai2&search=performance'));
  assert.equal(cpslai2.status, 200);
  const unsupported = await GET(new Request('http://localhost/api/hcm/level2/decision-support?cpsId=cpslai4'));
  assert.equal(unsupported.status, 400);
});

test('cross-CPS retrieval requires comparable persisted context and preserves origin', () => {
  const records = ['cpslai1', 'cpslai2', 'cpslai3'].map((cpsId, index) => record({
    cpsId,
    episodeId: `episode-${cpsId}`,
    knowledgeId: `knowledge-${cpsId}`,
    recommendation: 'Inspect shared performance loss',
    action: `INSPECT_${index + 1}`,
    dominantLoss: 'performance',
    learningPattern: 'performance_degradation',
  }));
  const result = retrieveSystemicDecisionSupport({
    records,
    scopeCpsIds: ['cpslai1', 'cpslai2', 'cpslai3'],
    currentContext: { cpsId: 'cpslai1', dominantLoss: 'performance', learningPattern: 'performance_degradation' },
    currentEpisodeId: 'episode-cpslai1',
    currentKnowledgeId: 'knowledge-cpslai1',
  });
  assert.deepEqual(result.experiences.map((item) => item.cpsId).sort(), ['cpslai2', 'cpslai3']);
  assert.ok(result.experiences.every((item) => !item.similarity.matchedCriteria.includes('same_cps')));
  assert.ok(result.experiences.every((item) => item.similarity.unmatchedCriteria.includes('same_cps')));

  const insufficient = retrieveSystemicDecisionSupport({ records, currentContext: { cpsId: 'cpslai1' } });
  assert.equal(insufficient.status, 'NO_MATCHING_EXPERIENCE');
});

test('registered PHYSICAL provenance is preserved without promoting synthetic records', () => {
  const physical = record({
    cpsId: 'cpslai2', episodeId: 'episode-physical', knowledgeId: 'knowledge-physical',
    recommendation: 'Inspect verified measurement', action: '', classification: 'PHYSICAL',
  });
  const result = retrieveSystemicDecisionSupport({
    records: [physical],
    scopeCpsIds: ['cpslai2'],
    currentContext: { cpsId: 'cpslai2', search: 'verified measurement' },
  });
  assert.deepEqual(result.experiences[0].provenance, ['PHYSICAL']);
});

test('analytics panel exposes read-only systemic experience retrieval and explicit no-match state', () => {
  const page = fs.readFileSync(new URL('../app/analytics-system/page.js', import.meta.url), 'utf8');
  assert.match(page, /Experience Retrieval &amp; Decision Support/);
  assert.match(page, /\/api\/hcm\/level2\/decision-support/);
  assert.match(page, /NO_MATCHING_EXPERIENCE/);
  assert.match(page, /Historical effectiveness does not prove physical success/);
});
