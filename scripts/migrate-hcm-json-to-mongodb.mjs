#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { insertAcsmIdempotent, validateAcsmMongoConfig } from '../lib/acsm/mongodbPersistence.mjs';

export const HCM_MIGRATION_COLLECTIONS = Object.freeze([
  ['episodes', 'hcm_episodes', 'episodeId'],
  ['events', 'hcm_events', 'eventId'],
  ['knowledgeItems', 'hcm_knowledge', 'knowledgeId'],
  ['decisions', 'hcm_decisions', 'decisionId'],
  ['effectiveness', 'hcm_effectiveness', 'effectivenessId'],
  ['systemicRecords', 'hcm_level2_projections', 'recordId'],
]);

const LOCAL_FIELDS = Object.freeze(['episodes', 'events', 'knowledgeItems', 'decisions', 'effectiveness']);
const FORBIDDEN_DATABASES = new Set(['cpslai1_db', 'cpslai2_db', 'cpslai3_db']);
const clone = (value) => structuredClone(value);
const asArray = (value) => Array.isArray(value) ? value : [];
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};
const hash = (value) => crypto.createHash('sha256').update(stableStringify(value)).digest('hex');
const normalizePath = (value, fallback, cwd) => path.resolve(cwd, value || fallback);

export function resolveHcmSourcePaths({ env = process.env, cwd = process.cwd() } = {}) {
  const local = normalizePath(env.HCM_STORE_PATH, path.join('data', 'hcm-store.json'), cwd);
  const systemic = normalizePath(env.HCM_LEVEL2_STORE_PATH, path.join('data', 'hcm-level2-store.json'), cwd);
  return Object.freeze({
    local,
    systemic,
    localMode: env.HCM_STORE_PATH ? 'configured' : 'project-default',
    systemicMode: env.HCM_LEVEL2_STORE_PATH ? 'configured' : 'project-default',
  });
}

const readJson = (file, issues, sourceName) => {
  if (!fs.existsSync(file)) {
    issues.push({ severity: 'error', code: 'SOURCE_FILE_MISSING', source: sourceName, path: file });
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    issues.push({ severity: 'error', code: 'SOURCE_JSON_INVALID', source: sourceName, path: file, message: error.message });
    return null;
  }
};

export function readHcmSourceFiles(paths) {
  const issues = [];
  if (path.resolve(paths.local) === path.resolve(paths.systemic)) {
    issues.push({ severity: 'error', code: 'SOURCE_PATHS_MUST_BE_DISTINCT', path: paths.local });
  }
  const local = readJson(paths.local, issues, 'local');
  const systemic = readJson(paths.systemic, issues, 'systemic');
  for (const field of LOCAL_FIELDS) {
    if (local && !Array.isArray(local[field])) {
      issues.push({ severity: 'error', code: 'LOCAL_COLLECTION_INVALID', collection: field, path: paths.local });
    }
  }
  if (systemic && (systemic.schemaVersion !== '1.0' || !Array.isArray(systemic.records))) {
    issues.push({ severity: 'error', code: 'SYSTEMIC_STORE_INVALID', path: paths.systemic });
  }
  return { local, systemic, issues };
}

const idOf = (document, idField) => {
  const value = document?.[idField] ?? document?._id;
  return value === undefined || value === null ? '' : String(value).trim();
};
const hasKeyDeep = (value, key) => {
  if (!value || typeof value !== 'object') return false;
  if (!Array.isArray(value) && Object.hasOwn(value, key)) return true;
  return Object.values(value).some((entry) => hasKeyDeep(entry, key));
};
const normalizedDocument = (collection, idField, source) => {
  const document = clone(source);
  const id = idOf(document, idField);
  delete document._id;
  // Mongo identity and HCM adapter bookkeeping are not historical content.
  delete document._acsmRevision;
  delete document._acsmOrder;
  return { id, document };
};
export const normalizedDocumentHash = (collection, idField, source) =>
  hash({ collection, ...normalizedDocument(collection, idField, source) });

const issue = (issues, code, details = {}) => issues.push({ severity: 'error', code, ...details });

