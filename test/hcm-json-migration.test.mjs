import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  applyHcmMigrationPlan,
  buildHcmMigrationPlan,
  inspectHcmMigrationSources,
  normalizedDocumentHash,
  readHcmSourceFiles,
  reconcileHcmMigrationPlan,
  resolveHcmSourcePaths,
  runHcmMigrationCli,
  validateHcmMigrationDestination,
} from '../scripts/migrate-hcm-json-to-mongodb.mjs';
import { createHcmMongoPersistence } from '../lib/acsm/hcmMongoPersistence.mjs';

const tempDirs = [];
const withoutTechnicalMetadata = ({ _acsmRevision, _acsmOrder, ...document }) => document;
const tempDir = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-migration-test-'));
  tempDirs.push(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of tempDirs.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const fixture = () => {
  const episode = { episodeId: 'synthetic-episode-1', status: 'closed', targetCps: 'cpslai1', contextSnapshot: { testRun: 'synthetic-only' } };
  const event = { eventId: 'synthetic-event-1', episodeId: episode.episodeId, eventType: 'human_observation', source: 'acsm1', content: { observation: 'synthetic observation', contributor: { subject: 'simulated-operator', authenticated: false }, provenance: { classification: 'SYNTHETIC' } } };
  const knowledge = { knowledgeId: 'synthetic-knowledge-1', cpsId: 'cpslai1', source: 'learning', episodeId: episode.episodeId, originalKnowledge: { provenance: { classification: 'SYNTHETIC', evidenceReferences: ['fixture:synthetic-only'] }, learning: { pattern: 'synthetic-pattern' }, exactPayload: { keep: true } } };
  const decision = { decisionId: 'synthetic-decision-1', episodeId: episode.episodeId, decisionType: 'human', decidedBy: 'simulated-operator', contributor: { subject: 'simulated-operator' }, provenance: { classification: 'SYNTHETIC' } };
  const effectiveness = { effectivenessId: 'synthetic-effectiveness-1', episodeId: episode.episodeId, feedbackEventId: event.eventId, evidenceProvenance: { before: { classification: 'SYNTHETIC' }, after: { classification: 'SYNTHETIC' } } };
  const projectedBody = { identity: { cpsId: 'cpslai1', episodeId: episode.episodeId, knowledgeId: knowledge.knowledgeId }, origin: { episodeStatus: 'closed', knowledgeSource: 'learning' }, provenance: { classification: 'SYNTHETIC' } };
  const projection = { recordId: 'cpslai1:synthetic-episode-1:synthetic-knowledge-1', identity: { cpsId: 'cpslai1', episodeId: episode.episodeId, knowledgeId: knowledge.knowledgeId }, revision: 1, signature: 'synthetic-hash', firstSeenAt: '2026-01-01T00:00:00Z', lastSeenAt: '2026-01-01T00:00:00Z', projection: projectedBody, history: [{ revision: 1, signature: 'synthetic-hash', recordedAt: '2026-01-01T00:00:00Z', projection: projectedBody }] };
  return {
    local: { episodes: [episode], events: [event], knowledgeItems: [knowledge], decisions: [decision], effectiveness: [effectiveness] },
    systemic: { schemaVersion: '1.0', records: [projection] },
  };
};

class FakeCollection {
  constructor() { this.documents = new Map(); }
  async insertOne(document) {
    if (this.documents.has(String(document._id))) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    this.documents.set(String(document._id), structuredClone(document));
    return { insertedId: document._id };
  }
  async findOne(filter) { return structuredClone(this.documents.get(String(filter._id)) || null); }
  find() { return { toArray: async () => structuredClone([...this.documents.values()]) }; }
  async replaceOne(filter, replacement) {
    const existing = this.documents.get(String(filter._id));
    if (!existing) return { matchedCount: 0 };
    for (const [key, value] of Object.entries(filter)) {
      if (key === '_id') continue;
      if (value && typeof value === 'object' && '$exists' in value) {
        if ((existing[key] !== undefined) !== value.$exists) return { matchedCount: 0 };
      } else if (existing[key] !== value) return { matchedCount: 0 };
    }
    this.documents.set(String(replacement._id), structuredClone(replacement));
    return { matchedCount: 1 };
  }
}
class FakeDb {
  constructor() { this.collections = new Map(); }
  collection(name) { if (!this.collections.has(name)) this.collections.set(name, new FakeCollection()); return this.collections.get(name); }
  listCollections() { return { toArray: async () => [...this.collections.keys()].map((name) => ({ name })) }; }
  async createCollection(name) { this.collection(name); }
}

test('canonical HCM paths resolve configured and project-default paths to absolute locations', () => {
  const configured = resolveHcmSourcePaths({ env: { HCM_STORE_PATH: 'history/local.json', HCM_LEVEL2_STORE_PATH: 'level2/systemic.json' }, cwd: 'C:/fixture/project' });
  assert.equal(configured.local, path.resolve('C:/fixture/project/history/local.json'));
  assert.equal(configured.systemic, path.resolve('C:/fixture/project/level2/systemic.json'));
  assert.equal(configured.localMode, 'configured');
  const defaults = resolveHcmSourcePaths({ env: {}, cwd: '/fixture/project' });
  assert.equal(defaults.local, path.resolve('/fixture/project/data/hcm-store.json'));
  assert.equal(defaults.systemic, path.resolve('/fixture/project/data/hcm-level2-store.json'));
  assert.equal(defaults.systemicMode, 'project-default');
});

test('maps six synthetic source collections faithfully and inventories provenance, human records, revisions and history', () => {
  const sources = fixture();
  const plan = buildHcmMigrationPlan({ ...sources, paths: { local: '/synthetic/hcm.json', systemic: '/synthetic/level2.json' } });
  assert.equal(plan.blocking, false);
  assert.deepEqual(plan.counts, {
    hcm_episodes: 1, hcm_events: 1, hcm_knowledge: 1, hcm_decisions: 1, hcm_effectiveness: 1, hcm_level2_projections: 1,
  });
  assert.deepEqual(withoutTechnicalMetadata(plan.documents.hcm_episodes[0]), sources.local.episodes[0]);
  assert.deepEqual(withoutTechnicalMetadata(plan.documents.hcm_events[0]), sources.local.events[0]);
  assert.deepEqual(plan.documents.hcm_knowledge[0].originalKnowledge, sources.local.knowledgeItems[0].originalKnowledge);
  assert.deepEqual(plan.documents.hcm_level2_projections[0].history, sources.systemic.records[0].history);
  assert.deepEqual(plan.quality.humanContributions, { observations: 1, feedback: 0, decisions: 1, curatedKnowledge: 0, missingContributor: 0 });
  assert.equal(plan.quality.systemicHistory.valid, 1);
  assert.equal(plan.normalizedHashes.hcm_knowledge.length, 64);
  assert.deepEqual(plan.issues, []);
});

test('legacy local migration metadata preserves list order, first CAS update and normalized historical hashes', async () => {
  const sources = fixture();
  sources.local.episodes.push({ episodeId: 'synthetic-open-episode', status: 'open', targetCps: 'cpslai2' });
  sources.local.events.push({ eventId: 'synthetic-event-2', episodeId: 'synthetic-episode-1', eventType: 'system' });
  sources.local.knowledgeItems[0]._acsmRevision = 7;
  sources.local.knowledgeItems[0]._acsmOrder = 99;
  const originalEpisodeHash = normalizedDocumentHash('hcm_episodes', 'episodeId', sources.local.episodes[0]);
  const plan = buildHcmMigrationPlan(sources);

  assert.deepEqual(plan.documents.hcm_episodes.map(({ episodeId, _acsmRevision, _acsmOrder }) => ({ episodeId, _acsmRevision, _acsmOrder })), [
    { episodeId: 'synthetic-episode-1', _acsmRevision: 1, _acsmOrder: 0 },
    { episodeId: 'synthetic-open-episode', _acsmRevision: 1, _acsmOrder: 1 },
  ]);
  assert.deepEqual(plan.documents.hcm_events.map(({ _acsmOrder }) => _acsmOrder), [0, 1]);
  assert.equal(plan.documents.hcm_knowledge[0]._acsmRevision, 7);
  assert.equal(plan.documents.hcm_knowledge[0]._acsmOrder, 0);
  assert.equal(plan.documents.hcm_level2_projections[0]._acsmRevision, undefined);
  assert.equal(plan.documents.hcm_level2_projections[0]._acsmOrder, 0);
  assert.equal(normalizedDocumentHash('hcm_level2_projections', 'recordId', plan.documents.hcm_level2_projections[0]),
    normalizedDocumentHash('hcm_level2_projections', 'recordId', sources.systemic.records[0]));
  assert.equal(normalizedDocumentHash('hcm_episodes', 'episodeId', plan.documents.hcm_episodes[0]), originalEpisodeHash);
  assert.equal(plan.documents.hcm_episodes[1].status, 'open');

  const db = new FakeDb();
  await applyHcmMigrationPlan(db, plan);
  const reconciliation = await reconcileHcmMigrationPlan(db, plan);
  assert.equal(reconciliation.ok, true);
  const client = { startSession: () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} }) };
  const adapter = createHcmMongoPersistence({ db, client });
  const stale = await adapter.loadLocalStore();
  const current = await adapter.loadLocalStore();
  assert.deepEqual(current.episodes.map(({ episodeId }) => episodeId), ['synthetic-episode-1', 'synthetic-open-episode']);
  current.episodes[0].contextSnapshot.updatedByTest = true;
  await adapter.saveLocalStore(current);
  const stored = await db.collection('hcm_episodes').findOne({ _id: 'synthetic-episode-1' });
  assert.equal(stored._acsmRevision, 2);
  assert.equal(stored._acsmOrder, 0);
  assert.equal((await adapter.loadLocalStore()).episodes[1].status, 'open');
  await assert.rejects(adapter.saveLocalStore(stale), (error) => error.code === 'HCM_MONGODB_CONCURRENT_UPDATE');
});

