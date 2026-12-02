import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  associateKnowledgeItem,
  getEpisode,
  openEpisode,
  registerDecision,
  registerEffectiveness,
  registerEvent,
  registerKnowledgeItem,
} from '../services/memory/cognitiveEpisodicMemoryService.js';

const withStore = async (run) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-consolidation-'));
  const previous = process.env.HCM_STORE_PATH;
  process.env.HCM_STORE_PATH = path.join(root, 'store.json');
  fs.writeFileSync(
    process.env.HCM_STORE_PATH,
    JSON.stringify({ episodes: [], events: [], decisions: [], effectiveness: [], knowledgeItems: [] }),
    'utf8'
  );
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
};

const open = (targetCps = 'cpslai1', trigger = 'performance_degradation') =>
  openEpisode({
    trigger,
    targetCps,
    source: 'acsm1',
    metrics: { availability: 0.98, performance: 0.62, quality: 0.99, oee: 0.6015 },
  }).episode;

const knowledge = (cpsId = 'cpslai1', source = 'level1') =>
  registerKnowledgeItem({
    cpsId,
    source,
    originalKnowledge: {
      level: source,
      learning: { learningPattern: 'performance_degradation' },
      reasoning: { dominantLoss: 'performance', recommendation: 'Inspect the drive.' },
    },
  }).knowledgeItem;

const feedback = (episodeId) =>
  registerEvent({
    episodeId,
    source: 'acsm1',
    eventType: 'feedback',
    content: { observation: 'Post-return operational window recorded.' },
  }).event;

const metrics = {
  beforeMetrics: { availability: 0.98, performance: 0.62, quality: 0.99, oee: 0.6015 },
  afterMetrics: { availability: 0.98, performance: 0.78, quality: 0.99, oee: 0.7568 },
  evidenceProvenance: {
    before: { classification: 'SYNTHETIC', scenario: 'controlled conveyor regression', source: 'isolated HCM test fixture', reference: 'fixture-before-window', interval: { from: '2026-10-22T10:00:00Z', to: '2026-10-22T10:05:00Z' } },
    after: { classification: 'SYNTHETIC', scenario: 'controlled conveyor regression', source: 'isolated HCM test fixture', reference: 'fixture-after-window', interval: { from: '2026-10-22T10:10:00Z', to: '2026-10-22T10:15:00Z' } },
  },
};

test('associates Level 1 knowledge to an open episode and is idempotent', () =>
  withStore(() => {
    const episode = open();
    const item = knowledge();
    const associated = associateKnowledgeItem(item.knowledgeId, { episodeId: episode.episodeId });
    assert.equal(associated.reused, false);
    assert.equal(associated.knowledgeItem.episodeId, episode.episodeId);
    assert.equal(associated.episode.knowledgeItems[0].knowledgeId, item.knowledgeId);

    const repeated = associateKnowledgeItem(item.knowledgeId, { episodeId: episode.episodeId });
    assert.equal(repeated.reused, true);
    assert.equal(repeated.episode.knowledgeItems.length, 1);
  }));

test('associates learning and reasoning knowledge without rewriting their source', () =>
  withStore(() => {
    for (const source of ['learning', 'reasoning']) {
      const episode = open('cpslai1', `${source}_knowledge`);
      const item = knowledge('cpslai1', source);
      const associated = associateKnowledgeItem(item.knowledgeId, { episodeId: episode.episodeId });
      assert.equal(associated.knowledgeItem.source, source);
      assert.equal(associated.knowledgeItem.episodeId, episode.episodeId);
      assert.ok(associated.knowledgeItem.associatedAt);
    }
  }));

test('deduplicates repeated cognitive knowledge and preserves its original payload', () =>
  withStore(() => {
    const originalKnowledge = {
      schemaVersion: '1.1',
      timestamp: '2026-10-26T12:00:00.000Z',
      modelVersion: 'cpslai1-cognitive-v1',
      outputTopic: 'acsm/cpslai1/learning',
      learning: { state: 'monitoring' },
      reasoning: { state: 'available' },
      prediction: { state: 'generated', expected: { oee: 0.72 } },
      recommendation: { state: 'generated' },
      evidenceWindow: { from: '2026-10-26T11:55:00.000Z', to: '2026-10-26T12:00:00.000Z' },
      sourceMetadata: { source: 'cpslai1-local-cognitive-service' },
      functionalImpact: { operationalAuthority: 'advisory_only' },
      provenance: { classification: 'INFERRED', evidenceReferences: ['oee-window-1'] },
    };
    const first = registerKnowledgeItem({ cpsId: 'cpslai1', source: 'reasoning', originalKnowledge });
    const repeated = registerKnowledgeItem({ cpsId: 'cpslai1', source: 'reasoning', originalKnowledge });
    assert.equal(repeated.reused, true);
    assert.equal(repeated.knowledgeItem.knowledgeId, first.knowledgeItem.knowledgeId);
    assert.equal(repeated.knowledgeItem.seenCount, 2);
    assert.deepEqual(repeated.knowledgeItem.originalKnowledge, originalKnowledge);
  }));

