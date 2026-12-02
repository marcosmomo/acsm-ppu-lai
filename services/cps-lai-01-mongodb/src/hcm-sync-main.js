import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from './config.js';
import { startHcmPersistence } from './hcm-persistence.js';

const normalizeCpsId = (value) => String(value || '').trim().toLowerCase()
  .replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');
const stable = (value) => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
  : item);
const fingerprint = (value) => createHash('sha256').update(stable(value)).digest('hex');
const arrays = (store) => ({
  episodes: Array.isArray(store?.episodes) ? store.episodes : [],
  events: Array.isArray(store?.events) ? store.events : [],
  decisions: Array.isArray(store?.decisions) ? store.decisions : [],
  effectiveness: Array.isArray(store?.effectiveness) ? store.effectiveness : [],
  knowledgeItems: Array.isArray(store?.knowledgeItems) ? store.knowledgeItems : [],
});

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error?.code === 'ENOENT') return fallback; throw error; }
}

async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temporary, file);
}

function snapshots(raw) {
  const store = arrays(raw);
  const knowledge = store.knowledgeItems.filter(({ cpsId }) => normalizeCpsId(cpsId) === 'cpslai1');
  const knowledgeByEpisode = new Map();
  for (const item of knowledge) {
    if (!item.episodeId) continue;
    const list = knowledgeByEpisode.get(item.episodeId) || [];
    list.push(item);
    knowledgeByEpisode.set(item.episodeId, list);
  }
  const episodes = store.episodes
    .filter(({ targetCps, cpsId }) => normalizeCpsId(targetCps || cpsId) === 'cpslai1')
    .map((episode) => {
      const events = store.events.filter(({ episodeId }) => episodeId === episode.episodeId);
      const decisions = store.decisions.filter(({ episodeId }) => episodeId === episode.episodeId);
      const effectiveness = store.effectiveness.filter(({ episodeId }) => episodeId === episode.episodeId);
      const knowledgeItems = knowledgeByEpisode.get(episode.episodeId) || [];
      return {
        ...episode,
        events,
        decisions,
        effectiveness,
        knowledgeItems,
        knowledgeIds: knowledgeItems.map(({ knowledgeId }) => knowledgeId),
        ppuEventIds: events.filter(({ eventType }) => eventType === 'ppu_event')
          .map(({ content }) => content?.eventId).filter(Boolean),
        provenance: { publisher: 'cpslai1-local-hcm', classification: 'MIXED', store: 'hcm-store.json' },
      };
    });
  return { episodes, knowledge };
}

const entityState = (state, kind, id) => state[kind]?.[id] || { revision: 0, hash: null };

async function main() {
  const config = loadConfig();
  const storePath = path.resolve(process.env.HCM_STORE_PATH || path.join(process.cwd(), '..', '..', 'data', 'hcm-store.json'));
  const statePath = path.resolve(process.env.CPSLAI1_MONGODB_HCM_SYNC_STATE_PATH || './var/hcm-sync-state.json');
  const pollMs = Math.max(500, Number(process.env.CPSLAI1_MONGODB_HCM_POLL_INTERVAL_MS || 2000));
  const service = await startHcmPersistence(config);
  let state = await readJson(statePath, null);

  const synchronize = async () => {
    const current = snapshots(await readJson(storePath, {}));
    if (!state) {
      state = { version: 1, initializedAt: new Date().toISOString(), episodes: {}, knowledge: {} };
      for (const episode of current.episodes) state.episodes[episode.episodeId] = { revision: 0, hash: fingerprint(episode) };
      for (const item of current.knowledge) state.knowledge[item.knowledgeId] = { revision: 0, hash: fingerprint(item) };
      await writeJsonAtomic(statePath, state);
      console.log(`[HCM_MONGODB_BASELINE] episodes=${current.episodes.length} knowledge=${current.knowledge.length} historicalMigration=false`);
      return;
    }

    const changedEpisodes = current.episodes.filter((episode) =>
      fingerprint(episode) !== entityState(state, 'episodes', episode.episodeId).hash
    );
    const requiredKnowledgeIds = new Set(changedEpisodes.flatMap(({ knowledgeIds = [] }) => knowledgeIds));
    for (const item of current.knowledge) {
      const hash = fingerprint(item);
      const previous = entityState(state, 'knowledge', item.knowledgeId);
      if (hash === previous.hash && !(previous.revision === 0 && requiredKnowledgeIds.has(item.knowledgeId))) continue;
      const revision = previous.revision + 1;
      const result = await service.persistKnowledge({ ...item, revision, expectedRevision: previous.revision });
      if (!result.accepted) throw new Error(`HCM knowledge ${item.knowledgeId} rejected: ${result.errors.join(',')}`);
      state.knowledge[item.knowledgeId] = { revision, hash };
      await writeJsonAtomic(statePath, state);
    }
    for (const episode of changedEpisodes) {
      const hash = fingerprint(episode);
      const previous = entityState(state, 'episodes', episode.episodeId);
      if (hash === previous.hash) continue;
      const revision = previous.revision + 1;
      const result = await service.persistEpisode({ ...episode, revision, expectedRevision: previous.revision });
      if (!result.accepted) throw new Error(`HCM episode ${episode.episodeId} rejected: ${result.errors.join(',')}`);
      state.episodes[episode.episodeId] = { revision, hash };
      await writeJsonAtomic(statePath, state);
    }
    await service.reconcile();
  };

  await synchronize();
  const timer = setInterval(() => void synchronize().catch((error) => console.error('[HCM_MONGODB_SYNC_ERROR]', error.message)), pollMs);
  const shutdown = async () => { clearInterval(timer); await service.close(); process.exitCode = 0; };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((error) => { console.error('[HCM_MONGODB_START_ERROR]', error.message); process.exitCode = 1; });
