import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from './config.js';
import { createHcmAdapter } from './hcm-adapter.js';

const CPS_ID = 'cpslai2';
const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');
const stable = (value) => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const fingerprint = (value) => createHash('sha256').update(stable(value)).digest('hex');
const readJson = async (file, fallback) => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; } };
const writeJson = async (file, value) => { await fs.mkdir(path.dirname(file), { recursive: true }); const temporary = `${file}.${process.pid}.tmp`; await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`); await fs.rename(temporary, file); };

function project(raw = {}) {
  const events = Array.isArray(raw.events) ? raw.events : [];
  const decisions = Array.isArray(raw.decisions) ? raw.decisions : [];
  const effectiveness = Array.isArray(raw.effectiveness) ? raw.effectiveness : [];
  const knowledge = (Array.isArray(raw.knowledgeItems) ? raw.knowledgeItems : []).filter((item) => normalize(item.cpsId) === CPS_ID);
  const knowledgeByEpisode = new Map();
  for (const item of knowledge) { if (item.episodeId) knowledgeByEpisode.set(item.episodeId, [...(knowledgeByEpisode.get(item.episodeId) || []), item]); }
  const episodes = (Array.isArray(raw.episodes) ? raw.episodes : []).filter((item) => normalize(item.targetCps || item.cpsId) === CPS_ID).map((episode) => {
    const associated = knowledgeByEpisode.get(episode.episodeId) || [];
    const episodeEvents = events.filter((item) => item.episodeId === episode.episodeId);
    return { ...episode, cpsId: CPS_ID, events: episodeEvents, decisions: decisions.filter((item) => item.episodeId === episode.episodeId), effectiveness: effectiveness.filter((item) => item.episodeId === episode.episodeId), knowledgeIds: associated.map((item) => item.knowledgeId), ppuEventIds: episodeEvents.filter((item) => item.eventType === 'ppu_event').map((item) => item.content?.eventId).filter(Boolean), provenance: { ...(episode.provenance || {}), publisher: 'cpslai2-local-hcm', store: 'hcm-store.json' } };
  });
  return { episodes, knowledge };
}

async function main() {
  const config = loadConfig();
  const adapter = await createHcmAdapter(config);
  const storePath = path.resolve(process.env.HCM_STORE_PATH || path.join(process.cwd(), '..', '..', 'data', 'hcm-store.json'));
  const statePath = path.resolve(process.env.CPSLAI2_MONGODB_HCM_SYNC_STATE_PATH || './var/cpslai2-hcm-sync-state.json');
  const pollMs = Math.max(500, Number(process.env.CPSLAI2_MONGODB_HCM_POLL_INTERVAL_MS || 2000));
  let state = await readJson(statePath, null);
  const synchronize = async () => {
    const current = project(await readJson(storePath, {}));
    if (!state) {
      state = { version: 1, initializedAt: new Date().toISOString(), episodes: {}, knowledge: {} };
      for (const item of current.episodes) state.episodes[item.episodeId] = { revision: 0, hash: fingerprint(item) };
      for (const item of current.knowledge) state.knowledge[item.knowledgeId] = { revision: 0, hash: fingerprint(item) };
      await writeJson(statePath, state);
      console.log(`[CPSLAI2_HCM_BASELINE] episodes=${current.episodes.length} knowledge=${current.knowledge.length} historicalMigration=false`);
      return;
    }
    for (const item of current.knowledge) {
      const previous = state.knowledge[item.knowledgeId] || { revision: 0, hash: null }; const currentHash = fingerprint(item); if (currentHash === previous.hash) continue;
      const revision = previous.revision + 1; await adapter.acceptKnowledge({ ...item, cpsId: CPS_ID, originalKnowledge: item.originalKnowledge || item, revision, expectedRevision: previous.revision });
      state.knowledge[item.knowledgeId] = { revision, hash: currentHash }; await writeJson(statePath, state);
    }
    for (const item of current.episodes) {
      const previous = state.episodes[item.episodeId] || { revision: 0, hash: null }; const currentHash = fingerprint(item); if (currentHash === previous.hash) continue;
      const revision = previous.revision + 1; await adapter.acceptEpisode({ ...item, cpsId: CPS_ID, revision, expectedRevision: previous.revision });
      state.episodes[item.episodeId] = { revision, hash: currentHash }; await writeJson(statePath, state);
    }
  };
  await synchronize();
  const timer = setInterval(() => void synchronize().catch((error) => console.error('[CPSLAI2_HCM_SYNC_ERROR]', error.message)), pollMs);
  const close = async () => { clearInterval(timer); await adapter.close(); };
  process.once('SIGINT', close); process.once('SIGTERM', close);
}

main().catch((error) => { console.error('[CPSLAI2_HCM_START_ERROR]', error.message); process.exitCode = 1; });
