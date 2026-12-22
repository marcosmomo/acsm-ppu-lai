import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import * as joining from '../services/cps-lai-02-cognitive/index.js';
import * as sorting from '../services/cps-lai-03-cognitive/index.js';

const baseTime = Date.parse('2026-10-23T12:00:00.000Z');
const sample = (cpsId, index, performance = 0.9, classification = 'SYNTHETIC') => ({
  cpsId,
  timestamp: new Date(baseTime + index * 60_000).toISOString(),
  availability: 0.92,
  performance,
  quality: 0.96,
  oee: 0.92 * performance * 0.96,
  indicatorClass: classification,
  source: `${cpsId}-isolated-synthetic-fixture`,
  reference: `${cpsId}-sample-${index}`,
});

for (const [label, service, cpsId, station] of [
  ['Joining', joining, 'cpslai2', 'Joining Station'],
  ['Sorting', sorting, 'cpslai3', 'Sorting Station'],
]) {
  test(`${label} produces evidence-bounded cognition with explicit provenance`, () => {
    const analysis = new service.CognitiveAnalysis({ minimumSamples: 5, now: () => new Date('2026-10-23T13:00:00.000Z') });
    let result;
    [0.92, 0.88, 0.81, 0.72, 0.61].forEach((performance, index) => {
      result = analysis.ingest(`${cpsId}/oee`, sample(cpsId, index, performance));
    });
    assert.equal(result.cpsId, cpsId);
    assert.equal(result.station, station);
    assert.equal(result.learning.ready, true);
    assert.ok(result.learning.patterns.includes('performance_degradation'));
    assert.equal(result.reasoning.dominantLoss, 'performance');
    assert.equal(result.prediction.state, 'not_generated');
    assert.equal(result.prediction.reason, 'physical_target_unconfirmed');
    assert.equal(result.recommendation.state, 'not_generated');
    assert.equal(result.recommendation.execution, 'not_applicable');
    assert.match(result.recommendation.rationale, /target.*semantics.*not confirmed/i);
    assert.equal(result.sourceMetadata.latestOeeProvenance.classification, 'SYNTHETIC');
    for (const block of ['learning', 'reasoning', 'prediction', 'recommendation']) {
      assert.equal(result[block].provenance.classification, 'INFERRED');
      assert.ok(result[block].provenance.evidenceReferences.length >= 5);
    }
    assert.doesNotMatch(JSON.stringify(result), /\/cmd|physical cause is confirmed/i);
  });

  test(`${label} blocks cognition without enough qualified evidence`, () => {
    const analysis = new service.CognitiveAnalysis({ minimumSamples: 5 });
    analysis.ingest(`${cpsId}/oee`, sample(cpsId, 0, 0.9, 'UNKNOWN'));
    analysis.ingest(`${cpsId}/oee`, sample(cpsId, 1, 0.8));
    const result = analysis.ingest(`${cpsId}/oee`, sample(cpsId, 2, 0.7));
    assert.equal(result.learning.state, 'insufficient_evidence');
    assert.equal(result.prediction.state, 'not_generated');
    assert.equal(result.recommendation.state, 'not_generated');
    assert.equal(result.recommendation.recommendedAction, 'NOT_AVAILABLE');
    assert.equal(result.evidence.rejected[0].reason, 'unqualified_provenance');
    assert.throws(() => analysis.ingest(`${cpsId}/oee`, sample(cpsId === 'cpslai2' ? 'cpslai3' : 'cpslai2', 3)), /belong/);
  });

  test(`${label} runtime is disabled by default and has read/advisory topics only`, async () => {
    assert.equal(service.loadConfig({}).enabled, false);
    await assert.rejects(() => service.startService(service.loadConfig({})), /disabled by default/);
    class Client extends EventEmitter {
      subscriptions = [];
      publications = [];
      subscribe(topics) { this.subscriptions.push(...topics); }
      publish(topic, payload, options) { this.publications.push({ topic, payload: JSON.parse(payload), options }); }
      end(_force, _options, callback) { callback(); }
    }
    const client = new Client();
    const config = { ...service.loadConfig({ [`${cpsId.toUpperCase()}_COGNITIVE_ENABLED`]: 'true' }), enabled: true, minimumSamples: 2 };
    const stop = await service.startService(config, { mqttConnect: () => client });
    client.emit('connect');
    client.emit('message', `${cpsId}/oee`, Buffer.from(JSON.stringify(sample(cpsId, 0))));
    assert.deepEqual(client.subscriptions, service.CONTRACT.inputTopics);
    assert.ok(client.subscriptions.every((topic) => !topic.includes('/cmd')));
    assert.equal(client.publications[0].topic, `acsm/${cpsId}/learning`);
    assert.equal(client.publications[0].options.retain, false);
    await stop();
  });
}