test('reports duplicate IDs, dangling references and malformed systemic history as blocking inconsistencies', () => {
  const sources = fixture();
  sources.local.events.push({ ...sources.local.events[0] });
  sources.local.decisions[0].episodeId = 'synthetic-missing-episode';
  sources.systemic.records[0].history = [];
  const plan = buildHcmMigrationPlan(sources);
  const codes = new Set(plan.issues.map((entry) => entry.code));
  assert.equal(plan.blocking, true);
  assert.ok(codes.has('DUPLICATE_ID'));
  assert.ok(codes.has('DECISION_EPISODE_REFERENCE_MISSING'));
  assert.ok(codes.has('SYSTEMIC_HISTORY_INVALID'));
  assert.ok(plan.quality.referenceIssueCount >= 1);
});

test('reads only explicitly configured synthetic files and default CLI dry-run never connects to MongoDB', async () => {
  const directory = tempDir();
  const sources = fixture();
  const localPath = path.join(directory, 'local.json');
  const systemicPath = path.join(directory, 'systemic.json');
  fs.writeFileSync(localPath, JSON.stringify(sources.local));
  fs.writeFileSync(systemicPath, JSON.stringify(sources.systemic));
  const before = [fs.readFileSync(localPath), fs.readFileSync(systemicPath)];
  const paths = resolveHcmSourcePaths({ env: { HCM_STORE_PATH: localPath, HCM_LEVEL2_STORE_PATH: systemicPath }, cwd: directory });
  const loaded = readHcmSourceFiles(paths);
  assert.deepEqual(loaded.issues, []);
  const report = inspectHcmMigrationSources({ env: { HCM_STORE_PATH: localPath, HCM_LEVEL2_STORE_PATH: systemicPath }, cwd: directory });
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.sourcePaths.local.path, path.resolve(localPath));
  assert.equal(report.counts.hcm_events, 1);
  let output = '';
  let connections = 0;
  const code = await runHcmMigrationCli({
    args: [], env: { HCM_STORE_PATH: localPath, HCM_LEVEL2_STORE_PATH: systemicPath }, cwd: directory,
    stdout: { write: (value) => { output += value; } },
    clientFactory: () => { connections += 1; throw new Error('dry-run must not connect'); },
  });
  assert.equal(code, 0);
  assert.equal(connections, 0);
  assert.equal(JSON.parse(output).mode, 'dry-run');
  assert.deepEqual(fs.readFileSync(localPath), before[0]);
  assert.deepEqual(fs.readFileSync(systemicPath), before[1]);
});

