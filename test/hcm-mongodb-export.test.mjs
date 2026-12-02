import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildHcmMigrationPlan, readHcmSourceFiles, resolveHcmSourcePaths } from '../scripts/migrate-hcm-json-to-mongodb.mjs';
import {
  buildHcmMongoExportPlan,
  inspectHcmMongoForExport,
  runHcmMongoExportCli,
  writeHcmExportFiles,
} from '../scripts/export-hcm-mongodb-to-json.mjs';

const tempDirs = [];
const tempDir = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-hcm-mongo-export-'));
  tempDirs.push(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of tempDirs.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const fixture = () => {
  const episode = { episodeId: 'synthetic-episode', targetCps: 'cpslai1', status: 'closed', revision: 1, contextSnapshot: { source: 'synthetic', exact: { _id: 'historical-nested-id' } } };
  const event = { eventId: 'synthetic-event', episodeId: episode.episodeId, eventType: 'human_observation', content: { note: 'synthetic', contributor: { subject: 'operator-test' } } };
  const knowledge = { knowledgeId: 'synthetic-knowledge', cpsId: 'cpslai1', source: 'learning', episodeId: episode.episodeId, revision: 1, originalKnowledge: { prediction: { value: 1 }, provenance: { origin: 'synthetic' } } };
  const decision = { decisionId: 'synthetic-human-decision', episodeId: episode.episodeId, decisionType: 'human', contributor: { subject: 'operator-test' } };
  const effectiveness = { effectivenessId: 'synthetic-effectiveness', episodeId: episode.episodeId, evidenceProvenance: { classification: 'SYNTHETIC' }, result: 'effective' };
  const projectionBody = { identity: { cpsId: 'cpslai1', episodeId: episode.episodeId, knowledgeId: knowledge.knowledgeId }, origin: { episodeStatus: 'closed', knowledgeSource: 'learning' }, provenance: { source: 'synthetic' } };
  const projection = { recordId: 'cpslai1:synthetic-episode:synthetic-knowledge', identity: projectionBody.identity, revision: 1, signature: 'sig-1', firstSeenAt: '2026-01-01T00:00:00Z', lastSeenAt: '2026-01-01T00:00:00Z', projection: projectionBody, history: [{ revision: 1, signature: 'sig-1', recordedAt: '2026-01-01T00:00:00Z', projection: projectionBody }] };
  return {
    local: { episodes: [episode], events: [event], decisions: [decision], effectiveness: [effectiveness], knowledgeItems: [knowledge] },
    systemic: { schemaVersion: '1.0', records: [projection] },
  };
};

class FakeCollection {
  constructor() { this.documents = new Map(); }
  async insertOne(document) {
    if (this.documents.has(String(document._id))) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    this.documents.set(String(document._id), structuredClone(document));
  }
  async findOne(filter) { return structuredClone(this.documents.get(String(filter._id)) || null); }
  find() { return { toArray: async () => structuredClone([...this.documents.values()]) }; }
}
class FakeDb {
  constructor() { this.collections = new Map(); }
  collection(name) { if (!this.collections.has(name)) this.collections.set(name, new FakeCollection()); return this.collections.get(name); }
}
const seedDb = (sources) => {
  const db = new FakeDb();
  const plan = buildHcmMigrationPlan(sources);
  const idFields = { hcm_episodes: 'episodeId', hcm_events: 'eventId', hcm_knowledge: 'knowledgeId', hcm_decisions: 'decisionId', hcm_effectiveness: 'effectivenessId', hcm_level2_projections: 'recordId' };
  for (const [collection, documents] of Object.entries(plan.documents)) {
    for (const source of documents) {
      const document = { ...structuredClone(source), _id: source[idFields[collection]] };
      db.collection(collection).documents.set(document._id, document);
    }
  }
  return db;
};
const fakeClient = (db) => ({
  connect: async () => {}, close: async () => {},
  db: (name) => name === 'admin'
    ? { command: async () => ({ me: '127.0.0.1:27018', setName: 'rs-synthetic', isWritablePrimary: true }) }
    : db,
  startSession: () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} }),
});
const writeBaseline = (directory, sources) => {
  const paths = { local: path.join(directory, 'baseline-local.json'), systemic: path.join(directory, 'baseline-systemic.json') };
  fs.writeFileSync(paths.local, JSON.stringify(sources.local));
  fs.writeFileSync(paths.systemic, JSON.stringify(sources.systemic));
  return paths;
};