export function buildHcmMigrationPlan({ local, systemic, paths, sourceIssues = [] } = {}) {
  const issues = [...sourceIssues];
  const localStore = local || {};
  const systemicStore = systemic || {};
  const docsByCollection = Object.fromEntries(HCM_MIGRATION_COLLECTIONS.map(([, collection]) => [collection, []]));
  const sourceGroups = [
    ['episodes', 'hcm_episodes', 'episodeId', asArray(localStore.episodes), true],
    ['events', 'hcm_events', 'eventId', asArray(localStore.events), true],
    ['knowledgeItems', 'hcm_knowledge', 'knowledgeId', asArray(localStore.knowledgeItems), true],
    ['decisions', 'hcm_decisions', 'decisionId', asArray(localStore.decisions), true],
    ['effectiveness', 'hcm_effectiveness', 'effectivenessId', asArray(localStore.effectiveness), true],
    ['systemicRecords', 'hcm_level2_projections', 'recordId', asArray(systemicStore.records), false],
  ];
  const counts = {};
  const hashes = {};
  const idsByCollection = {};
  const revisionStats = {};
  const provenanceStats = {};

  for (const [sourceName, collection, idField, sourceDocuments, local] of sourceGroups) {
    const seen = new Map();
    const ids = [];
    let revisionPresent = 0;
    let revisionMissing = 0;
    let revisionInvalid = 0;
    let provenancePresent = 0;
    let provenanceMissing = 0;
    for (const [index, source] of sourceDocuments.entries()) {
      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        issue(issues, 'DOCUMENT_INVALID', { collection, index });
        continue;
      }
      const id = idOf(source, idField);
      if (!id) issue(issues, 'DOCUMENT_ID_MISSING', { collection, idField, index });
      else if (seen.has(id)) issue(issues, 'DUPLICATE_ID', { collection, id, indexes: [seen.get(id), index] });
      else seen.set(id, index);
      if (id && source._id !== undefined && String(source._id) !== id) {
        issue(issues, 'DOCUMENT_MONGO_ID_MISMATCH', { collection, id, mongoId: String(source._id) });
      }
      ids.push(id);
      if (source.revision === undefined || source.revision === null) revisionMissing += 1;
      else if (Number.isInteger(source.revision) && source.revision > 0) revisionPresent += 1;
      else {
        revisionInvalid += 1;
        issue(issues, 'REVISION_INVALID', { collection, id, revision: source.revision });
      }
      if (hasKeyDeep(source, 'provenance') || hasKeyDeep(source, 'evidenceProvenance')) provenancePresent += 1;
      else provenanceMissing += 1;
      const migrated = clone(source);
      if (local && (migrated._acsmRevision === undefined || migrated._acsmRevision === null)) migrated._acsmRevision = 1;
      migrated._acsmOrder = index;
      docsByCollection[collection].push(migrated);
    }
    idsByCollection[collection] = ids;
    counts[collection] = sourceDocuments.length;
    revisionStats[collection] = { present: revisionPresent, missing: revisionMissing, invalid: revisionInvalid };
    provenanceStats[collection] = { present: provenancePresent, missing: provenanceMissing };
    const normalized = docsByCollection[collection].map((document) => ({
      id: idOf(document, idField),
      hash: normalizedDocumentHash(collection, idField, document),
    })).sort((a, b) => a.id.localeCompare(b.id));
    hashes[collection] = hash(normalized);
  }

  const episodeIds = new Set(idsByCollection.hcm_episodes.filter(Boolean));
  const eventIds = new Set(idsByCollection.hcm_events.filter(Boolean));
  const knowledgeIds = new Set(idsByCollection.hcm_knowledge.filter(Boolean));
  for (const event of docsByCollection.hcm_events) {
    if (!event.episodeId || !episodeIds.has(String(event.episodeId))) issue(issues, 'EVENT_EPISODE_REFERENCE_MISSING', { id: idOf(event, 'eventId'), episodeId: event.episodeId || null });
  }
  for (const decision of docsByCollection.hcm_decisions) {
    if (!decision.episodeId || !episodeIds.has(String(decision.episodeId))) issue(issues, 'DECISION_EPISODE_REFERENCE_MISSING', { id: idOf(decision, 'decisionId'), episodeId: decision.episodeId || null });
  }
  for (const effectiveness of docsByCollection.hcm_effectiveness) {
    if (!effectiveness.episodeId || !episodeIds.has(String(effectiveness.episodeId))) issue(issues, 'EFFECTIVENESS_EPISODE_REFERENCE_MISSING', { id: idOf(effectiveness, 'effectivenessId'), episodeId: effectiveness.episodeId || null });
    if (effectiveness.feedbackEventId && !eventIds.has(String(effectiveness.feedbackEventId))) issue(issues, 'EFFECTIVENESS_FEEDBACK_REFERENCE_MISSING', { id: idOf(effectiveness, 'effectivenessId'), feedbackEventId: effectiveness.feedbackEventId });
  }
  for (const knowledge of docsByCollection.hcm_knowledge) {
    if (knowledge.episodeId && !episodeIds.has(String(knowledge.episodeId))) issue(issues, 'KNOWLEDGE_EPISODE_REFERENCE_MISSING', { id: idOf(knowledge, 'knowledgeId'), episodeId: knowledge.episodeId });
    if (!Object.hasOwn(knowledge, 'originalKnowledge')) issue(issues, 'ORIGINAL_KNOWLEDGE_MISSING', { id: idOf(knowledge, 'knowledgeId') });
  }

  const episodesById = new Map(docsByCollection.hcm_episodes.map((episode) => [String(episode.episodeId), episode]));
  const systemicHistory = { records: counts.hcm_level2_projections, valid: 0, invalid: 0, entries: 0 };
  const validEpisodeStatuses = new Set(['open', 'closed', 'timeout']);
  for (const episode of docsByCollection.hcm_episodes) {
    if (!validEpisodeStatuses.has(String(episode.status || '').toLowerCase())) {
      issue(issues, 'EPISODE_STATUS_INVALID', { episodeId: episode.episodeId || null, status: episode.status || null });
    }
  }
  for (const record of docsByCollection.hcm_level2_projections) {
    const identity = record.identity || {};
    const expectedId = `${identity.cpsId}:${identity.episodeId}:${identity.knowledgeId}`;
    if (!identity.cpsId || !identity.episodeId || !identity.knowledgeId || String(record.recordId) !== expectedId) {
      issue(issues, 'SYSTEMIC_IDENTITY_INVALID', { recordId: record.recordId || null, expectedId });
    }
    if (!episodeIds.has(String(identity.episodeId || ''))) issue(issues, 'PROJECTION_EPISODE_REFERENCE_MISSING', { recordId: record.recordId || null, episodeId: identity.episodeId || null });
    if (!knowledgeIds.has(String(identity.knowledgeId || ''))) issue(issues, 'PROJECTION_KNOWLEDGE_REFERENCE_MISSING', { recordId: record.recordId || null, knowledgeId: identity.knowledgeId || null });
    const episode = episodesById.get(String(identity.episodeId || ''));
    if (episode && !['closed', 'timeout'].includes(String(episode.status || '').toLowerCase())) {
      issue(issues, 'PROJECTION_EPISODE_NOT_FINALIZED', { recordId: record.recordId, status: episode.status || null });
    }
    if (episode && record.projection?.origin?.episodeStatus && String(record.projection.origin.episodeStatus).toLowerCase() !== String(episode.status).toLowerCase()) {
      issue(issues, 'PROJECTION_EPISODE_STATUS_MISMATCH', { recordId: record.recordId, recordStatus: record.projection.origin.episodeStatus, episodeStatus: episode.status });
    }
    if (record.projection?.identity && stableStringify(record.projection.identity) !== stableStringify(identity)) {
      issue(issues, 'PROJECTION_IDENTITY_MISMATCH', { recordId: record.recordId });
    }
    const history = asArray(record.history);
    systemicHistory.entries += history.length;
    const historyValid = Number.isInteger(record.revision) && record.revision > 0 && history.length === record.revision &&
      history.every((entry, index) => entry?.revision === index + 1) && history.at(-1)?.revision === record.revision &&
      history.at(-1)?.signature === record.signature &&
      (!history.at(-1)?.projection || stableStringify(history.at(-1).projection) === stableStringify(record.projection));
    if (historyValid) systemicHistory.valid += 1;
    else {
      systemicHistory.invalid += 1;
      issue(issues, 'SYSTEMIC_HISTORY_INVALID', { recordId: record.recordId || null, revision: record.revision ?? null, historyEntries: history.length });
    }
  }

  const humanContributions = {
    observations: docsByCollection.hcm_events.filter((event) => event.eventType === 'human_observation').length,
    feedback: docsByCollection.hcm_events.filter((event) => event.eventType === 'feedback' && (event.contributionType === 'human' || event.content?.contributionType === 'human')).length,
    decisions: docsByCollection.hcm_decisions.filter((decision) => String(decision.decisionType || '').toLowerCase() === 'human').length,
    curatedKnowledge: docsByCollection.hcm_knowledge.filter((item) => item.humanCuration || asArray(item.curationHistory).length).length,
    missingContributor: docsByCollection.hcm_events.filter((event) =>
      (event.eventType === 'human_observation' || event.eventType === 'feedback' && (event.contributionType === 'human' || event.content?.contributionType === 'human')) &&
      !event.content?.contributor && !event.content?.provenance
    ).length + docsByCollection.hcm_decisions.filter((decision) => !decision.contributor && !decision.provenance).length,
  };

  const blockingIssues = issues.filter((entry) => entry.severity === 'error');
  return {
    sourcePaths: paths ? { local: path.resolve(paths.local), systemic: path.resolve(paths.systemic) } : null,
    counts,
    ids: idsByCollection,
    normalizedHashes: hashes,
    quality: {
      duplicateIdCount: issues.filter((entry) => entry.code === 'DUPLICATE_ID').length,
      referenceIssueCount: issues.filter((entry) => entry.code.includes('REFERENCE_MISSING')).length,
      episodeStatuses: docsByCollection.hcm_episodes.reduce((result, episode) => {
        const status = String(episode.status || 'missing').toLowerCase(); result[status] = (result[status] || 0) + 1; return result;
      }, {}),
      provenance: provenanceStats,
      humanContributions,
      revisions: revisionStats,
      systemicHistory,
    },
    issues,
    blocking: blockingIssues.length > 0,
    documents: docsByCollection,
  };
}

