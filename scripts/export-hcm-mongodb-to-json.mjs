#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createHcmMongoPersistence } from '../lib/acsm/hcmMongoPersistence.mjs';
import { validateHcmMigrationDestination, HCM_MIGRATION_COLLECTIONS, buildHcmMigrationPlan, normalizedDocumentHash, readHcmSourceFiles, resolveHcmSourcePaths } from './migrate-hcm-json-to-mongodb.mjs';

const LOCAL_KEYS = Object.freeze(['episodes', 'events', 'decisions', 'effectiveness', 'knowledgeItems']);
const TECHNICAL_FIELDS = Object.freeze(['_id', '_acsmRevision', '_acsmOrder']);
const clone = (value) => structuredClone(value);
const asArray = (value) => Array.isArray(value) ? value : [];
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};
const digest = (value) => crypto.createHash('sha256').update(stableStringify(value)).digest('hex');
const idOf = (document, field) => String(document?.[field] ?? '').trim();
const error = (code, details = {}) => Object.assign(new Error(code), { code, details });

export function stripHcmMongoMetadata(document) {
  const result = clone(document);
  for (const field of TECHNICAL_FIELDS) delete result[field];
  return result;
}

const sourceGroups = (local, systemic) => [
  ['episodes', 'hcm_episodes', 'episodeId', asArray(local?.episodes)],
  ['events', 'hcm_events', 'eventId', asArray(local?.events)],
  ['knowledgeItems', 'hcm_knowledge', 'knowledgeId', asArray(local?.knowledgeItems)],
  ['decisions', 'hcm_decisions', 'decisionId', asArray(local?.decisions)],
  ['effectiveness', 'hcm_effectiveness', 'effectivenessId', asArray(local?.effectiveness)],
  ['systemicRecords', 'hcm_level2_projections', 'recordId', asArray(systemic?.records)],
];

function validateMongoMetadata(rawByCollection) {
  const issues = [];
  const localCollections = new Set(['hcm_episodes', 'hcm_events', 'hcm_knowledge', 'hcm_decisions', 'hcm_effectiveness']);
  for (const [, collection, idField] of HCM_MIGRATION_COLLECTIONS) {
    const docs = rawByCollection[collection] || [];
    const ids = new Map();
    const orders = new Map();
    for (const [index, document] of docs.entries()) {
      const id = idOf(document, idField);
      if (!id) issues.push({ code: 'DOCUMENT_ID_MISSING', collection, index });
      if (ids.has(id)) issues.push({ code: 'DUPLICATE_DOMAIN_ID', collection, id, indexes: [ids.get(id), index] });
      else ids.set(id, index);
      if (String(document?._id ?? '') !== id) issues.push({ code: 'MONGO_ID_MISMATCH', collection, id, mongoId: document?._id ?? null });
      if (document?._acsmRevision !== undefined && (!Number.isInteger(document._acsmRevision) || document._acsmRevision < 1)) {
        issues.push({ code: 'TECHNICAL_REVISION_INVALID', collection, id, revision: document._acsmRevision });
      }
      if (localCollections.has(collection) && (!Number.isInteger(document?._acsmOrder) || document._acsmOrder < 0)) {
        issues.push({ code: 'LOCAL_ORDER_MISSING_OR_INVALID', collection, id, order: document?._acsmOrder ?? null });
      }
      if (document?._acsmOrder !== undefined) {
        if (!Number.isInteger(document._acsmOrder) || document._acsmOrder < 0) {
          issues.push({ code: 'ORDER_INVALID', collection, id, order: document._acsmOrder });
        } else if (orders.has(document._acsmOrder)) {
          issues.push({ code: 'DUPLICATE_ORDER', collection, order: document._acsmOrder, ids: [orders.get(document._acsmOrder), id] });
        } else orders.set(document._acsmOrder, id);
      }
    }
  }
  return issues;
}