test('requires explicit replica-set URI, port and non-CPS target database for apply', () => {
  const accepted = validateHcmMigrationDestination({ uri: 'mongodb://127.0.0.1:27018/?replicaSet=rs-test', database: 'acsm_hcm_test' });
  assert.deepEqual({ host: accepted.host, port: accepted.port, replicaSet: accepted.replicaSet, database: accepted.database }, { host: '127.0.0.1', port: 27018, replicaSet: 'rs-test', database: 'acsm_hcm_test' });
  assert.throws(() => validateHcmMigrationDestination({ uri: 'mongodb://127.0.0.1:27018', database: 'acsm_hcm_test' }), /REPLICA_SET_REQUIRED/);
  assert.throws(() => validateHcmMigrationDestination({ uri: 'mongodb://127.0.0.1:27018/acsm_hcm_test?replicaSet=rs-test', database: 'acsm_db' }), /DATABASE_MISMATCH/);
  assert.throws(() => validateHcmMigrationDestination({ uri: 'mongodb://127.0.0.1:27018/?replicaSet=rs-test', database: 'cpslai2_db' }), /CPS_DATABASE_FORBIDDEN/);
  assert.throws(() => validateHcmMigrationDestination({ uri: 'mongodb://127.0.0.1/?replicaSet=rs-test', database: 'acsm_hcm_test' }), /HOST_AND_PORT/);
});