export function inspectHcmMigrationSources({ env = process.env, cwd = process.cwd() } = {}) {
  const paths = resolveHcmSourcePaths({ env, cwd });
  const sources = readHcmSourceFiles(paths);
  const plan = buildHcmMigrationPlan({ ...sources, paths });
  return {
    mode: 'dry-run',
    sourcePaths: {
      local: { path: paths.local, mode: paths.localMode, exists: fs.existsSync(paths.local) },
      systemic: { path: paths.systemic, mode: paths.systemicMode, exists: fs.existsSync(paths.systemic) },
    },
    counts: plan.counts,
    normalizedHashes: plan.normalizedHashes,
    quality: plan.quality,
    issues: plan.issues,
    blocking: plan.blocking,
    plan,
  };
}

export function validateHcmMigrationDestination({ uri, database } = {}) {
  if (!uri || !database) throw new Error('MIGRATION_DESTINATION_URI_AND_DATABASE_REQUIRED');
  let parsed;
  try { parsed = new URL(uri); } catch { throw new Error('MIGRATION_DESTINATION_URI_INVALID'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol) || parsed.protocol === 'mongodb+srv:' || !parsed.hostname || !parsed.port) {
    throw new Error('MIGRATION_DESTINATION_URI_MUST_INCLUDE_HOST_AND_PORT');
  }
  if (FORBIDDEN_DATABASES.has(String(database).toLowerCase())) throw new Error('MIGRATION_DESTINATION_CPS_DATABASE_FORBIDDEN');
  const uriDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (uriDatabase && uriDatabase !== database) throw new Error('MIGRATION_DESTINATION_DATABASE_MISMATCH');
  const replicaSet = parsed.searchParams.get('replicaSet');
  if (!replicaSet) throw new Error('MIGRATION_DESTINATION_REPLICA_SET_REQUIRED');
  const config = {
    enabled: true,
    uri,
    database,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    appName: 'acsm-hcm-json-migration',
  };
  validateAcsmMongoConfig(config);
  return Object.freeze({ config, host: parsed.hostname, port: Number(parsed.port), replicaSet, database });
}

