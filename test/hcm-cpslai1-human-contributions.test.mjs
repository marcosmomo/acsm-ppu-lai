import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildCognitiveTrace } from '../lib/hcm/cognitiveTrace.mjs';
import { resolveHumanContributor } from '../lib/hcm/cognitiveProvenance.mjs';

test('human contributor contract separates authenticated, declared and absent identities', () => {
  assert.deepEqual(resolveHumanContributor({
    authenticatedIdentity: {
      verifiedByServer: true,
      source: 'SERVER_SESSION',
      subject: 'operator-auth',
      authenticationId: 'session-42',
    },
    declaredIdentity: 'spoofed-client-name',
  }), {
    subject: 'operator-auth', authenticationId: 'session-42', identitySource: 'SERVER_SESSION',
    trust: 'AUTHENTICATED', authenticated: true,
  });
  assert.equal(resolveHumanContributor({ declaredIdentity: 'operator-declared' }).trust, 'DECLARED');
  assert.deepEqual(resolveHumanContributor(), {
    identitySource: 'NONE', trust: 'UNATTRIBUTED', authenticated: false,
  });
});

test('CPS-LAI-01 contributions retain HUMAN provenance, links and immutable original knowledge', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-human-'));
  const repository = path.join(directory, 'hcm-store.json');
  process.env.HCM_STORE_PATH = repository;
  try {
    const service = await import(`../services/memory/cognitiveEpisodicMemoryService.js?human=${Date.now()}`);
    const episodeId = service.openEpisode({
      trigger: 'human-trace-test', targetCps: 'cpslai1', source: 'acsm1',
      contextSnapshot: { cpsId: 'cpslai1' },
    }).episode.episodeId;
    const originalKnowledge = { learning: { pattern: 'stable' }, evidence: { reference: 'input-1' } };
    const knowledge = service.registerKnowledgeItem({
      cpsId: 'cpslai1', source: 'level1', episodeId, originalKnowledge,
    }).knowledgeItem;

    const declaredDecision = service.registerDecision({
      episodeId, targetCps: 'cpslai1', decidedBy: 'operator-declared',
      action: 'observe', rationale: 'Declared review.',
    }).decision;
    assert.equal(declaredDecision.contributor.trust, 'DECLARED');
    assert.equal(declaredDecision.contributor.authenticated, false);
    assert.equal(declaredDecision.provenance.classification, 'HUMAN');

    const authenticatedDecision = service.registerDecision({
      episodeId, targetCps: 'cpslai1', decidedBy: 'client-claim',
      action: 'continue', rationale: 'Authenticated review.',
    }, { authenticatedIdentity: {
      verifiedByServer: true, source: 'SERVER_SESSION', subject: 'operator-auth', authenticationId: 'session-42',
    } }).decision;
    assert.equal(authenticatedDecision.decidedBy, 'operator-auth');
    assert.equal(authenticatedDecision.contributor.trust, 'AUTHENTICATED');
    assert.equal(authenticatedDecision.authenticationId, 'session-42');

    assert.throws(() => service.registerDecision({
      episodeId, targetCps: 'cpslai1', action: 'observe', rationale: 'No identity.',
    }), /operator identity/);

    const observation = service.registerEvent({
      episodeId, eventType: 'human_observation', source: 'acsm1', content: { observation: 'Visual inspection.' },
    }).event;
    assert.equal(observation.content.contributor.trust, 'UNATTRIBUTED');
    assert.equal(observation.content.provenance.classification, 'HUMAN');
    assert.equal('origin' in observation.content.provenance, false);

    const feedback = service.registerEvent({
      episodeId, eventType: 'feedback', source: 'acsm1', contributionType: 'human',
      content: { observedBy: 'observer-declared', observation: 'Output was stable.' },
    }).event;
    assert.equal(feedback.content.contributor.trust, 'DECLARED');

    const curation = service.curateKnowledgeItem(knowledge.knowledgeId, {
      status: 'ANNOTATED', comment: 'Retain with context.',
    }).knowledgeItem;
    assert.equal(curation.humanCuration.curatedBy, null);
    assert.equal(curation.humanCuration.contributor.trust, 'UNATTRIBUTED');
    assert.equal(curation.humanCuration.provenance.classification, 'HUMAN');
    assert.deepEqual(curation.originalKnowledge, originalKnowledge);

    const recovered = service.getEpisode(episodeId);
    assert.equal(recovered.knowledgeItems[0].episodeId, episodeId);
    assert.equal(recovered.events.some((event) => event.eventType === 'knowledge_curated'), true);
    assert.equal(buildCognitiveTrace({ episode: recovered })
      .find((step) => step.label === 'Human Observation').value.observation, 'Visual inspection.');
  } finally {
    delete process.env.HCM_STORE_PATH;
  }
});

test('historical human records without trust metadata remain recoverable', () => {
  const trace = buildCognitiveTrace({ episode: {
    episodeId: 'legacy-episode',
    decisions: [{ decidedBy: 'legacy-operator', action: 'observe' }],
    events: [{ eventType: 'feedback', content: { observedBy: 'legacy-observer' } }],
  } });
  assert.equal(trace.find((step) => step.label === 'Decision').value.decidedBy, 'legacy-operator');
  assert.equal(trace.find((step) => step.label === 'Feedback').value.observedBy, 'legacy-observer');
});

test('human-contribution API routes pass server identity context instead of trusting body fields', () => {
  const eventRoute = fs.readFileSync('app/api/hcm/event/route.js', 'utf8');
  const decisionRoute = fs.readFileSync('app/api/hcm/decision/route.js', 'utf8');
  const curationRoute = fs.readFileSync('app/api/hcm/knowledge/[knowledgeId]/curation/route.js', 'utf8');
  for (const route of [eventRoute, decisionRoute, curationRoute]) {
    assert.match(route, /authenticatedIdentity:\s*request\.authenticatedIdentity \|\| request\.auth \|\| null/);
  }
});
