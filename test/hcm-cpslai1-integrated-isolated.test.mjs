import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildCognitiveTrace } from '../lib/hcm/cognitiveTrace.mjs';
import { buildCpsLai1CognitiveProvenance } from '../lib/hcm/cognitiveProvenance.mjs';
import { normalizeCpsLai1Health, normalizeCpsLai1Prediction } from '../lib/hcm/cpsLai1EpisodeContext.mjs';
import { CognitiveAnalysis } from '../services/cps-lai-01-cognitive/cognitiveAnalysis.js';
import { OUTPUT_TOPIC } from '../services/cps-lai-01-cognitive/contracts.js';
import { loadConfig, startService } from '../services/cps-lai-01-cognitive/index.js';

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

class InMemoryMqttClient extends EventEmitter {
  constructor() {
    super();
    this.published = [];
    this.subscriptions = [];
    this.ended = false;
  }
  subscribe(topics, options, callback) {
    this.subscriptions.push(...topics);
    callback?.(null, topics.map((topic) => ({ topic, qos: options?.qos ?? 0 })));
  }
  publish(topic, payload, options, callback) {
    this.published.push({ topic, payload: JSON.parse(String(payload)), options });
    callback?.(null);
  }
  end(_force, _options, callback) {
    this.ended = true;
    callback?.();
  }
}