export async function reconcileHcmMigrationPlan(db, plan) {
  const collections = {};
  const destinationDocuments = {};
  let matched = 0;
  let missing = 0;
  let mismatched = 0;
  for (const [collection, idField] of HCM_MIGRATION_COLLECTIONS.map(([, name, key]) => [name, key])) {
    const expected = plan.documents[collection] || [];
    let collectionMatched = 0;
    let collectionMissing = 0;
    let collectionMismatched = 0;
    destinationDocuments[collection] = [];
    for (const source of expected) {
      const id = idOf(source, idField);
      const destination = await db.collection(collection).findOne({ _id: id });
      if (!destination) { collectionMissing += 1; missing += 1; continue; }
      destinationDocuments[collection].push(destination);
      const sourceHash = normalizedDocumentHash(collection, idField, source);
      const destinationHash = normalizedDocumentHash(collection, idField, destination, { mongo: true });
      if (sourceHash !== destinationHash) { collectionMismatched += 1; mismatched += 1; }
      else { collectionMatched += 1; matched += 1; }
    }
    collections[collection] = { expected: expected.length, matched: collectionMatched, missing: collectionMissing, mismatched: collectionMismatched };
  }
  const destinationEpisodeIds = new Set(destinationDocuments.hcm_episodes.map((document) => idOf(document, 'episodeId')));
  const destinationEventIds = new Set(destinationDocuments.hcm_events.map((document) => idOf(document, 'eventId')));
  const destinationKnowledgeIds = new Set(destinationDocuments.hcm_knowledge.map((document) => idOf(document, 'knowledgeId')));
  const missingReferences = [];
  let referencesChecked = 0;
  const checkReference = (collection, document, idField, field, reference, targetIds, target) => {
    if (!reference) return;
    referencesChecked += 1;
    if (reference && !targetIds.has(String(reference))) {
      missingReferences.push({ collection, id: idOf(document, idField), field, reference, target });
    }
  };
  for (const document of destinationDocuments.hcm_events) checkReference('hcm_events', document, 'eventId', 'episodeId', document.episodeId, destinationEpisodeIds, 'hcm_episodes');
  for (const document of destinationDocuments.hcm_decisions) checkReference('hcm_decisions', document, 'decisionId', 'episodeId', document.episodeId, destinationEpisodeIds, 'hcm_episodes');
  for (const document of destinationDocuments.hcm_effectiveness) {
    checkReference('hcm_effectiveness', document, 'effectivenessId', 'episodeId', document.episodeId, destinationEpisodeIds, 'hcm_episodes');
    checkReference('hcm_effectiveness', document, 'effectivenessId', 'feedbackEventId', document.feedbackEventId, destinationEventIds, 'hcm_events');
  }
  for (const document of destinationDocuments.hcm_knowledge) checkReference('hcm_knowledge', document, 'knowledgeId', 'episodeId', document.episodeId, destinationEpisodeIds, 'hcm_episodes');
  for (const document of destinationDocuments.hcm_level2_projections) {
    checkReference('hcm_level2_projections', document, 'recordId', 'identity.episodeId', document.identity?.episodeId, destinationEpisodeIds, 'hcm_episodes');
    checkReference('hcm_level2_projections', document, 'recordId', 'identity.knowledgeId', document.identity?.knowledgeId, destinationKnowledgeIds, 'hcm_knowledge');
  }
  const references = { checked: referencesChecked, missing: missingReferences.length, issues: missingReferences, ok: missingReferences.length === 0 };
  return { ok: missing === 0 && mismatched === 0 && references.ok, matched, missing, mismatched, references, collections };
}