function addPostMigrationChanges(db) {
  const episodes = db.collection('hcm_episodes').documents;
  const episode = episodes.get('synthetic-episode');
  episodes.set('synthetic-episode', { ...episode, revision: 2, contextSnapshot: { ...episode.contextSnapshot, updatedAfterMigration: true }, _acsmRevision: 2 });
  const knowledgeDocs = db.collection('hcm_knowledge').documents;
  const knowledge = knowledgeDocs.get('synthetic-knowledge');
  knowledgeDocs.set('synthetic-knowledge', { ...knowledge, revision: 2, originalKnowledge: { ...knowledge.originalKnowledge, prediction: { value: 2 } }, humanCuration: { status: 'ANNOTATED', actor: 'synthetic-human' }, _acsmRevision: 2 });
  const decisions = db.collection('hcm_decisions').documents;
  decisions.set('synthetic-human-decision-2', { _id: 'synthetic-human-decision-2', decisionId: 'synthetic-human-decision-2', episodeId: 'synthetic-episode', decisionType: 'human', contributor: { subject: 'operator-test-2' }, _acsmRevision: 1, _acsmOrder: 1 });
  const effects = db.collection('hcm_effectiveness').documents;
  effects.set('synthetic-effectiveness-2', { _id: 'synthetic-effectiveness-2', effectivenessId: 'synthetic-effectiveness-2', episodeId: 'synthetic-episode', result: 'partially_effective', evidenceProvenance: { classification: 'SYNTHETIC', sequence: 2 }, _acsmRevision: 1, _acsmOrder: 1 });
  db.collection('hcm_events').documents.set('synthetic-event-2', { _id: 'synthetic-event-2', eventId: 'synthetic-event-2', episodeId: 'synthetic-episode', eventType: 'experience_learned', _acsmRevision: 1, _acsmOrder: 1 });
  const projectionDocs = db.collection('hcm_level2_projections').documents;
  const projection = projectionDocs.get('cpslai1:synthetic-episode:synthetic-knowledge');
  const nextBody = { ...projection.projection, provenance: { source: 'synthetic', updated: true } };
  projectionDocs.set(projection._id, { ...projection, revision: 2, signature: 'sig-2', lastSeenAt: '2026-01-02T00:00:00Z', projection: nextBody, history: [...projection.history, { revision: 2, signature: 'sig-2', recordedAt: '2026-01-02T00:00:00Z', projection: nextBody }] });
}