test('rejects missing episode, divergent CPS, closed episode and reassociation', () =>
  withStore(() => {
    const item = knowledge();
    const validEpisode = open('cpslai1', 'knowledge_validation');
    assert.throws(
      () => associateKnowledgeItem('missing-knowledge', { episodeId: validEpisode.episodeId }),
      { status: 404 }
    );
    const wrongLevel = knowledge('cpslai1', 'level2');
    assert.throws(
      () => associateKnowledgeItem(wrongLevel.knowledgeId, { episodeId: validEpisode.episodeId }),
      { status: 422 }
    );
    assert.throws(
      () => associateKnowledgeItem(item.knowledgeId, { episodeId: 'missing' }),
      { status: 404 }
    );

    const divergent = open('cpslai2', 'cps_mismatch');
    assert.throws(
      () => associateKnowledgeItem(item.knowledgeId, { episodeId: divergent.episodeId }),
      { status: 409 }
    );

    const first = open('cpslai1', 'first_episode');
    associateKnowledgeItem(item.knowledgeId, { episodeId: first.episodeId });
    const second = open('cpslai1', 'second_episode');
    assert.throws(
      () => associateKnowledgeItem(item.knowledgeId, { episodeId: second.episodeId }),
      { status: 409 }
    );

    const closedItem = knowledge('cpslai2');
    feedback(divergent.episodeId);
    registerEffectiveness({ episodeId: divergent.episodeId, ...metrics });
    assert.throws(
      () => associateKnowledgeItem(closedItem.knowledgeId, { episodeId: divergent.episodeId }),
      { status: 409 }
    );
  }));

test('persists an explicit human decision and prefers trusted server identity', () =>
  withStore(() => {
    const episode = open();
    assert.throws(
      () => registerDecision({ episodeId: episode.episodeId, action: 'maintenance', rationale: 'Evidence.' }),
      { status: 400 }
    );

    const result = registerDecision(
      {
        episodeId: episode.episodeId,
        decisionType: 'human',
        decidedBy: 'untrusted-body-value',
        decidedAt: '2026-10-16T12:00:00.000Z',
        targetCps: 'cpslai1',
        action: 'controlled_maintenance',
        rationale: 'Performance degradation confirmed by the operator.',
      },
      {
        authenticatedIdentity: {
          verifiedByServer: true,
          source: 'SERVER_SESSION',
          subject: 'operator-validated-01',
          authenticationId: 'session-01',
        },
      }
    );
    assert.equal(result.decision.decisionType, 'human');
    assert.equal(result.decision.decidedBy, 'operator-validated-01');
    assert.equal(result.decision.decidedAt, '2026-10-16T12:00:00.000Z');
    assert.equal(result.decision.authenticationId, 'session-01');
    assert.equal(result.decision.targetCps, 'cpslai1');
  }));

test('requires real feedback, records effectiveness once and never synthesizes feedback', () =>
  withStore(() => {
    const episode = open();
    assert.throws(
      () => registerEffectiveness({ episodeId: episode.episodeId, ...metrics }),
      { status: 409 }
    );

    const feedbackEvent = feedback(episode.episodeId);
    const result = registerEffectiveness({ episodeId: episode.episodeId, ...metrics });
    assert.equal(result.reused, undefined);
    assert.equal(result.effectiveness.feedbackEventId, feedbackEvent.eventId);
    assert.equal(result.effectiveness.performanceGain, 0.16);
    assert.equal(result.episode.status, 'closed');
    assert.equal(result.episode.events.filter((event) => event.eventType === 'feedback').length, 1);

    const repeated = registerEffectiveness({ episodeId: episode.episodeId, ...metrics });
    assert.equal(repeated.reused, true);
    assert.equal(repeated.episode.effectiveness.length, 1);
    assert.equal(repeated.episode.events.filter((event) => event.eventType === 'feedback').length, 1);
  }));