export async function applyHcmMigrationPlan(db, plan) {
  if (plan.blocking) throw Object.assign(new Error('HCM_MIGRATION_SOURCE_INTEGRITY_FAILED'), { code: 'HCM_MIGRATION_SOURCE_INTEGRITY_FAILED', issues: plan.issues });
  const existingCollections = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
  for (const [, collection] of HCM_MIGRATION_COLLECTIONS) {
    if (!existingCollections.has(collection)) await db.createCollection(collection);
  }
  const result = { created: 0, alreadyPresent: 0, collections: {} };
  for (const [, collection] of HCM_MIGRATION_COLLECTIONS) {
    let created = 0;
    let alreadyPresent = 0;
    for (const source of plan.documents[collection]) {
      const stored = await insertAcsmIdempotent(db, collection, source);
      if (stored.created) created += 1;
      else alreadyPresent += 1;
    }
    result.collections[collection] = { created, alreadyPresent, expected: plan.documents[collection].length };
    result.created += created;
    result.alreadyPresent += alreadyPresent;
  }
  result.reconciliation = await reconcileHcmMigrationPlan(db, plan);
  if (!result.reconciliation.ok) throw Object.assign(new Error('HCM_MIGRATION_RECONCILIATION_FAILED'), { code: 'HCM_MIGRATION_RECONCILIATION_FAILED', result });
  return result;
}