test('export plan reports post-migration inserts and updates while retaining domain revisions and provenance', () => {
  const baseline = fixture();
  const db = seedDb(baseline);
  addPostMigrationChanges(db);
  const currentLocal = {
    episodes: [...db.collection('hcm_episodes').documents.values()].sort((a, b) => a._acsmOrder - b._acsmOrder).map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc),
    events: [...db.collection('hcm_events').documents.values()].sort((a, b) => a._acsmOrder - b._acsmOrder).map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc),
    decisions: [...db.collection('hcm_decisions').documents.values()].sort((a, b) => a._acsmOrder - b._acsmOrder).map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc),
    effectiveness: [...db.collection('hcm_effectiveness').documents.values()].sort((a, b) => a._acsmOrder - b._acsmOrder).map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc),
    knowledgeItems: [...db.collection('hcm_knowledge').documents.values()].sort((a, b) => a._acsmOrder - b._acsmOrder).map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc),
  };
  const currentSystemic = { schemaVersion: '1.0', records: [...db.collection('hcm_level2_projections').documents.values()].map(({ _id, _acsmRevision, _acsmOrder, ...doc }) => doc) };
  const report = buildHcmMongoExportPlan({ local: currentLocal, systemic: currentSystemic, baselineLocal: baseline.local, baselineSystemic: baseline.systemic });
  assert.equal(report.blocking, false);
  assert.equal(report.postBaselineChangeCount, 6);
  assert.equal(report.changesSinceBaseline.hcm_episodes.modified.length, 1);
  assert.equal(report.changesSinceBaseline.hcm_knowledge.modified.length, 1);
  assert.equal(report.changesSinceBaseline.hcm_events.added.length, 1);
  assert.equal(report.changesSinceBaseline.hcm_decisions.added.length, 1);
  assert.equal(report.changesSinceBaseline.hcm_effectiveness.added.length, 1);
  assert.equal(report.changesSinceBaseline.hcm_level2_projections.modified.length, 1);
  assert.equal(report.stores.local.episodes[0].revision, 2);
  assert.equal(report.stores.local.knowledgeItems[0].originalKnowledge.prediction.value, 2);
  assert.equal(report.stores.local.knowledgeItems[0].humanCuration.actor, 'synthetic-human');
  assert.equal(report.stores.local.decisions[1].decisionType, 'human');
  assert.equal(report.stores.local.effectiveness[1].evidenceProvenance.sequence, 2);
  assert.equal(report.stores.systemic.records[0].revision, 2);
  assert.equal(report.stores.local.episodes[0].contextSnapshot.exact._id, 'historical-nested-id');
  for (const docs of [...Object.values(report.stores.local), report.stores.systemic.records]) {
    for (const document of docs) for (const field of ['_id', '_acsmRevision', '_acsmOrder']) assert.equal(Object.hasOwn(document, field), false);
  }
});

test('synthetic adapter readback and export files load through the legacy JSON repository shapes', async () => {
  const baseline = fixture();
  const db = seedDb(baseline);
  addPostMigrationChanges(db);
  const directory = tempDir();
  const baselinePaths = writeBaseline(directory, baseline);
  const client = fakeClient(db);
  const report = await inspectHcmMongoForExport({ db, client, baselinePaths });
  assert.equal(report.blocking, false);
  assert.equal(report.counts.hcm_episodes, 1);
  assert.equal(report.counts.hcm_events, 2);
  const outputDir = path.join(directory, 'rollback-export-001');
  const written = writeHcmExportFiles({ outputDir, baselinePaths, stores: report.stores, confirmCutoverWindow: true });
  const paths = resolveHcmSourcePaths({ env: { HCM_STORE_PATH: written['hcm-store.json'], HCM_LEVEL2_STORE_PATH: written['hcm-level2-store.json'] } });
  const loaded = readHcmSourceFiles(paths);
  assert.deepEqual(loaded.issues, []);
  assert.equal(loaded.local.episodes[0].revision, 2);
  assert.equal(loaded.local.knowledgeItems[0].originalKnowledge.prediction.value, 2);
  assert.equal(loaded.systemic.records[0].revision, 2);
  assert.equal(fs.existsSync(baselinePaths.local), true);
  assert.equal(fs.existsSync(baselinePaths.systemic), true);
  assert.deepEqual(Object.keys(written).sort(), ['hcm-level2-store.json', 'hcm-store.json']);
});

test('invalid references, duplicate identities/order and baseline deletions block export', () => {
  const baseline = fixture();
  const live = structuredClone(baseline);
  live.local.events[0].episodeId = 'missing-episode';
  live.local.decisions = [];
  const broken = buildHcmMongoExportPlan({ ...live, baselineLocal: baseline.local, baselineSystemic: baseline.systemic });
  assert.equal(broken.blocking, true);
  assert.ok(broken.issues.some((item) => item.code === 'EVENT_EPISODE_REFERENCE_MISSING'));
  assert.ok(broken.issues.some((item) => item.code === 'BASELINE_DOCUMENT_MISSING_FROM_MONGO'));
});