function compareBaseline(baselineLocal, baselineSystemic, liveLocal, liveSystemic) {
  const result = {};
  for (const [, collection, idField, baselineDocs] of sourceGroups(baselineLocal, baselineSystemic)) {
    const [, , , liveDocs] = sourceGroups(liveLocal, liveSystemic).find((entry) => entry[1] === collection);
    const baselineById = new Map(baselineDocs.map((doc) => [idOf(doc, idField), doc]));
    const liveById = new Map(liveDocs.map((doc) => [idOf(doc, idField), doc]));
    const added = [];
    const modified = [];
    const missing = [];
    for (const [id, document] of liveById) {
      const prior = baselineById.get(id);
      if (!prior) added.push({ id, hash: normalizedDocumentHash(collection, idField, document) });
      else {
        const beforeHash = normalizedDocumentHash(collection, idField, prior);
        const afterHash = normalizedDocumentHash(collection, idField, document);
        if (beforeHash !== afterHash) modified.push({ id, baselineHash: beforeHash, mongoHash: afterHash });
      }
    }
    for (const id of baselineById.keys()) if (!liveById.has(id)) missing.push(id);
    result[collection] = { baselineCount: baselineDocs.length, mongoCount: liveDocs.length, added, modified, missing };
  }
  return result;
}

export function buildHcmMongoExportPlan({ local, systemic, baselineLocal, baselineSystemic, paths = null, sourceIssues = [] } = {}) {
  const livePlan = buildHcmMigrationPlan({ local, systemic, paths, sourceIssues });
  const baselinePlan = buildHcmMigrationPlan({ local: baselineLocal, systemic: baselineSystemic, paths });
  const issues = [...sourceIssues, ...livePlan.issues, ...baselinePlan.issues];
  const changes = compareBaseline(baselineLocal, baselineSystemic, local, systemic);
  for (const [collection, summary] of Object.entries(changes)) {
    if (summary.missing.length) issues.push({ severity: 'error', code: 'BASELINE_DOCUMENT_MISSING_FROM_MONGO', collection, ids: summary.missing });
  }
  const localStore = Object.fromEntries(LOCAL_KEYS.map((key) => [key, local[key].map(stripHcmMongoMetadata)]));
  const systemicStore = { schemaVersion: '1.0', records: systemic.records.map(stripHcmMongoMetadata) };
  const totalChanges = Object.values(changes).reduce((sum, item) => sum + item.added.length + item.modified.length, 0);
  return {
    mode: 'dry-run',
    counts: livePlan.counts,
    baselineCounts: baselinePlan.counts,
    normalizedHashes: livePlan.normalizedHashes,
    baselineNormalizedHashes: baselinePlan.normalizedHashes,
    changesSinceBaseline: changes,
    postBaselineChangeCount: totalChanges,
    integrity: {
      duplicateIdCount: issues.filter((item) => ['DUPLICATE_ID', 'DUPLICATE_DOMAIN_ID'].includes(item.code)).length,
      referenceIssueCount: issues.filter((item) => item.code.includes('REFERENCE_MISSING')).length,
      mongoMetadataIssues: [],
      systemicHistory: livePlan.quality.systemicHistory,
    },
    issues,
    blocking: issues.some((item) => item.severity === 'error'),
    stores: { local: localStore, systemic: systemicStore },
  };
}

export async function inspectHcmMongoForExport({ db, client, baselinePaths, paths = null } = {}) {
  if (!db || !client) throw error('EXPORT_MONGODB_HANDLES_REQUIRED');
  const baselineSources = readHcmSourceFiles(baselinePaths);
  const rawByCollection = {};
  for (const [, collection] of HCM_MIGRATION_COLLECTIONS) {
    rawByCollection[collection] = await db.collection(collection).find({}).toArray();
  }
  const metadataIssues = validateMongoMetadata(rawByCollection);
  const adapter = createHcmMongoPersistence({ db, client });
  const local = await adapter.loadLocalStore();
  const systemic = await adapter.readSystemicStore();
  const plan = buildHcmMongoExportPlan({
    local, systemic,
    baselineLocal: baselineSources.local || {},
    baselineSystemic: baselineSources.systemic || {},
    paths,
    sourceIssues: baselineSources.issues,
  });
  plan.integrity.mongoMetadataIssues = metadataIssues;
  if (metadataIssues.length) {
    plan.issues.push(...metadataIssues.map((entry) => ({ severity: 'error', ...entry })));
    plan.blocking = true;
  }
  const baselineSourceHashes = {};
  for (const [key, file] of Object.entries(baselinePaths)) {
    if (fs.existsSync(file)) baselineSourceHashes[key] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }
  return {
    ...plan,
    mode: 'dry-run',
    baselinePaths: { local: path.resolve(baselinePaths.local), systemic: path.resolve(baselinePaths.systemic) },
    baselineSourceHashes,
  };
}

