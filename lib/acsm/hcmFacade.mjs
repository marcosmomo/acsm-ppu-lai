import {
  associateKnowledgeItem,
  curateKnowledgeItem,
  getEpisode,
  getKnowledgeItemById,
  getHcmRepositoryDiagnostics,
  listEffectiveness,
  listEpisodes,
  listKnowledgeItems,
  openEpisode,
  registerDecision,
  registerEffectiveness,
  registerEvent,
  registerKnowledgeItem,
  retrieveLevel1Experiences,
  runWithMongoHcmSnapshot,
} from '../../services/memory/cognitiveEpisodicMemoryService.js';
import {
  consolidateSystemicHcmProjections,
  listSystemicHcmKnowledge,
  readSystemicHcmStore,
} from '../../services/memory/systemicHcmMemoryService.mjs';
import { createHcmMongoPersistence, connectHcmMongo, loadHcmStorageSelection, validateHcmStorageSelection } from './hcmMongoPersistence.mjs';
import { isAssociatableCognitiveKnowledgeSource } from '../hcm/systemicKnowledge.mjs';

const LOCAL_OPERATIONS = Object.freeze({
  openEpisode, registerEvent, registerDecision, registerEffectiveness,
  registerKnowledgeItem, associateKnowledgeItem, listKnowledgeItems,
  getKnowledgeItemById, curateKnowledgeItem, listEpisodes, getEpisode,
  listEffectiveness, retrieveLevel1Experiences,
});
const globalConnectionKey = '__acsmHcmMongoAdapter';

async function defaultMongoAdapter(selection) {
  if (!globalThis[globalConnectionKey]) {
    globalThis[globalConnectionKey] = connectHcmMongo(selection).then(({ db, client, close }) => ({
      adapter: createHcmMongoPersistence({ db, client }), close,
    })).catch((error) => {
      delete globalThis[globalConnectionKey];
      throw error;
    });
  }
  return (await globalThis[globalConnectionKey]).adapter;
}

/** Async facade; JSON remains the exact legacy implementation and default. */
export function createHcmFacade({ env = process.env, mongoAdapter, mongoAdapterFactory = defaultMongoAdapter } = {}) {
  const selection = validateHcmStorageSelection(loadHcmStorageSelection(env));
  let serial = Promise.resolve();
  let resolvedMongoAdapter = mongoAdapter || null;

  const queued = (operation) => {
    const run = serial.then(operation);
    serial = run.catch(() => {});
    return run;
  };
  const getAdapter = async () => {
    if (selection.mode !== 'mongodb') throw new Error('ACSM_HCM_MONGODB_NOT_SELECTED');
    if (!resolvedMongoAdapter) resolvedMongoAdapter = await mongoAdapterFactory(selection);
    return resolvedMongoAdapter;
  };
  const local = (name) => (...args) => queued(async () => {
    if (selection.mode === 'json') return LOCAL_OPERATIONS[name](...args);
    const adapter = await getAdapter();
    const snapshot = await adapter.loadLocalStore();
    return runWithMongoHcmSnapshot(snapshot, () => LOCAL_OPERATIONS[name](...args), adapter.saveLocalStore);
  });

  const systemicList = (options = {}) => queued(async () => {
    if (selection.mode === 'json') return listSystemicHcmKnowledge(options);
    return (await getAdapter()).listSystemicKnowledge(options);
  });
  const systemicRead = (options = {}) => queued(async () => {
    if (selection.mode === 'json') return readSystemicHcmStore(options);
    return (await getAdapter()).readSystemicStore();
  });
  const systemicConsolidate = (projections = [], options = {}) => queued(async () => {
    if (selection.mode === 'json') return consolidateSystemicHcmProjections(projections, options);
    const adapter = await getAdapter();
    const results = [];
    for (const projection of Array.isArray(projections) ? projections : []) {
      if (!['closed', 'timeout'].includes(String(projection?.origin?.episodeStatus || '').toLowerCase())) {
        const error = new Error('Only projections from finalized HCM episodes can be persisted.'); error.status = 409; throw error;
      }
      if (!isAssociatableCognitiveKnowledgeSource(projection?.origin?.knowledgeSource)) {
        const error = new Error('Only explicitly eligible cognitive knowledge can be projected.'); error.status = 422; throw error;
      }
      results.push(await adapter.upsertSystemicProjection(projection));
    }
    return {
      processed: results.length,
      created: results.filter((result) => result.created).length,
      updated: results.filter((result) => !result.created && result.changed).length,
    };
  });

  return Object.freeze({
    mode: selection.mode,
    getHcmRepositoryDiagnostics: () => selection.mode === 'json'
      ? getHcmRepositoryDiagnostics()
      : { repositoryId: selection.mongo.database, storageMode: 'mongodb', pathMode: 'database', exists: null, sizeBytes: 0, updatedAt: null },
    openEpisode: local('openEpisode'),
    registerEvent: local('registerEvent'),
    registerDecision: local('registerDecision'),
    registerEffectiveness: local('registerEffectiveness'),
    registerKnowledgeItem: local('registerKnowledgeItem'),
    associateKnowledgeItem: local('associateKnowledgeItem'),
    listKnowledgeItems: local('listKnowledgeItems'),
    getKnowledgeItemById: local('getKnowledgeItemById'),
    curateKnowledgeItem: local('curateKnowledgeItem'),
    listEpisodes: local('listEpisodes'),
    getEpisode: local('getEpisode'),
    listEffectiveness: local('listEffectiveness'),
    retrieveLevel1Experiences: local('retrieveLevel1Experiences'),
    listSystemicHcmKnowledge: systemicList,
    readSystemicHcmStore: systemicRead,
    consolidateSystemicHcmProjections: systemicConsolidate,
  });
}

let defaultFacade;
export const getHcmFacade = () => defaultFacade ||= createHcmFacade();