const request = (url, body) => new Request(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const bodyOf = async (response) => {
  const body = await response.json();
  assert.equal(response.ok, true, body?.error || `HTTP ${response.status}`);
  return body;
};

test('isolated synthetic CPS-LAI-01 chain persists, recovers and renders a complete cognitive episode', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-cpslai1-integrated-'));
  const repository = path.join(directory, 'hcm-store.json');
  process.env.HCM_STORE_PATH = repository;
  const client = new InMemoryMqttClient();
  const logs = [];
  const logger = Object.fromEntries(['info', 'warn', 'error'].map((level) => [level, (message) => logs.push({ level, message })]));

  try {
    const config = {
      ...loadConfig({
        CPSLAI1_COGNITIVE_ENABLED: 'true',
        MQTT_URL: 'mqtt://isolated.invalid:38883',
        COGNITIVE_MINIMUM_SAMPLES: '5',
        COGNITIVE_PUBLICATION_INTERVAL_MS: '30000',
      }),
      enabled: true,
      minimumSamples: 5,
      maxSamples: 10,
      bucketMs: 60000,
      horizonMs: 300000,
    };
    const stop = await startService(config, {
      mqttConnect: () => client,
      analysis: new CognitiveAnalysis(config),
      logger,
    });
    client.emit('connect');

    const syntheticSamples = [
      [0.96, 0.82, 0.99], [0.95, 0.78, 0.99], [0.94, 0.73, 0.98],
      [0.93, 0.68, 0.98], [0.92, 0.62, 0.97],
    ];
    for (const [index, [availability, performance, quality]] of syntheticSamples.entries()) {
      const timestamp = new Date(Date.UTC(2026, 9, 22, 14, index, 0)).toISOString();
      client.emit('message', 'cpslai1/oee', Buffer.from(JSON.stringify({
        cpsId: 'cpslai1', timestamp, indicatorClass: 'SYNTHETIC',
        source: 'NODE_RED_OPERATIONAL_EMULATOR',
        reference: `synthetic-window-${index + 1}`,
        evidenceStatus: 'CONTROLLED_SYNTHETIC_TEST',
        oee: { availability, performance, quality, current: availability * performance * quality },
      })));
      await nextTurn();
    }

    const publication = client.published.at(-1);
    assert.equal(publication.topic, OUTPUT_TOPIC);
    assert.equal(publication.payload.cpsId, 'cpslai1');
    assert.equal(publication.payload.learning.ready, true);
    assert.equal(publication.payload.prediction.state, 'generated');
    assert.equal(client.published.some(({ topic }) => /cmd|command|ppu|governance/i.test(topic)), false);

    // This is the same cognitive envelope consumed by CPSContext on acsm/cpslai1/learning.
    const contextEnvelope = structuredClone(publication.payload);
    contextEnvelope.health = {
      value: 0.74, state: 'attention', timestamp: contextEnvelope.timestamp,
      classification: 'SYNTHETIC', source: 'CONTROLLED_HEALTH_EMULATOR',
      reference: 'synthetic-health-1', confidence: 0.91,
    };
    contextEnvelope.sourceMetadata = {
      ...contextEnvelope.sourceMetadata,
      source: 'NODE_RED_OPERATIONAL_EMULATOR',
      latestOeeProvenance: {
        classification: 'SYNTHETIC', source: 'NODE_RED_OPERATIONAL_EMULATOR',
        timestamp: contextEnvelope.timestamp, reference: 'synthetic-window-5', confidence: 1,
      },
    };
    const health = normalizeCpsLai1Health(contextEnvelope.health);
    const prediction = normalizeCpsLai1Prediction(contextEnvelope.prediction);
    const provenance = buildCpsLai1CognitiveProvenance(contextEnvelope);
    assert.equal(health.provenance.classification, 'SYNTHETIC');
    assert.equal(provenance.evidence.classification, 'SYNTHETIC');
    assert.equal(provenance.learning.classification, 'INFERRED');

    const openRoute = await import(`../app/api/hcm/episode/open/route.js?integrated=${Date.now()}`);
    const knowledgeRoute = await import(`../app/api/hcm/knowledge/route.js?integrated=${Date.now()}`);
    const eventRoute = await import(`../app/api/hcm/event/route.js?integrated=${Date.now()}`);
    const decisionRoute = await import(`../app/api/hcm/decision/route.js?integrated=${Date.now()}`);
    const effectivenessRoute = await import(`../app/api/hcm/effectiveness/route.js?integrated=${Date.now()}`);
    const associateRoute = await import(`../app/api/hcm/knowledge/[knowledgeId]/associate/route.js?integrated=${Date.now()}`);
    const episodeRoute = await import(`../app/api/hcm/episode/[episodeId]/route.js?integrated=${Date.now()}`);

    const episodePayload = {
      trigger: 'synthetic_integrated_validation', source: 'cps', targetCps: 'cpslai1',
      oee: contextEnvelope.sourceMetadata.latestIndicators.oee, targetOEE: 0.85,
      health, recommendation: contextEnvelope.recommendation.text,
      risk: contextEnvelope.reasoning.riskLevel,
      contextSnapshot: { ...contextEnvelope, health, provenance },
    };
    const opened = await bodyOf(await openRoute.POST(request('http://isolated/api/hcm/episode/open', episodePayload)));
    assert.equal(opened.reused, false);
    const episodeId = opened.episode.episodeId;
    const reopened = await bodyOf(await openRoute.POST(request('http://isolated/api/hcm/episode/open', episodePayload)));
    assert.equal(reopened.reused, true);
    assert.equal(reopened.episode.episodeId, episodeId);

    const knowledge = await bodyOf(await knowledgeRoute.POST(request('http://isolated/api/hcm/knowledge', {
      cpsId: 'cpslai1', source: 'level1', timestamp: contextEnvelope.timestamp,
      originalKnowledge: {
        observed: { health }, oee: contextEnvelope.sourceMetadata.latestIndicators,
        learning: contextEnvelope.learning, reasoning: contextEnvelope.reasoning,
        prediction, recommendation: contextEnvelope.recommendation, provenance,
      },
    })));
    const knowledgeId = knowledge.knowledgeItem.knowledgeId;
    const associated = await bodyOf(await associateRoute.POST(
      request(`http://isolated/api/hcm/knowledge/${knowledgeId}/associate`, { episodeId }),
      { params: Promise.resolve({ knowledgeId }) },
    ));
    assert.equal(associated.knowledgeItem.episodeId, episodeId);

    for (const [eventType, content] of [
      ['learning', { ...contextEnvelope.learning, provenance: provenance.learning }],
      ['reasoning', { ...contextEnvelope.reasoning, provenance: provenance.reasoning }],
      ['prediction', { ...prediction, provenance: provenance.prediction }],
      ['recommendation', { ...contextEnvelope.recommendation, provenance: provenance.recommendation }],
    ]) {
      await bodyOf(await eventRoute.POST(request('http://isolated/api/hcm/event', {
        episodeId, source: 'cps', eventType, content,
      })));
    }
    const observation = await bodyOf(await eventRoute.POST(request('http://isolated/api/hcm/event', {
      episodeId, source: 'acsm1', eventType: 'human_observation', contributionType: 'human',
      content: { contributionType: 'human', observedBy: 'integration-reviewer', observation: 'Controlled synthetic trace reviewed.' },
    })));
    assert.equal(observation.event.content.contributor.trust, 'DECLARED');

    const decision = await bodyOf(await decisionRoute.POST(request('http://isolated/api/hcm/decision', {
      episodeId, targetCps: 'cpslai1', decisionType: 'human', decidedBy: 'integration-reviewer',
      action: 'continue_observation', rationale: 'Synthetic validation only; no physical execution.',
    })));
    assert.equal(decision.decision.contributor.trust, 'DECLARED');

    const feedback = await bodyOf(await eventRoute.POST(request('http://isolated/api/hcm/event', {
      episodeId, source: 'acsm1', eventType: 'feedback', contributionType: 'human',
      content: { contributionType: 'human', observedBy: 'integration-reviewer', observation: 'Synthetic metrics improved in the controlled after window.' },
    })));
    const beforeMetrics = { availability: 0.92, performance: 0.62, quality: 0.97, oee: 0.553288 };
    const afterMetrics = { availability: 0.94, performance: 0.72, quality: 0.98, oee: 0.663264 };
    const effectiveness = await bodyOf(await effectivenessRoute.POST(request('http://isolated/api/hcm/effectiveness', {
      episodeId, beforeMetrics, afterMetrics,
      evidenceProvenance: {
        before: {
          classification: 'SYNTHETIC',
          scenario: 'cpslai1-controlled-before-after-validation',
          source: 'NODE_RED_OPERATIONAL_EMULATOR synthetic OEE stream',
          reference: 'cpslai1 synthetic window samples 1 through 5 before review',
          interval: { from: '2026-10-22T14:00:00.000Z', to: '2026-10-22T14:04:00.000Z' },
        },
        after: {
          classification: 'SYNTHETIC',
          scenario: 'cpslai1-controlled-before-after-validation',
          source: 'NODE_RED_OPERATIONAL_EMULATOR synthetic OEE stream',
          reference: 'cpslai1 synthetic window samples 6 through 10 after review',
          interval: { from: '2026-10-22T14:05:00.000Z', to: '2026-10-22T14:09:00.000Z' },
        },
      },
      notes: 'Controlled synthetic before/after windows; no physical action.',
    })));
    assert.equal(effectiveness.effectiveness.feedbackEventId, feedback.event.eventId);
    assert.equal(effectiveness.effectiveness.result, 'effective');

    const recovered = await bodyOf(await episodeRoute.GET(
      new Request(`http://isolated/api/hcm/episode/${episodeId}`),
      { params: Promise.resolve({ episodeId }) },
    ));
    const complete = recovered.episode;
    assert.equal(complete.knowledgeItems[0].knowledgeId, knowledgeId);
    assert.deepEqual(
      ['learning', 'reasoning', 'prediction', 'recommendation', 'human_observation', 'feedback', 'effectiveness']
        .every((kind) => complete.events.some((event) => event.eventType === kind)),
      true,
    );
    assert.equal(complete.health.provenance.classification, 'SYNTHETIC');
    assert.equal(complete.events.find((event) => event.eventType === 'prediction').content.provenance.classification, 'INFERRED');

    const trace = buildCognitiveTrace({ episode: complete, knowledgeItems: complete.knowledgeItems });
    assert.equal(trace.find((step) => step.label === 'Provenance').value.evidence.classification, 'SYNTHETIC');
    assert.equal(trace.find((step) => step.label === 'Human Observation').value.contributor.trust, 'DECLARED');
    for (const label of ['Health', 'Learning', 'Reasoning', 'Prediction', 'Recommendation', 'Decision', 'Feedback', 'Effectiveness']) {
      assert.ok(trace.find((step) => step.label === label)?.value, `${label} missing from Cognitive Trace`);
    }

    await stop();
    assert.equal(client.ended, true);
    const restartScript = [
      "import { getEpisode } from './services/memory/cognitiveEpisodicMemoryService.js';",
      `const episode = getEpisode(${JSON.stringify(episodeId)});`,
      "console.log(JSON.stringify({episodeId:episode?.episodeId,status:episode?.status,knowledge:episode?.knowledgeItems?.length,events:episode?.events?.length,decisions:episode?.decisions?.length,effectiveness:episode?.effectiveness?.length}));",
    ].join('');
    const restarted = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', restartScript], {
      cwd: process.cwd(), env: { ...process.env, HCM_STORE_PATH: repository }, encoding: 'utf8',
    }).trim());
    assert.deepEqual(restarted, {
      episodeId, status: 'closed', knowledge: 1, events: complete.events.length, decisions: 1, effectiveness: 1,
    });

    console.log('[HCM_INTEGRATED_ARTIFACT]', JSON.stringify({
      repository: path.basename(repository), episodeId, status: complete.status,
      targetCps: complete.targetCps, provenance: complete.contextSnapshot.provenance.evidence.classification,
      knowledgeId, eventTypes: complete.events.map((event) => event.eventType),
      humanObservation: { trust: observation.event.content.contributor.trust, classification: observation.event.content.provenance.classification },
      restartRecovery: restarted,
      externalPublishes: client.published.map(({ topic }) => topic),
    }));

    const contextSource = fs.readFileSync('context/CPSContext.js', 'utf8');
    assert.match(contextSource, /acsm\/\+\/learning/);
    assert.match(contextSource, /topic\.endsWith\('\/learning'\)/);
    assert.match(contextSource, /normalizeLocalIntelligencePayload\(parsed, topic\)/);
    assert.match(contextSource, /buildCpsLai1CognitiveProvenance\(normalized\)/);
    assert.match(contextSource, /HCM_API_BASE}\/episode\/open/);
    assert.match(contextSource, /HCM_API_BASE}\/knowledge/);
    assert.equal(logs.some(({ level }) => level === 'error'), false);
  } finally {
    delete process.env.HCM_STORE_PATH;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