test('raw Mongo domain-ID mismatch and duplicate local order are reported as blocking', async () => {
  const baseline = fixture();
  const db = seedDb(baseline);
  const events = db.collection('hcm_events').documents;
  events.set('different-mongo-id', { _id: 'different-mongo-id', eventId: 'synthetic-event', episodeId: 'synthetic-episode', eventType: 'duplicate', _acsmRevision: 1, _acsmOrder: 0 });
  const decisions = db.collection('hcm_decisions').documents;
  const decision = decisions.get('synthetic-human-decision');
  decisions.set('synthetic-human-decision', { ...decision, _acsmOrder: 7 });
  const directory = tempDir();
  const baselinePaths = writeBaseline(directory, baseline);
  const report = await inspectHcmMongoForExport({ db, client: fakeClient(db), baselinePaths });
  assert.equal(report.blocking, true);
  assert.ok(report.integrity.mongoMetadataIssues.some((item) => item.code === 'MONGO_ID_MISMATCH'));
  assert.ok(report.issues.some((item) => item.code === 'DUPLICATE_DOMAIN_ID'));
  assert.ok(report.issues.some((item) => item.code === 'LOCAL_ORDER_MISSING_OR_INVALID' || item.code === 'DUPLICATE_ORDER'));
});

test('CLI defaults to dry-run, uses only the injected Mongo simulator, and requires cutover confirmation for export', async () => {
  const baseline = fixture();
  const directory = tempDir();
  const baselinePaths = writeBaseline(directory, baseline);
  const db = seedDb(baseline);
  const client = fakeClient(db);
  let connections = 0;
  let output = '';
  const common = ['--mongo-uri', 'mongodb://127.0.0.1:27018/?replicaSet=rs-synthetic', '--database', 'acsm_hcm_test', '--baseline-local', baselinePaths.local, '--baseline-systemic', baselinePaths.systemic];
  const code = await runHcmMongoExportCli({ args: common, cwd: directory, stdout: { write: (value) => { output += value; } }, clientFactory: async () => { connections += 1; return client; } });
  assert.equal(code, 0);
  assert.equal(JSON.parse(output).mode, 'dry-run');
  assert.equal(connections, 1);
  connections = 0;
  await assert.rejects(runHcmMongoExportCli({ args: ['--export', ...common, '--output-dir', path.join(directory, 'not-created')], cwd: directory, stdout: { write() {} }, clientFactory: async () => { connections += 1; return client; } }), (failure) => failure.code === 'EXPORT_CUTOVER_CONFIRMATION_REQUIRED');
  assert.equal(connections, 0);
});

test('explicit export requires a new output directory and never overwrites existing files', async () => {
  const baseline = fixture();
  const directory = tempDir();
  const baselinePaths = writeBaseline(directory, baseline);
  const db = seedDb(baseline);
  const outputDir = path.join(directory, 'existing-output');
  fs.mkdirSync(outputDir);
  const sentinel = path.join(outputDir, 'hcm-store.json');
  fs.writeFileSync(sentinel, 'preserve-me');
  let connections = 0;
  await assert.rejects(runHcmMongoExportCli({
    args: ['--export', '--confirm-cutover-window', '--output-dir', outputDir, '--mongo-uri', 'mongodb://127.0.0.1:27018/?replicaSet=rs-synthetic', '--database', 'acsm_hcm_test', '--baseline-local', baselinePaths.local, '--baseline-systemic', baselinePaths.systemic],
    cwd: directory, stdout: { write() {} }, clientFactory: async () => { connections += 1; return fakeClient(db); },
  }), (failure) => failure.code === 'EXPORT_DIRECTORY_MUST_NOT_EXIST');
  assert.equal(connections, 0);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'preserve-me');
});