test('CLI apply connects only after explicit destination validation and PRIMARY verification', async () => {
  const directory = tempDir();
  const sources = fixture();
  const localPath = path.join(directory, 'local.json');
  const systemicPath = path.join(directory, 'systemic.json');
  fs.writeFileSync(localPath, JSON.stringify(sources.local));
  fs.writeFileSync(systemicPath, JSON.stringify(sources.systemic));
  const env = { HCM_STORE_PATH: localPath, HCM_LEVEL2_STORE_PATH: systemicPath };
  const destinationDb = new FakeDb();
  let connections = 0;
  let output = '';
  const client = {
    async connect() { connections += 1; },
    async close() {},
    db(name) { return name === 'admin' ? { command: async () => ({ me: '127.0.0.1:27018', setName: 'rs-test', isWritablePrimary: true }) } : destinationDb; },
  };
  const code = await runHcmMigrationCli({
    args: ['--apply', '--mongo-uri', 'mongodb://127.0.0.1:27018/?replicaSet=rs-test', '--database', 'acsm_hcm_test'],
    env, cwd: directory, stdout: { write: (value) => { output += value; } }, clientFactory: async () => client,
  });
  assert.equal(code, 0);
  assert.equal(connections, 1);
  assert.equal(JSON.parse(output).applied.created, 6);

  const wrongPrimary = new FakeDb();
  let wrongWrites = 0;
  const wrongClient = {
    async connect() {}, async close() {},
    db(name) { return name === 'admin' ? { command: async () => ({ me: '127.0.0.1:27018', setName: 'other-rs', isWritablePrimary: false }) } : wrongPrimary; },
  };
  await assert.rejects(runHcmMigrationCli({
    args: ['--apply', '--mongo-uri', 'mongodb://127.0.0.1:27018/?replicaSet=rs-test', '--database', 'acsm_hcm_test'],
    env, cwd: directory, stdout: { write() {} }, clientFactory: async () => wrongClient,
  }), /TOPOLOGY_MISMATCH/);
  for (const collection of wrongPrimary.collections.values()) wrongWrites += collection.documents.size;
  assert.equal(wrongWrites, 0);
});

test('apply is resumable and idempotent, reconciles normalized hashes and never overwrites conflicts', async () => {
  const plan = buildHcmMigrationPlan(fixture());
  const db = new FakeDb();
  const first = await applyHcmMigrationPlan(db, plan);
  assert.equal(first.created, 6);
  assert.equal(first.alreadyPresent, 0);
  assert.equal(first.reconciliation.ok, true);
  assert.equal(first.reconciliation.references.ok, true);
  assert.equal(first.reconciliation.references.missing, 0);
  const second = await applyHcmMigrationPlan(db, plan);
  assert.equal(second.created, 0);
  assert.equal(second.alreadyPresent, 6);
  assert.equal(second.reconciliation.matched, 6);
  const original = await db.collection('hcm_knowledge').findOne({ _id: 'synthetic-knowledge-1' });
  db.collection('hcm_knowledge').documents.set('synthetic-knowledge-1', { ...original, originalKnowledge: { changed: 'preexisting divergent content' } });
  const conflictBefore = await db.collection('hcm_knowledge').findOne({ _id: 'synthetic-knowledge-1' });
  await assert.rejects(applyHcmMigrationPlan(db, plan), /IDEMPOTENCY_CONFLICT/);
  assert.deepEqual(await db.collection('hcm_knowledge').findOne({ _id: 'synthetic-knowledge-1' }), conflictBefore);
  const driftedPlan = structuredClone(plan);
  driftedPlan.documents.hcm_knowledge[0].originalKnowledge.learning.pattern = 'different-source-content';
  const reconciliation = await reconcileHcmMigrationPlan(db, driftedPlan);
  assert.equal(reconciliation.ok, false);
  assert.equal(reconciliation.collections.hcm_knowledge.mismatched, 1);
});

test('refuses migration apply when source integrity checks fail', async () => {
  const sources = fixture();
  sources.local.events[0].episodeId = 'missing-episode';
  const plan = buildHcmMigrationPlan(sources);
  await assert.rejects(applyHcmMigrationPlan(new FakeDb(), plan), (error) => error.code === 'HCM_MIGRATION_SOURCE_INTEGRITY_FAILED');
});