const isWithin = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

export function writeHcmExportFiles({ outputDir, baselinePaths, stores, confirmCutoverWindow = false } = {}) {
  if (confirmCutoverWindow !== true) throw error('EXPORT_CUTOVER_CONFIRMATION_REQUIRED');
  if (!outputDir || !stores?.local || !stores?.systemic) throw error('EXPORT_DESTINATION_AND_STORES_REQUIRED');
  const directory = path.resolve(outputDir);
  if (fs.existsSync(directory)) throw error('EXPORT_DIRECTORY_MUST_NOT_EXIST', { outputDir: directory });
  const parent = path.dirname(directory);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) throw error('EXPORT_PARENT_DIRECTORY_MUST_EXIST', { parent });
  const files = [
    ['hcm-store.json', stores.local],
    ['hcm-level2-store.json', stores.systemic],
  ].map(([name, value]) => ({ name, target: path.join(directory, name), bytes: `${JSON.stringify(value, null, 2)}\n` }));
  for (const file of files) {
    if (Object.values(baselinePaths || {}).some((baseline) => path.resolve(baseline) === file.target)) {
      throw error('EXPORT_CANNOT_TARGET_BASELINE_FILE', { path: file.target });
    }
  }

  const stagingDirectory = `${directory}.staging-${process.pid}-${crypto.randomUUID()}`;
  fs.mkdirSync(stagingDirectory);
  const temporaries = [];
  try {
    for (const file of files) {
      const temporary = path.join(stagingDirectory, `.${file.name}.${process.pid}.${crypto.randomUUID()}.tmp`);
      const descriptor = fs.openSync(temporary, 'wx', 0o600);
      try {
        fs.writeFileSync(descriptor, file.bytes, 'utf8');
        fs.fsyncSync(descriptor);
      } finally {
        fs.closeSync(descriptor);
      }
      temporaries.push({ temporary, target: path.join(stagingDirectory, file.name) });
    }
    for (const file of temporaries) fs.renameSync(file.temporary, file.target);
    try {
      const directoryDescriptor = fs.openSync(stagingDirectory, 'r');
      try { fs.fsyncSync(directoryDescriptor); } finally { fs.closeSync(directoryDescriptor); }
    } catch (syncError) {
      if (!['EINVAL', 'EPERM', 'EBADF', 'EISDIR'].includes(syncError.code)) throw syncError;
    }
    fs.renameSync(stagingDirectory, directory);
    try {
      const parentDescriptor = fs.openSync(parent, 'r');
      try { fs.fsyncSync(parentDescriptor); } finally { fs.closeSync(parentDescriptor); }
    } catch (syncError) {
      if (!['EINVAL', 'EPERM', 'EBADF', 'EISDIR'].includes(syncError.code)) throw syncError;
    }
  } catch (cause) {
    throw error('EXPORT_ATOMIC_WRITE_INCOMPLETE', {
      outputDir: directory, stagingDirectory, cause: cause.message,
      filesWritten: files.flatMap((file) => [path.join(directory, file.name), path.join(stagingDirectory, file.name)])
        .filter((file) => fs.existsSync(file)),
    });
  }
  return Object.fromEntries(files.map((file) => [file.name, file.target]));
}