test('backend rejects out-of-range effectiveness metrics and preserves explicit provenance', () =>
  withStore(() => {
    const episode = open();
    feedback(episode.episodeId);
    for (const invalid of [5, -2, 1.5]) {
      assert.throws(
        () => registerEffectiveness({
          episodeId: episode.episodeId,
          beforeMetrics: { oee: invalid },
          afterMetrics: { oee: 0.72 },
        }),
        /between 0 and 1/
      );
    }
    const result = registerEffectiveness({
      episodeId: episode.episodeId,
      beforeMetrics: { availability: 0.9, performance: 0.7, quality: 0.95, oee: 0.65 },
      afterMetrics: { availability: 0.92, performance: 0.8, quality: 0.96, oee: 0.72 },
      evidenceProvenance: {
        before: { classification: 'SYNTHETIC', scenario: 'controlled conveyor degradation', source: 'Node-RED scenario runner', reference: 'simulator run before', interval: { from: '2026-10-22T10:00:00Z', to: '2026-10-22T10:05:00Z' } },
        after: { classification: 'SYNTHETIC', scenario: 'controlled conveyor degradation', source: 'Node-RED scenario runner', reference: 'simulator run after', interval: { from: '2026-10-22T10:10:00Z', to: '2026-10-22T10:15:00Z' } },
      },
    });
    assert.equal(result.effectiveness.oeeGain, 0.07);
    assert.equal(result.effectiveness.evidenceProvenance.before.classification, 'SYNTHETIC');
  }));

test('backend rejects an unverified physical classification before writing effectiveness', () =>
  withStore(() => {
    const episode = open();
    feedback(episode.episodeId);
    assert.throws(() => registerEffectiveness({
      episodeId: episode.episodeId,
      beforeMetrics: { oee: 0.65 }, afterMetrics: { oee: 0.72 },
      evidenceProvenance: {
        before: { classification: 'PHYSICAL', source: 'OPC UA historian', reference: 'physical-before-record', interval: { from: '2026-10-22T10:00:00Z', to: '2026-10-22T10:05:00Z' } },
        after: { classification: 'PHYSICAL', source: 'OPC UA historian', reference: 'physical-after-record', interval: { from: '2026-10-22T10:10:00Z', to: '2026-10-22T10:15:00Z' } },
      },
    }), /verified acquisition metadata/);
    assert.equal(getEpisode(episode.episodeId).effectiveness.length, 0);
  }));

test('recovers a complete episode with associated knowledge and real lifecycle records', () =>
  withStore(() => {
    const episode = open();
    const item = knowledge();
    associateKnowledgeItem(item.knowledgeId, { episodeId: episode.episodeId });
    registerDecision({
      episodeId: episode.episodeId,
      decisionType: 'human',
      decidedBy: 'operator-experiment-01',
      action: 'controlled_maintenance',
      rationale: 'Confirmed degradation.',
    });
    feedback(episode.episodeId);
    registerEffectiveness({ episodeId: episode.episodeId, ...metrics });

    const complete = getEpisode(episode.episodeId);
    assert.equal(complete.knowledgeItems[0].knowledgeId, item.knowledgeId);
    assert.equal(complete.decisions.length, 1);
    assert.equal(complete.chain.feedback.length, 1);
    assert.equal(complete.effectiveness.length, 1);

  }));

test('recovers historical episodes whose records predate the consolidated fields', () =>
  withStore(() => {
    fs.writeFileSync(
      process.env.HCM_STORE_PATH,
      JSON.stringify({
        episodes: [{
          episodeId: 'historical-episode',
          status: 'closed',
          startedAt: '2026-01-01T00:00:00.000Z',
          closedAt: '2026-01-01T01:00:00.000Z',
          trigger: 'legacy',
          targetCps: 'cpslai1',
          contextSnapshot: {},
        }],
        events: [],
        decisions: [{
          decisionId: 'historical-decision',
          episodeId: 'historical-episode',
          timestamp: '2026-01-01T00:30:00.000Z',
          action: 'legacy_action',
        }],
        effectiveness: [],
        knowledgeItems: [],
      }),
      'utf8'
    );
    const recovered = getEpisode('historical-episode');
    assert.equal(recovered.decisions[0].decisionId, 'historical-decision');
    assert.deepEqual(recovered.knowledgeItems, []);
    assert.deepEqual(recovered.effectiveness, []);
  }));
