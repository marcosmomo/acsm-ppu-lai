import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startPhysicalLearningService } from '../index.js';

test('service publishes a retained physical recommendation after a new qualified cognitive result', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'cpslai1-recommendation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  class FakeMqtt extends EventEmitter {
    publications = [];
    subscribe(_topics, _options, callback) { callback(null, []); }
    publish(topic, payload, options, callback) { this.publications.push({ topic, payload: JSON.parse(payload), options }); callback?.(null); }
    end(_force, _options, callback) { callback?.(); }
  }
  const client = new FakeMqtt();
  const now = () => '2026-12-18T12:00:00.000Z';
  const currentModelEnvelope = { modelVersion: 'learning-v1-test', modelStatus: 'READY', updateState: 'IDLE', reconstruction: {}, learnedProfiles: {} };
  const model = {
    records: new Map(),
    envelope: () => currentModelEnvelope,
    reconstruct() {},
    ingest() { return { accepted: true, changed: true, envelope: currentModelEnvelope }; },
    toCheckpointState() { return { records: [], publishedModel: currentModelEnvelope }; },
  };
  const reasoning = {
    lastResult: null,
    observeCommunication() { return null; },
    evaluate() {
      this.lastResult = {
        contractVersion: 'CPSLAI1_PHYSICAL_REASONING_V1', cpsId: 'cpslai1', outputTopic: 'acsm/cpslai1/reasoning',
        reasoningId: 'reason-test-1', reasoningState: 'NORMAL', timestamp: now(), evaluatedAt: now(),
        modelVersion: currentModelEnvelope.modelVersion, modelStatus: 'READY', activityState: 'ACTIVE', communicationState: 'CURRENT',
        evidenceCount: 1, evidence: { references: [{ id: 'physical-evidence-1', timestamp: now() }] }, deviations: [], limitations: [],
      };
      return this.lastResult;
    },
    evaluateFreshness() { return null; },
  };
  const logger = { info() {}, warn() {}, error(message) { throw new Error(message); } };
  const config = {
    clientId: 'recommendation-test', physicalMqttUrl: 'mqtt://127.0.0.1:1883',
    checkpointPath: path.join(directory, 'checkpoint.json'), checkpointOverlapMs: 0,
    historyHours: 1, historyMaxPages: 1, historyPageSize: 10, maxPhysicalLearningRecords: 100,
    maxBootstrapBuffer: 10, reasoningCommunicationTimeoutMs: 300000, physicalLearningHeartbeatMs: 300000,
    physicalRecommendationEnabled: true, physicalPredictionEnabled: false,
  };
  const stop = await startPhysicalLearningService(config, {
    mqttConnect: () => client, now, logger, model, reasoning,
    fetch: async () => ({ ok: true, json: async () => ({ data: [], page: { nextCursor: null } }) }),
  });
  t.after(stop);
  const waitFor = async (predicate) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out waiting for cognitive bootstrap.');
  };
  client.emit('connect');
  await waitFor(() => client.publications.some((item) => item.topic === 'acsm/cpslai1/learning'));
  client.emit('message', 'cpslai1/oee', Buffer.from(JSON.stringify({ cpsId: 'cpslai1', timestamp: now(), oee: { current: 0.8 } })));
  await waitFor(() => client.publications.some((item) => item.topic === 'acsm/cpslai1/recommendation'));
  const published = client.publications.find((item) => item.topic === 'acsm/cpslai1/recommendation');
  assert.equal(published.options.retain, true);
  assert.equal(published.payload.contractVersion, 'CPSLAI1_PHYSICAL_RECOMMENDATION_V1');
  assert.equal(published.payload.recommendationState, 'NO_ACTION_REQUIRED');
  assert.equal(published.payload.reasoningId, 'reason-test-1');
  assert.equal(published.payload.modelVersion, 'learning-v1-test');
});