const parseArgs = (args) => {
  const options = { mode: 'dry-run' };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') options.mode = 'dry-run';
    else if (arg === '--export') options.mode = 'export';
    else if (arg === '--mongo-uri') options.uri = args[++index];
    else if (arg === '--database') options.database = args[++index];
    else if (arg === '--baseline-local') options.baselineLocal = args[++index];
    else if (arg === '--baseline-systemic') options.baselineSystemic = args[++index];
    else if (arg === '--output-dir') options.outputDir = args[++index];
    else if (arg === '--confirm-cutover-window') options.confirmCutoverWindow = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw error('UNKNOWN_ARGUMENT', { argument: arg });
  }
  if (options.mode === 'dry-run' && options.confirmCutoverWindow) throw error('DRY_RUN_DOES_NOT_ACCEPT_CUTOVER_CONFIRMATION');
  if (options.mode === 'export' && !options.confirmCutoverWindow) throw error('EXPORT_CUTOVER_CONFIRMATION_REQUIRED');
  if (options.mode === 'export' && !options.outputDir) throw error('EXPORT_OUTPUT_DIRECTORY_REQUIRED');
  return options;
};

export async function runHcmMongoExportCli({ args = process.argv.slice(2), env = process.env, cwd = process.cwd(), stdout = process.stdout, clientFactory } = {}) {
  const options = parseArgs(args);
  if (options.help) {
    stdout.write('Usage: node scripts/export-hcm-mongodb-to-json.mjs [--dry-run | --export --confirm-cutover-window --output-dir NEW_DIR] --mongo-uri URI --database DB [--baseline-local FILE --baseline-systemic FILE]\n');
    return 0;
  }
  if (!options.uri || !options.database) throw error('EXPORT_MONGODB_URI_AND_DATABASE_REQUIRED');
  const destination = validateHcmMigrationDestination({ uri: options.uri, database: options.database });
  const defaults = resolveHcmSourcePaths({ env, cwd });
  const baselinePaths = {
    local: path.resolve(cwd, options.baselineLocal || defaults.local),
    systemic: path.resolve(cwd, options.baselineSystemic || defaults.systemic),
  };
  const paths = { local: baselinePaths.local, systemic: baselinePaths.systemic };
  const outputDir = options.outputDir ? path.resolve(cwd, options.outputDir) : null;
  if (options.mode === 'export') {
    if (fs.existsSync(outputDir)) throw error('EXPORT_DIRECTORY_MUST_NOT_EXIST', { outputDir });
    if (Object.values(baselinePaths).some((file) => isWithin(file, outputDir) || isWithin(outputDir, file))) {
      throw error('EXPORT_DIRECTORY_OVERLAPS_BASELINE_PATH', { outputDir, baselinePaths });
    }
  }
  const factory = clientFactory || (async (uri, config) => {
    const { loadInstalledAcsmMongoClientFactory } = await import('../lib/acsm/hcmMongoPersistence.mjs');
    return (await loadInstalledAcsmMongoClientFactory())(uri, config);
  });
  const client = await factory(destination.config.uri, { appName: 'acsm-hcm-mongodb-export' });
  try {
    await client.connect();
    const hello = await client.db('admin').command({ hello: 1 });
    if (hello.setName !== destination.replicaSet || !hello.isWritablePrimary || !String(hello.me || '').endsWith(`:${destination.port}`)) {
      throw error('EXPORT_MONGODB_TOPOLOGY_MISMATCH');
    }
    const db = client.db(destination.database);
    const report = await inspectHcmMongoForExport({ db, client, baselinePaths, paths });
    if (options.mode === 'export') {
      if (report.blocking) throw error('EXPORT_INTEGRITY_FAILED', { issues: report.issues });
      const written = writeHcmExportFiles({ outputDir, baselinePaths, stores: report.stores, confirmCutoverWindow: options.confirmCutoverWindow });
      stdout.write(`${JSON.stringify({ ...report, stores: undefined, mode: 'export', destination: { host: destination.host, port: destination.port, replicaSet: destination.replicaSet, database: destination.database }, output: written, blocking: false }, null, 2)}\n`);
      return 0;
    }
    stdout.write(`${JSON.stringify({ ...report, stores: undefined, destination: { host: destination.host, port: destination.port, replicaSet: destination.replicaSet, database: destination.database } }, null, 2)}\n`);
    return report.blocking ? 2 : 0;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runHcmMongoExportCli().then((code) => { process.exitCode = code; }).catch((failure) => {
    process.stderr.write(`${JSON.stringify({ error: failure.code || failure.message, details: failure.details || undefined }, null, 2)}\n`);
    process.exitCode = 1;
  });
}