const parseArgs = (args) => {
  const options = { mode: 'dry-run' };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') options.mode = 'dry-run';
    else if (arg === '--apply') options.mode = 'apply';
    else if (arg === '--mongo-uri') options.uri = args[++index];
    else if (arg === '--database') options.database = args[++index];
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`UNKNOWN_ARGUMENT:${arg}`);
  }
  if (options.mode === 'dry-run' && (options.uri || options.database)) throw new Error('DRY_RUN_DOES_NOT_ACCEPT_MONGODB_DESTINATION');
  return options;
};

export async function runHcmMigrationCli({ args = process.argv.slice(2), env = process.env, cwd = process.cwd(), stdout = process.stdout, clientFactory } = {}) {
  const options = parseArgs(args);
  if (options.help) {
    stdout.write('Usage: node scripts/migrate-hcm-json-to-mongodb.mjs [--dry-run | --apply --mongo-uri URI --database DB]\n');
    return 0;
  }
  const report = inspectHcmMigrationSources({ env, cwd });
  if (options.mode === 'dry-run') {
    const { plan, ...publicReport } = report;
    stdout.write(`${JSON.stringify(publicReport, null, 2)}\n`);
    return report.blocking ? 2 : 0;
  }
  const destination = validateHcmMigrationDestination({ uri: options.uri, database: options.database });
  if (report.blocking) {
    stdout.write(`${JSON.stringify({ mode: 'apply', sourcePaths: report.sourcePaths, blocking: true, issues: report.issues }, null, 2)}\n`);
    return 2;
  }
  const factory = clientFactory || (async (config) => {
    const { loadInstalledAcsmMongoClientFactory } = await import('../lib/acsm/hcmMongoPersistence.mjs');
    return (await loadInstalledAcsmMongoClientFactory())(config.uri, { appName: config.appName });
  });
  const client = await factory(destination.config);
  try {
    await client.connect();
    const hello = await client.db('admin').command({ hello: 1 });
    if (hello.setName !== destination.replicaSet || !hello.isWritablePrimary || !String(hello.me || '').endsWith(`:${destination.port}`)) {
      throw new Error('MIGRATION_DESTINATION_TOPOLOGY_MISMATCH');
    }
    const applied = await applyHcmMigrationPlan(client.db(destination.database), report.plan);
    stdout.write(`${JSON.stringify({ mode: 'apply', destination: { host: destination.host, port: destination.port, database: destination.database, replicaSet: destination.replicaSet }, sourcePaths: report.sourcePaths, blocking: false, applied }, null, 2)}\n`);
    return 0;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runHcmMigrationCli().then((code) => { process.exitCode = code; }).catch((error) => {
    process.stderr.write(`${JSON.stringify({ error: error.code || error.message, issues: error.issues || undefined, result: error.result || undefined }, null, 2)}\n`);
    process.exitCode = 1;
  });
}
